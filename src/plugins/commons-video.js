const MAX_VIDEO_BYTES = 48 * 1024 * 1024
const API_URL = 'https://commons.wikimedia.org/w/api.php'

function cleanFileName(value) {
  return String(value || 'video')
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100) || 'video'
}

function allowedLicense(metadata) {
  const name = String(metadata?.LicenseShortName?.value || '')
  const url = String(metadata?.LicenseUrl?.value || '')
  const recognizedName = /\bCC\s*BY(?:-SA)?\b|\bCC0\b|public domain/i.test(name)
  const recognizedUrl = /creativecommons\.org\/(licenses|publicdomain)\//i.test(url) ||
    /wikimedia\.org|wikipedia\.org/i.test(url)
  return recognizedName && recognizedUrl
}

async function readBounded(response) {
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > MAX_VIDEO_BYTES) throw new Error('El video supera 48 MB; no se enviará.')
  if (!response.body) throw new Error('El servidor no entregó el video.')
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_VIDEO_BYTES) {
        await reader.cancel()
        throw new Error('El video supera 48 MB; no se enviará.')
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }
  if (!total) throw new Error('El video descargado está vacío.')
  return Buffer.concat(chunks, total)
}

export async function searchAndDownloadCommonsVideo(query) {
  const endpoint = new URL(API_URL)
  endpoint.searchParams.set('action', 'query')
  endpoint.searchParams.set('format', 'json')
  endpoint.searchParams.set('formatversion', '2')
  endpoint.searchParams.set('generator', 'search')
  endpoint.searchParams.set('gsrsearch', 'filetype:video ' + query.slice(0, 100))
  endpoint.searchParams.set('gsrnamespace', '6')
  endpoint.searchParams.set('gsrlimit', '10')
  endpoint.searchParams.set('prop', 'imageinfo')
  endpoint.searchParams.set('iiprop', 'url|size|mime|extmetadata')

  const response = await fetch(endpoint, {
    headers: { accept: 'application/json', 'user-agent': 'OAXACO-BOT/1.0 (open media search)' },
    signal: AbortSignal.timeout(20000)
  })
  if (!response.ok) throw new Error('Wikimedia Commons respondió HTTP ' + response.status)
  const payload = await response.json()
  const pages = Array.isArray(payload?.query?.pages) ? payload.query.pages : []
  const candidates = pages.map(page => {
    const info = page?.imageinfo?.[0]
    return { page, info, metadata: info?.extmetadata || {} }
  }).filter(item =>
    item.info?.mime && /^video\/(mp4|webm|ogg)$/i.test(item.info.mime) &&
    typeof item.info.url === 'string' &&
    allowedLicense(item.metadata)
  )

  if (!candidates.length) {
    throw new Error('No encontré videos con licencia abierta verificable para esa búsqueda.')
  }

  for (const item of candidates) {
    try {
      const mediaUrl = new URL(item.info.url)
      if (mediaUrl.protocol !== 'https:' || mediaUrl.hostname !== 'upload.wikimedia.org') continue
      const download = await fetch(mediaUrl, {
        headers: { 'user-agent': 'OAXACO-BOT/1.0 (open media search)' },
        signal: AbortSignal.timeout(60000),
        redirect: 'follow'
      })
      if (!download.ok) continue
      const responseMime = (download.headers.get('content-type') || '').split(';')[0].toLowerCase()
      const mime = !responseMime || responseMime === 'application/octet-stream' ? item.info.mime : responseMime
      if (!/^video\/(mp4|webm|ogg)$/i.test(mime)) continue
      const buffer = await readBounded(download)
      const license = String(item.metadata.LicenseShortName?.value || 'Licencia abierta')
      const source = 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(item.page.title).replace(/%20/g, '_')
      const extension = mime === 'video/mp4' ? '.mp4' : mime === 'video/webm' ? '.webm' : '.ogv'
      return {
        buffer,
        mime,
        title: String(item.page.title || 'Video').replace(/^File:/, '').slice(0, 140),
        fileName: cleanFileName(item.page.title?.replace(/^File:/, 'video')) + extension,
        license,
        source
      }
    } catch (error) {
      if (String(error?.message || '').includes('48 MB')) throw error
    }
  }
  throw new Error('Encontré videos, pero no pude descargar ninguno dentro del límite de 48 MB.')
}
