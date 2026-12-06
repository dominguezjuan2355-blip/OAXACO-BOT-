import test from 'node:test'
import assert from 'node:assert/strict'
import { searchAndDownloadOpenverseAudio } from '../src/plugins/openverse-audio.js'
import { searchAndDownloadCommonsVideo } from '../src/plugins/commons-video.js'

function mockFetch(handler) {
  const original = globalThis.fetch
  globalThis.fetch = handler
  return () => { globalThis.fetch = original }
}

test('Openverse busca audio con licencia abierta y descarga un archivo completo', async () => {
  const audioBytes = Buffer.from([1, 2, 3, 4, 5])
  let calls = 0
  const restoreFetch = mockFetch(async url => {
    calls++
    if (String(url).includes('/v1/audio/')) {
      const parsed = new URL(String(url))
      assert.equal(parsed.searchParams.get('excluded_source'), 'jamendo')
      return Response.json({
        results: [{
          title: 'Tema de prueba',
          creator: 'Artista de prueba',
          url: 'https://audio.example/track.mp3',
          foreign_landing_url: 'https://source.example/track',
          license: 'by',
          license_url: 'https://creativecommons.org/licenses/by/4.0/',
          provider: 'example',
          duration: 180000
        }]
      })
    }
    return new Response(audioBytes, { headers: { 'content-type': 'audio/mpeg' } })
  })
  try {
    const result = await searchAndDownloadOpenverseAudio('tema de prueba')
    assert.deepEqual(result.buffer, audioBytes)
    assert.equal(result.title, 'Tema de prueba')
    assert.equal(result.type, 'audio/mpeg')
    assert.equal(calls, 2)
  } finally {
    restoreFetch()
  }
})

test('Openverse ignora resultados Jamendo y pistas sin licencia abierta', async () => {
  let calls = 0
  const restoreFetch = mockFetch(async url => {
    calls++
    if (String(url).includes('/v1/audio/')) {
      return Response.json({
        results: [
          { url: 'https://jamendo.com/file.mp3', provider: 'jamendo', license_url: 'https://creativecommons.org/licenses/by/4.0/' },
          { url: 'https://audio.example/restricted.mp3', provider: 'other', license_url: 'https://creativecommons.org/licenses/by-nc/4.0/' }
        ]
      })
    }
    throw new Error('No debe descargar resultados rechazados')
  })
  try {
    const result = await searchAndDownloadOpenverseAudio('pista')
    assert.equal(result, null)
    assert.equal(calls, 1)
  } finally {
    restoreFetch()
  }
})

test('Wikimedia Commons ignora videos sin licencia abierta reconocida', async () => {
  const restoreFetch = mockFetch(async () => Response.json({
    query: {
      pages: [{
        title: 'File:video.mp4',
        imageinfo: [{
          mime: 'video/mp4',
          url: 'https://upload.wikimedia.org/video.mp4',
          extmetadata: {
            LicenseShortName: { value: 'All rights reserved' },
            LicenseUrl: { value: 'https://example.com/license' }
          }
        }]
      }]
    }
  }))
  try {
    await assert.rejects(
      searchAndDownloadCommonsVideo('paisaje'),
      /licencia abierta verificable/
    )
  } finally {
    restoreFetch()
  }
})

test('Wikimedia Commons descarga un video con licencia CC reconocida', async () => {
  const videoBytes = Buffer.from([9, 8, 7, 6])
  let calls = 0
  const restoreFetch = mockFetch(async url => {
    calls++
    if (String(url).includes('w/api.php')) {
      return Response.json({
        query: {
          pages: [{
            title: 'File:video-de-prueba.mp4',
            imageinfo: [{
              mime: 'video/mp4',
              url: 'https://upload.wikimedia.org/video-de-prueba.mp4',
              extmetadata: {
                LicenseShortName: { value: 'CC BY 4.0' },
                LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0/' }
              }
            }]
          }]
        }
      })
    }
    return new Response(videoBytes, { headers: { 'content-type': 'video/mp4' } })
  })
  try {
    const result = await searchAndDownloadCommonsVideo('paisaje')
    assert.deepEqual(result.buffer, videoBytes)
    assert.equal(result.mime, 'video/mp4')
    assert.match(result.fileName, /\.mp4$/)
    assert.equal(calls, 2)
  } finally {
    restoreFetch()
  }
})

test('Wikimedia Commons rechaza archivos que superan 48 MB por cabecera', async () => {
  let calls = 0
  const restoreFetch = mockFetch(async url => {
    calls++
    if (String(url).includes('w/api.php')) {
      return Response.json({
        query: {
          pages: [{
            title: 'File:large-video.mp4',
            imageinfo: [{
              mime: 'video/mp4',
              url: 'https://upload.wikimedia.org/large-video.mp4',
              extmetadata: {
                LicenseShortName: { value: 'CC BY 4.0' },
                LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0/' }
              }
            }]
          }]
        }
      })
    }
    return new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'content-type': 'video/mp4', 'content-length': String(49 * 1024 * 1024) }
    })
  })
  try {
    await assert.rejects(
      searchAndDownloadCommonsVideo('video grande'),
      /supera 48 MB/
    )
    assert.equal(calls, 2)
  } finally {
    restoreFetch()
  }
})
