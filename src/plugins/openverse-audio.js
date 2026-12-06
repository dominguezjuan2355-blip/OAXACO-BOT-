const MAX_AUDIO_BYTES = 12 * 1024 * 1024

function reusableLicense(value) {
  const license = String(value || '').toLowerCase()
  if (/\b(nc|non-commercial|noncommercial|nd|no derivatives)\b/.test(license)) return false
  return /creativecommons\.org\/licenses\/by(?:-sa)?\/|creativecommons\.org\/publicdomain\/(zero|mark)\//.test(license) ||
    /\b(cc0|public domain|publicdomain|by|by-sa)\b/.test(license)
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'OAXACO-BOT/1.0' },
    signal: AbortSignal.timeout(20000)
  })
  if (!response.ok) throw new Error('Openverse respondió HTTP ' + response.status)
  return response.json()
}

async function downloadAudio(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'OAXACO-BOT/1.0' },
    signal: AbortSignal.timeout(30000),
    redirect: 'follow'
  })
  if (!response.ok) throw new Error('No se pudo descargar el audio.')
  const type = (response.headers.get('content-type') || '').split(';')[0].toLowerCase()
  if (!type.startsWith('audio/') && type !== 'application/octet-stream') {
    throw new Error('El proveedor no devolvió un archivo de audio.')
  }
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > MAX_AUDIO_BYTES) throw new Error('El audio supera 12 MB.')
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) throw new Error('Audio vacío o superior a 12 MB.')
  return { buffer, type: type.startsWith('audio/') ? type : 'audio/mpeg' }
}

export async function searchAndDownloadOpenverseAudio(query) {
  const endpoint = new URL('https://api.openverse.org/v1/audio/')
  endpoint.searchParams.set('q', String(query || '').slice(0, 120))
  endpoint.searchParams.set('category', 'music')
  endpoint.searchParams.set('license', 'by,by-sa,cc0')
  endpoint.searchParams.set('excluded_source', 'jamendo')
  endpoint.searchParams.set('filter_dead', 'true')
  endpoint.searchParams.set('page_size', '10')

  const payload = await fetchJson(endpoint)
  const results = Array.isArray(payload.results) ? payload.results : []
  for (const item of results) {
    if (!item?.url || !reusableLicense(item.license_url || item.license)) continue
    const provider = String(item.provider || item.source || '').toLowerCase()
    if (provider.includes('jamendo')) continue
    let audioUrl
    try {
      audioUrl = new URL(item.url)
    } catch {
      continue
    }
    if (audioUrl.protocol !== 'https:' || audioUrl.hostname.toLowerCase().endsWith('jamendo.com')) continue
    try {
      const audio = await downloadAudio(audioUrl)
      const duration = Number(item.duration || 0)
      return {
        buffer: audio.buffer,
        type: audio.type,
        title: String(item.title || query || 'Audio').slice(0, 120),
        creator: String(item.creator || 'Artista independiente').slice(0, 100),
        license: String(item.license_url || item.license || 'Licencia abierta'),
        source: String(item.foreign_landing_url || item.detail_url || 'https://openverse.org/'),
        coverUrl: item.thumbnail || '',
        duration: duration > 0 ? Math.floor(Math.floor(duration / 1000) / 60) + ':' + String(Math.floor(duration / 1000) % 60).padStart(2, '0') : ''
      }
    } catch (error) {
      console.error('Openverse: no se pudo descargar una pista:', error?.message || error)
    }
  }
  return null
}
