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

function commonsApi(params) {
  const url = new URL('https://commons.wikimedia.org/w/api.php')
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  url.searchParams.set('format', 'json')
  url.searchParams.set('origin', '*')
  return url.toString()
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
  const match = body.match(/^\.(play|audio|play2|video|tiktok|tt|instagram|ig|reels|reel)\s*([\s\S]*)$/i)
  if (!match) return false

  const command = match[1].toLowerCase()
  const query = (match[2] || '').trim()
  const isAudio = command === 'play' || command === 'audio'
  const isVideo = command === 'play2' || command === 'video'
  const isSocial = ['tiktok', 'tt', 'instagram', 'ig', 'reels', 'reel'].includes(command)
  const socialPlatform = ['tiktok', 'tt'].includes(command) ? 'tiktok' : 'instagram'
  const isImage = !isAudio && !isVideo && !isSocial
  const reply = text => sock.sendMessage(jid, { text }, { quoted: msg })

  if (!query) {
    await reply(isAudio
      ? '🎵 Escribe canción y artista. Ejemplo: .play Viva la Vida Coldplay'
      : isVideo
        ? '🎬 Escribe el tema del video. Buscaré videos libres o con licencia abierta. Ejemplo: .play2 naturaleza'
        : isSocial
          ? (socialPlatform === 'tiktok' ? '🎬 Pega el enlace de un TikTok. Ejemplo: .tt https://www.tiktok.com/@usuario/video/...' : '📸 Pega el enlace de un Reel o publicación pública. Ejemplo: .ig https://www.instagram.com/reel/...')
          : '📌 Escribe qué imagen quieres. Ejemplo: .pin paisaje de Oaxaca')
    return true
  }

  // Keep the existing direct-file path for user-supplied authorized media URLs.
  if (/^https:\/\//i.test(query) && !isSocial) return false

  try {
    if (isSocial) {
      let parsed
      try { parsed = new URL(query) } catch { throw new Error('Pega un enlace completo y válido.') }
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
      const allowed = socialPlatform === 'tiktok'
        ? ['tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com']
        : ['instagram.com', 'instagr.am']
      if (!allowed.some(domain => host === domain || host.endsWith('.' + domain))) {
        throw new Error('El enlace no corresponde a ' + (socialPlatform === 'tiktok' ? 'TikTok.' : 'Instagram.'))
      }
      await reply('⏳ Procesando enlace de ' + (socialPlatform === 'tiktok' ? 'TikTok' : 'Instagram') + '...')
      const endpoint = 'https://dix.lat/v1/' + socialPlatform + '?url=' + encodeURIComponent(query)
      const result = await fetchJson(endpoint, 30000)
      if (!result?.success || !result?.data) throw new Error('El proveedor no encontró contenido público descargable.')
      const data = result.data
      const caption = (socialPlatform === 'tiktok' ? '🎵 *TIKTOK*\n' : '📸 *INSTAGRAM*\n') +
        (data.title || data.author || 'Contenido público')
      const candidates = socialPlatform === 'tiktok' && Array.isArray(data.images) && data.images.length
        ? data.images.slice(0, 8).map(url => ({ url }))
        : socialPlatform === 'instagram' && Array.isArray(data.data)
          ? data.data.slice(0, 8).map(item => ({ url: item.url || item.video || item.image })).filter(item => item.url)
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
      await reply('✅ Envié ' + sent + ' archivo(s) de ' + (socialPlatform === 'tiktok' ? 'TikTok.' : 'Instagram.'))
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
      url.searchParams.set('limit', '8')
      const data = await fetchJson(url.toString())
      const tracks = (data.results || []).filter(item => item.trackName)
      const search = encodeURIComponent(query)
      const officialLinks = [
        '🎧 YouTube Music: https://music.youtube.com/search?q=' + search,
        '🍎 Apple Music: https://music.apple.com/search?term=' + search,
        '🟢 Spotify: https://open.spotify.com/search/' + search
      ].join('\n')
      const first = tracks[0]
      const selected = tracks.filter(item => item.previewUrl).slice(0, 3)
      if (selected.length) {
        await reply('🎵 *RESULTADO DE MÚSICA*\n*' + String(first.trackName || query) + '* — ' +
          String(first.artistName || 'Artista desconocido') +
          '\n▶️ Canción completa (si está disponible): ' + (first.trackViewUrl || 'https://music.apple.com/') +
          '\n\n' + officialLinks +
          '\n\nEnvío hasta ' + selected.length + ' vista(s) previa(s).')
        for (const track of selected) {
          try {
            const { buffer } = await fetchBuffer(track.previewUrl, MAX_AUDIO_BYTES, 'audio/')
            await sock.sendMessage(jid, {
              audio: buffer,
              mimetype: 'audio/mp4',
              fileName: (track.trackName || 'preview').replace(/[\\/:*?"<>|]/g, '').slice(0, 70) + '.m4a',
              ptt: false,
              contextInfo: { externalAdReply: {
                title: String(track.trackName || 'Vista previa').slice(0, 100),
                body: String(track.artistName || 'Apple Music').slice(0, 100),
                sourceUrl: track.trackViewUrl || 'https://music.apple.com/'
              } }
            }, { quoted: msg })
          } catch (error) {
            console.error('No se pudo enviar preview:', error?.message || error)
          }
        }
        return true
      }

      // If no licensed preview is available, look for a complete open-license audio file.
      try {
        const params = {
          action: 'query',
          generator: 'search',
          gsrsearch: query + ' filetype:audio',
          gsrnamespace: '6',
          gsrlimit: '10',
          prop: 'imageinfo',
          iiprop: 'url|mime|extmetadata'
        }
        const commons = await fetchJson(commonsApi(params), 20000)
        for (const page of Object.values(commons.query?.pages || {})) {
          const info = page.imageinfo?.[0]
          if (!info?.url || !/^audio\/(mpeg|ogg|opus|wav|flac)$/i.test(info.mime || '')) continue
          try {
            const { buffer, type } = await fetchBuffer(info.url, MAX_AUDIO_BYTES, 'audio/')
            const license = info.extmetadata?.LicenseShortName?.value?.replace(/<[^>]*>/g, '') || 'Licencia indicada por Wikimedia Commons'
            await sock.sendMessage(jid, {
              audio: buffer,
              mimetype: type,
              fileName: String(page.title || 'audio').replace(/^File:/, '').slice(0, 90),
              ptt: false
            }, { quoted: msg })
            await reply('🎵 Audio de licencia abierta enviado.\nLicencia: ' + license + '\nFuente: ' + (info.descriptionurl || 'https://commons.wikimedia.org/') + '\n\n' + officialLinks)
            return true
          } catch (error) {
            console.error('No se pudo enviar audio de Commons:', error?.message || error)
          }
        }
      } catch (error) {
        console.error('Búsqueda de audio libre no disponible:', error?.message || error)
      }
      await reply('🎵 No hay vista previa ni audio libre compatible para ese resultado. Puedes escuchar la canción completa en servicios oficiales:\n' + officialLinks)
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
