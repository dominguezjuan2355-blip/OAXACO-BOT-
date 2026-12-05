import test from 'node:test'
import assert from 'node:assert/strict'
import { searchAndDownloadJamendoAudio } from '../src/plugins/jamendo-audio.js'
import { searchAndDownloadCommonsVideo } from '../src/plugins/commons-video.js'

function mockFetch(handler) {
  const original = globalThis.fetch
  globalThis.fetch = handler
  return () => { globalThis.fetch = original }
}

test('Jamendo requiere un client_id antes de llamar al servicio', async () => {
  const previous = process.env.JAMENDO_CLIENT_ID
  delete process.env.JAMENDO_CLIENT_ID
  let calls = 0
  const restoreFetch = mockFetch(async () => { calls++; throw new Error('No debería llamar a fetch') })
  try {
    await assert.rejects(
      searchAndDownloadJamendoAudio('instrumental'),
      /JAMENDO_CLIENT_ID/
    )
    assert.equal(calls, 0)
  } finally {
    restoreFetch()
    if (previous === undefined) delete process.env.JAMENDO_CLIENT_ID
    else process.env.JAMENDO_CLIENT_ID = previous
  }
})

test('Jamendo devuelve un único MP3 completo cuando la descarga y licencia están permitidas', async () => {
  const previous = process.env.JAMENDO_CLIENT_ID
  process.env.JAMENDO_CLIENT_ID = 'test-client-id'
  const audioBytes = Buffer.from([1, 2, 3, 4, 5])
  let calls = 0
  const restoreFetch = mockFetch(async url => {
    calls++
    if (String(url).includes('/tracks/')) {
      return Response.json({
        headers: { status: 'success' },
        results: [{
          id: 'track-1',
          name: 'Tema de prueba',
          artist_name: 'Artista de prueba',
          duration: 180,
          audiodownload_allowed: true,
          audiodownload: 'https://www.jamendo.com/download/track-1',
          license_ccurl: 'https://creativecommons.org/licenses/by/4.0/',
          shareurl: 'https://www.jamendo.com/track/track-1'
        }]
      })
    }
    return new Response(audioBytes, { headers: { 'content-type': 'audio/mpeg' } })
  })
  try {
    const result = await searchAndDownloadJamendoAudio('tema de prueba')
    assert.deepEqual(result.buffer, audioBytes)
    assert.match(result.fileName, /\.mp3$/)
    assert.equal(result.seconds, 180)
    assert.equal(calls, 2)
  } finally {
    restoreFetch()
    if (previous === undefined) delete process.env.JAMENDO_CLIENT_ID
    else process.env.JAMENDO_CLIENT_ID = previous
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


test('Jamendo no descarga pistas sin permiso explícito de descarga', async () => {
  const previous = process.env.JAMENDO_CLIENT_ID
  process.env.JAMENDO_CLIENT_ID = 'test-client-id'
  let calls = 0
  const restoreFetch = mockFetch(async () => {
    calls++
    return Response.json({
      headers: { status: 'success' },
      results: [{
        id: 'restricted-track',
        duration: 120,
        audiodownload_allowed: false,
        audiodownload: '',
        license_ccurl: 'https://creativecommons.org/licenses/by/4.0/'
      }]
    })
  })
  try {
    await assert.rejects(
      searchAndDownloadJamendoAudio('pista restringida'),
      /No encontramos una pista descargable/
    )
    assert.equal(calls, 1)
  } finally {
    restoreFetch()
    if (previous === undefined) delete process.env.JAMENDO_CLIENT_ID
    else process.env.JAMENDO_CLIENT_ID = previous
  }
})

test('Jamendo no intenta descargar pistas que exceden 15 minutos', async () => {
  const previous = process.env.JAMENDO_CLIENT_ID
  process.env.JAMENDO_CLIENT_ID = 'test-client-id'
  let calls = 0
  const restoreFetch = mockFetch(async () => {
    calls++
    return Response.json({
      headers: { status: 'success' },
      results: [{
        id: 'long-track',
        duration: 901,
        audiodownload_allowed: true,
        audiodownload: 'https://www.jamendo.com/download/long-track',
        license_ccurl: 'https://creativecommons.org/licenses/by/4.0/'
      }]
    })
  })
  try {
    await assert.rejects(
      searchAndDownloadJamendoAudio('pista larga'),
      /supera el límite de 15 minutos/
    )
    assert.equal(calls, 1)
  } finally {
    restoreFetch()
    if (previous === undefined) delete process.env.JAMENDO_CLIENT_ID
    else process.env.JAMENDO_CLIENT_ID = previous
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
