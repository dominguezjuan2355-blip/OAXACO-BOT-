const MAX_AUDIO_BYTES = 16 * 1024 * 1024
const MAX_SECONDS = 15 * 60
const API_BASE = 'https://api.jamendo.com/v3.0'

function cleanFileName(value) {
  return String(value || 'Audio')
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110) || 'Audio'
}

function isCreativeCommons(track) {
  const license = String(track?.license_ccurl || '').toLowerCase()
  return license.startsWith('https://creativecommons.org/licenses/') ||
    license.startsWith('http://creativecommons.org/licenses/')
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'OAXACO-BOT/1.0' },
    signal: AbortSignal.timeout(18000)
  })
  if (!response.ok) throw new Error('Jamendo respondió HTTP ' + response.status)
  return response.json()
}

async function readBoundedAudio(response) {
  const declaredSize = Number(response.headers.get('content-length') || 0)
  if (declaredSize > MAX_AUDIO_BYTES) {
    throw new Error('La pista completa supera 16 MB; no se dividirá en partes.')
  }
  if (!response.body) throw new Error('Jamendo no entregó el contenido de audio.')
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_AUDIO_BYTES) {
        await reader.cancel()
        throw new Error('La pista completa supera 16 MB; no se dividirá en partes.')
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }
  if (!total) throw new Error('La pista descargada está vacía.')
  return Buffer.concat(chunks, total)
}

export async function searchAndDownloadJamendoAudio(query) {
  const clientId = process.env.JAMENDO_CLIENT_ID?.trim()
  if (!clientId) {
    const searchUrl = 'https://www.jamendo.com/search?q=' + encodeURIComponent(query)
    throw new Error('Falta configurar JAMENDO_CLIENT_ID gratis en el archivo .env. Búsqueda web: ' + searchUrl)
  }

  const endpoint = new URL(API_BASE + '/tracks/')
  endpoint.searchParams.set('client_id', clientId)
  endpoint.searchParams.set('format', 'json')
  endpoint.searchParams.set('limit', '10')
  endpoint.searchParams.set('search', query.slice(0, 120))
  endpoint.searchParams.set('include', 'licenses')
  endpoint.searchParams.set('audioformat', 'mp32')
  endpoint.searchParams.set('audiodlformat', 'mp32')
  endpoint.searchParams.set('order', 'relevance')

  const payload = await fetchJson(endpoint)
  if (payload?.headers?.status !== 'success') {
    throw new Error('Jamendo no pudo completar la búsqueda.')
  }
  const tracks = Array.isArray(payload.results) ? payload.results : []
  const track = tracks.find(item =>
    item?.id &&
    item?.audiodownload_allowed === true &&
    typeof item?.audiodownload === 'string' &&
    isCreativeCommons(item)
  )
  if (!track) {
    throw new Error('No encontramos una pista descargable con licencia Creative Commons para esa búsqueda.')
  }

  const duration = Number(track.duration || 0)
  if (!duration || duration > MAX_SECONDS) {
    throw new Error(duration > MAX_SECONDS
      ? 'La pista supera el límite de 15 minutos.'
      : 'Jamendo no informó la duración de esta pista.')
  }

  const audioUrl = new URL(track.audiodownload)
  if (audioUrl.protocol !== 'https:' || !(audioUrl.hostname === 'jamendo.com' || audioUrl.hostname.endsWith('.jamendo.com'))) {
    throw new Error('Jamendo devolvió un servidor de audio no reconocido.')
  }
  const audioResponse = await fetch(audioUrl, {
    headers: { 'user-agent': 'OAXACO-BOT/1.0' },
    signal: AbortSignal.timeout(45000),
    redirect: 'follow'
  })
  if (!audioResponse.ok) throw new Error('No se pudo descargar la pista autorizada de Jamendo.')
  const type = (audioResponse.headers.get('content-type') || '').toLowerCase()
  if (type && !type.startsWith('audio/') && !type.includes('octet-stream')) {
    throw new Error('Jamendo no devolvió un archivo de audio.')
  }
  const buffer = await readBoundedAudio(audioResponse)
  return {
    buffer,
    title: String(track.name || 'Audio').slice(0, 100),
    artist: String(track.artist_name || 'Artista independiente').slice(0, 80),
    fileName: cleanFileName(track.name + ' - ' + track.artist_name) + '.mp3',
    license: String(track.license_ccurl),
    source: String(track.shareurl || 'https://www.jamendo.com/track/' + track.id),
    seconds: Math.ceil(duration)
  }
}
