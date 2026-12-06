import { isKpopRelatedQuery, KPOP_BLOCK_MESSAGE } from './kpop-block.js'
import { downloadMp3WithYtDlp, downloadVideoWithYtDlp } from '../ytDlpHelper.js'
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_AUDIO_BYTES = 12 * 1024 * 1024
const MAX_VIDEO_BYTES = 48 * 1024 * 1024
const MAX_SOCIAL_VIDEO_BYTES = 48 * 1024 * 1024

async function fetchJson(url, timeout = 15000) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'OAXACO-BOT/1.0 (WhatsApp media search)' },
    signal: AbortSignal.timeout(timeout)
  })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}

async function fetchBuffer(url, maxBytes, expectedPrefix) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'OAXACO-BOT/1.0' },
    signal: AbortSignal.timeout(20000)
  })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const type = response.headers.get('content-type') || ''
  if (!type.toLowerCase().startsWith(expectedPrefix)) throw new Error('Tipo de archivo no válido: ' + type)
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > maxBytes) throw new Error('Archivo demasiado grande')
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!buffer.length || buffer.length > maxBytes) throw new Error('Archivo vacío o demasiado grande')
  return { buffer, type }
}


function reusableAudioLicense(value) {
  const license = String(value || '').toLowerCase()
  if (/\b(nc|non-commercial|noncommercial|nd|no derivatives)\b/.test(license)) return false
  return /creativecommons\.org\/licenses\/by(?:-sa)?\/|creativecommons\.org\/publicdomain\/(zero|mark)\//.test(license) ||
    /\bcc\s*by(?:-sa)?(?:\s|[-\d.]|$)|\bcc0\b|public domain/.test(license)
}

async function findArchiveAudio(query) {
  const searchUrl = new URL('https://archive.org/advancedsearch.php')
  searchUrl.searchParams.set('q', 'mediatype:audio AND (title:(' + query + ') OR creator:(' + query + '))')
  for (const field of ['identifier', 'title', 'creator', 'licenseurl']) searchUrl.searchParams.append('fl[]', field)
  searchUrl.searchParams.set('rows', '6')
  searchUrl.searchParams.set('output', 'json')
  const search = await fetchJson(searchUrl.toString(), 20000)
  for (const item of search.response?.docs || []) {
    if (!item.identifier || !reusableAudioLicense(item.licenseurl)) continue
    try {
      const metadata = await fetchJson('https://archive.org/metadata/' + encodeURIComponent(item.identifier), 20000)
      const license = metadata.metadata?.licenseurl || item.licenseurl
      if (!reusableAudioLicense(license)) continue
      const files = (metadata.files || []).filter(file => {
        const name = String(file.name || '')
        const format = String(file.format || '').toLowerCase()
        const size = Number(file.size || 0)
        return /\.(mp3|ogg|oga|opus|flac|wav)$/i.test(name) &&
          /^(mp3|vbr mp3|mpeg audio|ogg vorbis|flac|wav|wave)$/i.test(format) &&
          size > 0 && size <= MAX_AUDIO_BYTES &&
          String(file.private || '').toLowerCase() !== 'true'
      }).sort((a, b) => Number(a.size) - Number(b.size))
      for (const file of files) {
        const fileUrl = 'https://archive.org/download/' +
          encodeURIComponent(item.identifier) + '/' +
          String(file.name).split('/').map(encodeURIComponent).join('/')
        try {
          const { buffer, type } = await fetchBuffer(fileUrl, MAX_AUDIO_BYTES, 'audio/')
          return {
            buffer,
            type,
            title: item.title || file.name,
            creator: item.creator || '',
            license,
            source: 'https://archive.org/details/' + encodeURIComponent(item.identifier),
            coverUrl: 'https://archive.org/services/img/' + encodeURIComponent(item.identifier)
          }
        } catch {}
      }
    } catch (error) {
      console.error('No se pudo consultar audio de Internet Archive:', error?.message || error)
    }
  }
  return null
}

async function findJamendoAudio(query) {
  const clientId = String(process.env.JAMENDO_CLIENT_ID || '').trim()
  if (!clientId) throw new Error('Falta JAMENDO_CLIENT_ID en .env')
  const url = new URL('https://api.jamendo.com/v3.0/tracks/')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('format', 'json')
  url.searchParams.set('limit', '10')
  url.searchParams.set('search', query)
  url.searchParams.set('include', 'licenses')
  url.searchParams.set('audioformat', 'mp32')
  url.searchParams.set('audiodlformat', 'mp32')
  const data = await fetchJson(url.toString(), 20000)
  if (data?.headers?.status !== 'success') throw new Error('Jamendo rechazó el Client ID o la búsqueda')
  for (const track of data.results || []) {
    const allowed = track.audiodownload_allowed === true ||
      String(track.audiodownload_allowed).toLowerCase() === 'true'
    if (!allowed || !track.audiodownload) continue
    try {
      const audio = await fetchBuffer(track.audiodownload, MAX_AUDIO_BYTES, 'audio/')
      return {
        buffer: audio.buffer,
        type: audio.type,
        title: track.name || query,
        creator: track.artist_name || '',
        license: track.license_ccurl || 'Licencia publicada por Jamendo',
        source: track.id ? 'https://www.jamendo.com/track/' + encodeURIComponent(track.id) : 'https://www.jamendo.com/',
        coverUrl: track.album_image || track.image || '',
        duration: track.duration ? formatTrackDuration(Number(track.duration) * 1000) : ''
      }
    } catch (error) {
      console.error('No se pudo descargar pista habilitada de Jamendo:', error?.message || error)
    }
  }
  return null
}

function commonsApi(params) {
  const url = new URL('https://commons.wikimedia.org/w/api.php')
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  url.searchParams.set('format', 'json')
  url.searchParams.set('origin', '*')
  return url.toString()
}


async function sendAudioWithCover(sock, jid, msg, audio, details) {
  const title = String(details.title || 'Audio').slice(0, 140)
  const artist = String(details.artist || '').slice(0, 100)
  const duration = details.duration ? '\nDuración: ' + details.duration : ''
  const caption = '🎵 *' + title + '*\n' +
    (artist ? 'Artista: ' + artist + '\n' : '') +
    (details.license ? 'Licencia: ' + details.license + '\n' : '') +
    (details.source ? 'Fuente: ' + details.source : '') + duration

  if (details.coverUrl) {
    try {
      const cover = await fetchBuffer(details.coverUrl, MAX_IMAGE_BYTES, 'image/')
      await sock.sendMessage(jid, {
        image: cover.buffer,
        mimetype: cover.type,
        caption
      }, { quoted: msg })
    } catch (error) {
      console.error('No se pudo enviar la portada del audio:', error?.message || error)
    }
  }

  await sock.sendMessage(jid, {
    audio: audio.buffer,
    mimetype: audio.type,
    fileName: title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 90) +
      (audio.type.includes('mpeg') ? '.mp3' : '.audio'),
    ptt: false
  }, { quoted: msg })
}

function formatTrackDuration(milliseconds) {
  const seconds = Math.floor(Number(milliseconds || 0) / 1000)
  if (!seconds) return ''
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

async function fetchSocialMedia(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; OAXACO-BOT/1.0)' },
    signal: AbortSignal.timeout(25000)
  })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const type = (response.headers.get('content-type') || '').split(';')[0].toLowerCase()
  if (!type.startsWith('video/') && !type.startsWith('image/')) throw new Error('El proveedor no devolvió video ni imagen.')
  const limit = type.startsWith('video/') ? MAX_SOCIAL_VIDEO_BYTES : MAX_IMAGE_BYTES
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > limit) throw new Error('El archivo supera el límite permitido.')
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!buffer.length || buffer.length > limit) throw new Error('Archivo vacío o demasiado grande.')
  return { buffer, type }
}

export async function handleMediaSearch(sock, msg) {
  const jid = msg.key.remoteJid
  const body = msg.message?.conversation || msg.message?.extendedTextMessage?.text || ''
  const match = body.match(/^\.(play|audio|play2|video|tiktok|tt|instagram|ig|reels|reel|facebook|fb|fbdl)\s*([\s\S]*)$/i)
  if (!match) return false

  const command = match[1].toLowerCase()
  const query = (match[2] || '').trim()
  if (query && isKpopRelatedQuery(query)) {
    await sock.sendMessage(jid, { text: KPOP_BLOCK_MESSAGE }, { quoted: msg })
    return true
  }
  const isAudio = command === 'play' || command === 'audio'
  const isVideo = command === 'play2' || command === 'video'
  const isSocial = ['tiktok', 'tt', 'instagram', 'ig', 'reels', 'reel', 'facebook', 'fb', 'fbdl'].includes(command)
  const socialPlatform = ['tiktok', 'tt'].includes(command) ? 'tiktok' : ['facebook', 'fb', 'fbdl'].includes(command) ? 'facebook' : 'instagram'
  const isImage = !isAudio && !isVideo && !isSocial
  const reply = text => sock.sendMessage(jid, { text }, { quoted: msg })

  if (!query) {
    await reply(isAudio
      ? '🎵 Escribe canción y artista. Ejemplo: .play Viva la Vida Coldplay'
      : isVideo
        ? '🎬 Escribe el tema del video. Buscaré videos libres o con licencia abierta. Ejemplo: .play2 naturaleza'
        : isSocial
          ? (socialPlatform === 'tiktok' ? '🎬 Pega el enlace de un TikTok. Ejemplo: .tt https://www.tiktok.com/@usuario/video/...' : socialPlatform === 'facebook' ? '📘 Pega el enlace de un video público de Facebook. Ejemplo: .fb https://www.facebook.com/watch/...' : '📸 Pega el enlace de un Reel o publicación pública. Ejemplo: .ig https://www.instagram.com/reel/...')
          : '📌 Escribe qué imagen quieres. Ejemplo: .pin paisaje de Oaxaca')
    return true
  }

  // Enlaces directos de archivos autorizados: Internet Archive / Wikimedia Commons.
  if (/^https:\/\//i.test(query) && !isSocial) {
    let sourceHost = ''
    try { sourceHost = new URL(query).hostname.toLowerCase().replace(/^www\\./, '') } catch {}
    const ytAudioSource = isAudio && (sourceHost === 'archive.org' || sourceHost.endsWith('.archive.org'))
    const ytVideoSource = isVideo && (
      sourceHost === 'archive.org' || sourceHost.endsWith('.archive.org') ||
      sourceHost === 'wikimedia.org' || sourceHost.endsWith('.wikimedia.org') ||
      sourceHost === 'commons.wikimedia.org'
    )

    if (ytAudioSource || ytVideoSource) {
      try {
        await reply(ytAudioSource ? '🎵 Procesando archivo de audio autorizado…' : '🎬 Procesando video autorizado…')
        if (ytAudioSource) {
          const track = await downloadMp3WithYtDlp(query)
          await sock.sendMessage(jid, {
            audio: track.audioBuffer,
            mimetype: track.mimetype,
            fileName: track.fileName,
            ptt: false
          }, { quoted: msg })
        } else {
          const video = await downloadVideoWithYtDlp(query)
          await sock.sendMessage(jid, {
            video: video.videoBuffer,
            mimetype: video.mimetype,
            caption: video.title
          }, { quoted: msg })
        }
      } catch (error) {
        await reply('No pude procesar ese archivo: ' + String(error?.message || 'error desconocido').slice(0, 220))
      }
      return true
    }

    // Los demás enlaces siguen por los manejadores existentes.
    return false
  }

  try {
    if (isSocial) {
      let parsed
      try { parsed = new URL(query) } catch { throw new Error('Pega un enlace completo y válido.') }
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
      const allowed = socialPlatform === 'tiktok'
        ? ['tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com']
        : socialPlatform === 'facebook' ? ['facebook.com', 'fb.watch', 'fb.gg'] : ['instagram.com', 'instagr.am']
      if (!allowed.some(domain => host === domain || host.endsWith('.' + domain))) {
        throw new Error('El enlace no corresponde a ' + (socialPlatform === 'tiktok' ? 'TikTok.' : socialPlatform === 'facebook' ? 'Facebook.' : 'Instagram.'))
      }
      await reply('⏳ Procesando enlace de ' + (socialPlatform === 'tiktok' ? 'TikTok' : socialPlatform === 'facebook' ? 'Facebook' : 'Instagram') + '...')
      const endpoint = 'https://dix.lat/v1/' + socialPlatform + '?url=' + encodeURIComponent(query)
      const result = await fetchJson(endpoint, 30000)
      if (!result?.success || !result?.data) throw new Error('El proveedor no encontró contenido público descargable.')
      const data = result.data
      const caption = (socialPlatform === 'tiktok' ? '🎵 *TIKTOK*\n' : socialPlatform === 'facebook' ? '📘 *FACEBOOK*\n' : '📸 *INSTAGRAM*\n') +
        (data.title || data.author || 'Contenido público')
      const candidates = socialPlatform === 'tiktok' && Array.isArray(data.images) && data.images.length
        ? data.images.slice(0, 8).map(url => ({ url }))
        : socialPlatform === 'instagram' && Array.isArray(data.data)
          ? data.data.slice(0, 8).map(item => ({ url: item.url || item.video || item.image })).filter(item => item.url)
          : socialPlatform === 'facebook' && Array.isArray(data.data)
          ? data.data.filter(item => !item.shouldRender && item.url).slice(0, 4).map(item => ({ url: item.url }))
          : [{ url: data.video || data.video_hd || data.video_wm || data.url }].filter(item => item.url)
      let sent = 0
      for (const item of candidates) {
        try {
          const media = await fetchSocialMedia(item.url)
          if (media.type.startsWith('video/')) {
            await sock.sendMessage(jid, { video: media.buffer, mimetype: media.type, caption: sent === 0 ? caption : '' }, { quoted: msg })
          } else {
            await sock.sendMessage(jid, { image: media.buffer, mimetype: media.type, caption: sent === 0 ? caption : '' }, { quoted: msg })
          }
          sent++
        } catch (error) {
          console.error('No se pudo enviar un elemento social:', error?.message || error)
        }
      }
      if (!sent) throw new Error('No se pudo descargar ningún archivo. Puede ser privado, eliminado o no compatible.')
      await reply('✅ Envié ' + sent + ' archivo(s) de ' + (socialPlatform === 'tiktok' ? 'TikTok.' : socialPlatform === 'facebook' ? 'Facebook.' : 'Instagram.'))
      return true
    }

    if (isVideo) {
      const params = {
        action: 'query',
        generator: 'search',
        gsrsearch: query + ' filetype:video',
        gsrnamespace: '6',
        gsrlimit: '10',
        prop: 'imageinfo',
        iiprop: 'url|mime|extmetadata'
      }
      const data = await fetchJson(commonsApi(params), 20000)
      const pages = Object.values(data.query?.pages || {})
      for (const page of pages) {
        const info = page.imageinfo?.[0]
        if (!info?.url || !/^video\/(mp4|webm)$/i.test(info.mime || '')) continue
        try {
          const { buffer, type } = await fetchBuffer(info.url, MAX_VIDEO_BYTES, 'video/')
          const license = info.extmetadata?.LicenseShortName?.value?.replace(/<[^>]*>/g, '') || 'Licencia indicada por Wikimedia Commons'
          await sock.sendMessage(jid, {
            video: buffer,
            mimetype: type,
            caption: '🎬 *VIDEO DE WIKIMEDIA COMMONS*\n' +
              String(page.title || 'Video').replace(/^File:/, '').slice(0, 150) +
              '\nLicencia: ' + license +
              '\nFuente: ' + (info.descriptionurl || 'https://commons.wikimedia.org/')
          }, { quoted: msg })
          return true
        } catch (error) {
          console.error('No se pudo enviar video de Commons:', error?.message || error)
        }
      }
      await reply('😿 No encontré un video MP4/WebM libre que pueda enviar para: ' + query + '. Prueba con otras palabras.')
      return true
    }

    if (isAudio) {
      const url = new URL('https://itunes.apple.com/search')
      url.searchParams.set('term', query)
      url.searchParams.set('entity', 'song')
      url.searchParams.set('limit', '5')
      const data = await fetchJson(url.toString())
      const first = (data.results || []).find(item => item.trackName)
      const search = encodeURIComponent(first ? first.trackName + ' ' + first.artistName : query)
      const officialLinks = [
        '🎧 YouTube Music: https://music.youtube.com/search?q=' + search,
        '🍎 Apple Music: https://music.apple.com/search?term=' + search,
        '🟢 Spotify: https://open.spotify.com/search/' + search
      ].join('\n')

      // Primera opción: catálogo Jamendo. Solo descarga pistas con permiso explícito del artista.
      try {
        const jamendo = await findJamendoAudio(first ? first.trackName + ' ' + first.artistName : query)
        if (jamendo) {
          await sendAudioWithCover(sock, jid, msg,
            { buffer: jamendo.buffer, type: jamendo.type },
            {
              title: jamendo.title,
              artist: jamendo.creator,
              coverUrl: jamendo.coverUrl || first?.artworkUrl100?.replace(/100x100bb/, '600x600bb'),
              license: jamendo.license,
              source: jamendo.source,
              duration: jamendo.duration || formatTrackDuration(first?.trackTimeMillis)
            })
          return true
        }
      } catch (error) {
        console.error('Búsqueda de audio en Jamendo no disponible:', error?.message || error)
      }

      // Busca una grabación completa cuya ficha publique una licencia identificable.
      try {
        const audioQuery = first ? first.trackName + ' ' + first.artistName : query
        const params = {
          action: 'query',
          generator: 'search',
          gsrsearch: audioQuery + ' filetype:audio',
          gsrnamespace: '6',
          gsrlimit: '12',
          prop: 'imageinfo',
          iiprop: 'url|mime|extmetadata'
        }
        const commons = await fetchJson(commonsApi(params), 20000)
        for (const page of Object.values(commons.query?.pages || {})) {
          const info = page.imageinfo?.[0]
          const metadata = info?.extmetadata || {}
          const license = [
            metadata.LicenseUrl?.value || '',
            metadata.LicenseShortName?.value || ''
          ].join(' ').replace(/<[^>]*>/g, ' ').trim()
          if (!info?.url || !/^audio\/(mpeg|ogg|opus|wav|flac)$/i.test(info.mime || '') || !reusableAudioLicense(license)) continue
          try {
            const audio = await fetchBuffer(info.url, MAX_AUDIO_BYTES, 'audio/')
            await sendAudioWithCover(sock, jid, msg, audio, {
              title: String(page.title || audioQuery).replace(/^File:/, '').slice(0, 140),
              artist: first?.artistName || '',
              coverUrl: first?.artworkUrl100?.replace(/100x100bb/, '600x600bb'),
              license,
              source: info.descriptionurl || 'https://commons.wikimedia.org/',
              duration: formatTrackDuration(first?.trackTimeMillis)
            })
            return true
          } catch (error) {
            console.error('No se pudo enviar audio libre de Commons:', error?.message || error)
          }
        }
      } catch (error) {
        console.error('Búsqueda de audio con licencia abierta no disponible:', error?.message || error)
      }

      // Fallback de música completa en Internet Archive: solo licencias que permiten reutilización comercial.
      try {
        const archived = await findArchiveAudio(first ? first.trackName + ' ' + first.artistName : query)
        if (archived) {
          await sendAudioWithCover(sock, jid, msg,
            { buffer: archived.buffer, type: archived.type },
            {
              title: archived.title || query,
              artist: archived.creator,
              coverUrl: first?.artworkUrl100?.replace(/100x100bb/, '600x600bb') || archived.coverUrl,
              license: archived.license,
              source: archived.source,
              duration: formatTrackDuration(first?.trackTimeMillis)
            })
          return true
        }
      } catch (error) {
        console.error('Búsqueda de música abierta en Internet Archive no disponible:', error?.message || error)
      }

      await reply('🎵 No encontré una grabación completa con licencia abierta que permita reutilización comercial. No puedo descargar canciones comerciales sin autorización. Escúchala en un servicio oficial:\n' + officialLinks)
      return true
    }

    // Pixabay is optional (free API key); Wikimedia Commons is the no-key fallback.
    let sent = 0
    const pixabayKey = process.env.PIXABAY_API_KEY
    if (pixabayKey) {
      try {
        const pixabayUrl = new URL('https://pixabay.com/api/')
        pixabayUrl.searchParams.set('key', pixabayKey)
        pixabayUrl.searchParams.set('q', query)
        pixabayUrl.searchParams.set('lang', 'es')
        pixabayUrl.searchParams.set('safesearch', 'true')
        pixabayUrl.searchParams.set('per_page', '8')
        const pixabay = await fetchJson(pixabayUrl.toString())
        for (const item of (pixabay.hits || []).slice(0, 4)) {
          try {
            const { buffer } = await fetchBuffer(item.webformatURL, MAX_IMAGE_BYTES, 'image/')
            await sock.sendMessage(jid, {
              image: buffer,
              caption: '📷 ' + String(item.tags || query).slice(0, 180) +
                '\nFuente: Pixabay — ' + (item.pageURL || 'https://pixabay.com/')
            }, { quoted: msg })
            sent++
          } catch (error) {
            console.error('No se pudo enviar imagen de Pixabay:', error?.message || error)
          }
        }
      } catch (error) {
        console.error('Pixabay no respondió; se usará Commons:', error?.message || error)
      }
    }

    if (!sent) {
      const params = {
        action: 'query',
        generator: 'search',
        gsrsearch: query + ' filetype:bitmap',
        gsrnamespace: '6',
        gsrlimit: '8',
        prop: 'imageinfo',
        iiprop: 'url|mime|extmetadata',
        iiurlwidth: '1200'
      }
      const data = await fetchJson(commonsApi(params))
      const pages = Object.values(data.query?.pages || {})
      for (const page of pages.slice(0, 8)) {
        try {
          const info = page.imageinfo?.[0]
          if (!info?.thumburl || !/^image\//i.test(info.mime || '')) continue
          const { buffer } = await fetchBuffer(info.thumburl, MAX_IMAGE_BYTES, 'image/')
          const license = info.extmetadata?.LicenseShortName?.value?.replace(/<[^>]*>/g, '') || 'Wikimedia Commons'
          await sock.sendMessage(jid, {
            image: buffer,
            caption: '🖼️ ' + String(page.title || 'Imagen').replace(/^File:/, '').slice(0, 180) +
              '\nLicencia: ' + license + '\n' + (info.descriptionurl || 'https://commons.wikimedia.org/')
          }, { quoted: msg })
          sent++
          if (sent >= 4) break
        } catch (error) {
          console.error('No se pudo enviar imagen de Commons:', error?.message || error)
        }
      }
    }

    if (!sent) {
      await reply('😿 No encontré imágenes para: ' + query + '. Prueba con otras palabras.')
      return true
    }
    await reply('📌 Envié ' + sent + ' imagen(es) para: *' + query + '*')
    return true
  } catch (error) {
    console.error('Error en búsqueda multimedia:', error?.message || error)
    await reply(isAudio
      ? '😿 No pude buscar o enviar audios ahora. Inténtalo de nuevo en un momento.'
      : isVideo
        ? '😿 No pude buscar o enviar videos ahora. Inténtalo de nuevo en un momento.'
        : isSocial
        ? '😿 No pude procesar ese enlace. Comprueba que sea público y vuelve a intentarlo.'
        : '😿 No pude buscar o enviar imágenes ahora. Inténtalo de nuevo en un momento.')
    return true
  }
}
