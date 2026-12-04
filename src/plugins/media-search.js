const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_AUDIO_BYTES = 12 * 1024 * 1024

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

export async function handleMediaSearch(sock, msg) {
  const jid = msg.key.remoteJid
  const body = msg.message?.conversation || msg.message?.extendedTextMessage?.text || ''
  const match = body.match(/^\.(play|audio|pin|img|imagen|image)\s*([\s\S]*)$/i)
  if (!match) return false

  const command = match[1].toLowerCase()
  const query = (match[2] || '').trim()
  const isAudio = command === 'play' || command === 'audio'
  const isImage = !isAudio
  const reply = text => sock.sendMessage(jid, { text }, { quoted: msg })

  if (!query) {
    await reply(isAudio
      ? '🎵 Escribe canción y artista. Ejemplo: .play Viva la Vida Coldplay'
      : '📌 Escribe qué imagen quieres. Ejemplo: .pin paisaje de Oaxaca')
    return true
  }

  // Keep the existing direct-file path for user-supplied authorized media URLs.
  if (/^https:\/\//i.test(query)) return false

  try {
    if (isAudio) {
      const url = new URL('https://itunes.apple.com/search')
      url.searchParams.set('term', query)
      url.searchParams.set('entity', 'song')
      url.searchParams.set('limit', '8')
      const data = await fetchJson(url.toString())
      const tracks = (data.results || []).filter(item => item.previewUrl && item.trackName)
      if (!tracks.length) {
        await reply('😿 No encontré una vista previa de audio para: ' + query + '\nPrueba con canción y artista.')
        return true
      }
      const selected = tracks.slice(0, 3)
      await reply('🎵 *RESULTADOS DE AUDIO*\n' + selected.length + ' vista(s) previa(s) encontradas para: *' + query + '*')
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
    const results = pages
      .filter(page => page.imageinfo?.[0]?.thumburl && /^image\//i.test(page.imageinfo[0].mime || ''))
      .slice(0, 4)
    if (!results.length) {
      await reply('😿 No encontré imágenes en Wikimedia Commons para: ' + query + '. Prueba con otras palabras.')
      return true
    }
    await reply('📌 *IMÁGENES ENCONTRADAS*\n🔎 ' + query + '\n🖼️ Enviando ' + results.length + ' resultado(s)...')
    for (const page of results) {
      try {
        const info = page.imageinfo[0]
        const { buffer } = await fetchBuffer(info.thumburl, MAX_IMAGE_BYTES, 'image/')
        const license = info.extmetadata?.LicenseShortName?.value?.replace(/<[^>]*>/g, '') || 'Wikimedia Commons'
        await sock.sendMessage(jid, {
          image: buffer,
          caption: '🖼️ ' + String(page.title || 'Imagen').replace(/^File:/, '').slice(0, 180) +
            '\nLicencia: ' + license + '\n' + (info.descriptionurl || 'https://commons.wikimedia.org/')
        }, { quoted: msg })
      } catch (error) {
        console.error('No se pudo enviar imagen de Commons:', error?.message || error)
      }
    }
    return true
  } catch (error) {
    console.error('Error en búsqueda multimedia:', error?.message || error)
    await reply(isAudio
      ? '😿 No pude buscar o enviar audios ahora. Inténtalo de nuevo en un momento.'
      : '😿 No pude buscar o enviar imágenes ahora. Inténtalo de nuevo en un momento.')
    return true
  }
}
