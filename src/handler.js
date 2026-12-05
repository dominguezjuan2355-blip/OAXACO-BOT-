import { topRanking } from './plugins/top.js'
import { downloadContentFromMessage } from '@whiskeysockets/baileys'
import sharp from 'sharp'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { createVideoSoundSticker, sendRandomSoundEffect } from './plugins/sound-sticker.js'
import { downloadLicensedYouTubeAudio } from './plugins/youtube-audio.js'
import { searchAndDownloadJamendoAudio } from './plugins/jamendo-audio.js'
import { searchAndDownloadCommonsVideo } from './plugins/commons-video.js'

const prefix = process.env.PREFIX || '.'
const botName = process.env.BOT_NAME || 'OAXACO BOT'

const consejos = [
  'No tienes que resolver todo hoy; avanza un paso a la vez.',
  'La constancia le gana a la motivación cuando la motivación falla.',
  'Pregunta, aprende y vuelve a intentarlo.',
  'Cuida tu tiempo: es de las pocas cosas que no se recuperan.',
  'Un error no te define; lo importante es qué haces después.'
]

const partidas = new Map()
const juegosExtra = new Map()

const mutedMembers = new Set()
const muteFile = './data/muted-members.json'
let muteDataReady = false

async function loadMutedMembers() {
  if (muteDataReady) return
  muteDataReady = true
  try {
    const saved = JSON.parse(await readFile(muteFile, 'utf8'))
    if (Array.isArray(saved)) for (const item of saved) if (typeof item === 'string') mutedMembers.add(item)
  } catch (error) {
    if (error?.code !== 'ENOENT') console.error('No se pudo leer la lista de silenciados:', error?.message || error)
  }
}

async function saveMutedMembers() {
  await mkdir('./data', { recursive: true })
  const temp = muteFile + '.tmp'
  await writeFile(temp, JSON.stringify([...mutedMembers], null, 2))
  await rename(temp, muteFile)
}

const normalizeJid = value => String(value || '').replace(/:\d+@/, '@')

const antiLinkFile = './data/antilink.json'
let antiLinkGroups = new Set()
let antiLinkReady = false

async function loadAntiLink() {
  if (antiLinkReady) return
  antiLinkReady = true
  try {
    const saved = JSON.parse(await readFile(antiLinkFile, 'utf8'))
    if (Array.isArray(saved)) antiLinkGroups = new Set(saved.filter(x => typeof x === 'string'))
  } catch (error) {
    if (error?.code !== 'ENOENT') console.error('No se pudo leer la configuración anti-enlaces:', error?.message || error)
  }
}

async function saveAntiLink() {
  await mkdir('./data', { recursive: true })
  const temp = antiLinkFile + '.tmp'
  await writeFile(temp, JSON.stringify([...antiLinkGroups], null, 2))
  await rename(temp, antiLinkFile)
}

const warnFile = './data/warnings.json'
let warnData = {}
let warnDataReady = false

async function loadWarnings() {
  if (warnDataReady) return
  warnDataReady = true
  try {
    const saved = JSON.parse(await readFile(warnFile, 'utf8'))
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) warnData = saved
  } catch (error) {
    if (error?.code !== 'ENOENT') console.error('No se pudo leer el registro de advertencias:', error?.message || error)
  }
}

async function saveWarnings() {
  await mkdir('./data', { recursive: true })
  const temp = warnFile + '.tmp'
  await writeFile(temp, JSON.stringify(warnData, null, 2))
  await rename(temp, warnFile)
}

const preguntas = [
  { q: '¿Cuál es la capital de Oaxaca?', a: 'oaxaca de juarez', hint: 'Empieza con Oaxaca.' },
  { q: '¿Cuántos lados tiene un hexágono?', a: '6', hint: 'Es un número par.' },
  { q: '¿Qué planeta es conocido como el planeta rojo?', a: 'marte', hint: 'Su nombre tiene cinco letras.' },
  { q: '¿Cuánto es 9 × 7?', a: '63', hint: 'Está entre 60 y 65.' },
  { q: '¿Cuál es el océano más grande?', a: 'pacifico', hint: 'Baña la costa de Oaxaca.' }
]

const chistes = [
  '¿Qué hace una abeja en el gimnasio? ¡Zum-ba!',
  '¿Qué le dijo un techo a otro? Techo de menos.',
  '¿Por qué el libro de matemáticas estaba triste? Porque tenía muchos problemas.',
  '¿Qué hace una computadora cuando tiene frío? Cierra Windows.',
  '¿Cuál es el colmo de un jardinero? Que siempre lo dejen plantado.',
  'Mi cartera y yo tenemos una relación a distancia: nunca nos vemos.',
  'Le dije a mi celular que necesitaba espacio… y borró mis fotos.',
  '¿Qué hace una vaca cuando sale el sol? Sombra.',
  'El Wi-Fi y yo somos iguales: cuando más me necesitan, me desconecto.',
  '¿Qué le dijo un semáforo a otro? No me mires, me estoy cambiando.',
  'Fui a comprar paciencia, pero se había agotado.',
  'Mi cama y yo somos compatibles, pero el despertador no acepta la relación.',
  '¿Qué hace un pez? Nada. ¿Y el otro? Nada también.',
  'No soy flojo, estoy en modo ahorro de energía.',
  'Quise organizar mi vida, pero no encontré dónde va cada cosa.',
  '¿Por qué el tomate se puso rojo? Porque vio la ensalada.',
  'El lunes debería venir con botón de omitir.',
  'Mi memoria es buenísima… se me olvidó para qué entré aquí.'
]

const menu = [
  '╭━━〔 🌵 ' + botName + ' 〕━━╮',
  '┃ ✦ .menu',
  '┃ ✦ .ia (IA externa pendiente de proveedor compatible)',
  '┃ ✦ IA conversacional: integración pendiente',
  '┃ ✦ .pin / .img / .imagen búsqueda (Pinterest)',
  '┃ ✦ .play / .audio canción o enlace MP3 autorizado',
  '┃ ✦ .tiktok / .tt enlace de TikTok',
  '┃ ✦ .instagram / .ig / .reel enlace de Instagram',
  '┃ ✦ .facebook / .fb / .fbdl enlace público de Facebook',
  '┃ ✦ .play2 / .video busca y envía videos libres/CC',
  '┃ ✦ .ytmp3 / .ytmp4 enlace YouTube con licencia Creative Commons',
  '┃ ✦ .addbot 52XXXXXXXXXX vincular subbot (solo propietario)',
  '┃ ✦ .subbots ver todos y su estado',
  '┃ ✦ .botprimario 1 / main elegir el principal',
  '┃ ✦ .ping',
  '┃ ✦ .uptime',
  '┃',
  '┃ 🎲 DIVERSIÓN',
  '┃ ✦ .top [1-10] categoría / .topg categoría',
  '┃ ✦ .topguapos / .topguapas / .topcrush / .topmemes',
  '┃ ✦ .8ball pregunta',
  '┃ ✦ .moneda / .dado / .elegir opción1 | opción2',
  '┃ ✦ .chiste / .meme / .consejo',
  '┃ ✦ .sa (efecto) / responde a video (sticker con audio)',
  '┃ ✦ .sticker / .toimg',
  '┃ ✦ .hola / .feliz / .happy / .triste',
  '┃ ✦ .llorar / .cry / .reir / .laugh / .jaja',
  '┃ ✦ .enojado / .angry / .sad / .cafe',
  '┃ ✦ .buenosdias / .noches',
  '┃ ✦ .kiss / .love / .hug / .abrazo',
  '┃ ✦ .dance / .wave / .pat',
  '┃ ✦ .highfive / .choca',
  '┃ ✦ .ppt piedra | papel | tijera',
  '┃ ✦ .trivia / .responder / .adivina',
  '┃ ✦ .acertijo / .solucion / .cineemoji / .cine',
  '┃ ✦ .verdadfalso / .vf respuesta',
  '┃ ✦ .reto (reto creativo y seguro)',
  '┃ ✦ .ship @persona / .parejas',
  '┃',
  '┃ 👥 GRUPOS',
  '┃ ✦ .infogrupo / .admins / .linkgrupo / .id',
  '┃ ✦ .userinfo @persona / .getpp @persona',
  '┃ ✦ .encuesta pregunta | opción1 | opción2',
  '┃ ✦ .setname / .setdesc / .antilink on/off',
  '┃ ✦ .promote / .demote / .cerrar / .abrir',
  '┃ ✦ .del / .kick / .mute / .unmute',
  '┃ ✦ .warn / .warnings / .delwarn / .resetwarn',
  '╰━━━━━━━━━━━━━━━━━━╯',
  '🌺 Prefijo: ' + prefix
].join('\n')

const formatDuration = (seconds) => {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`].filter(Boolean).join(' ') || 'menos de 1m'
}

export async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.remoteJid === 'status@broadcast') return
  const jid = msg.key.remoteJid
  const isGroup = jid.endsWith('@g.us')
  const body = msg.message.conversation
    || msg.message.extendedTextMessage?.text
    || msg.message.imageMessage?.caption
    || msg.message.videoMessage?.caption
    || ''
  if (isGroup) {
    await loadMutedMembers()
    const senderJid = normalizeJid(msg.key.participant || '')
    const muteKey = jid + ':' + senderJid
    if (senderJid && mutedMembers.has(muteKey)) {
      try { await sock.sendMessage(jid, { delete: msg.key }) }
      catch (error) { console.error('No se pudo borrar mensaje de usuario silenciado:', error?.message || error) }
      return
    }
    await loadAntiLink()
    if (antiLinkGroups.has(jid) && /chat\.whatsapp\.com\/[\w-]+/i.test(body)) {
      try {
        const metadata = await sock.groupMetadata(jid)
        const sender = metadata.participants?.find(p => normalizeJid(p.id) === senderJid)
        const botJid = normalizeJid(sock.user?.id || '')
        const bot = metadata.participants?.find(p => normalizeJid(p.id) === botJid)
        if (!sender?.admin) {
          if (!bot?.admin) return
          await sock.sendMessage(jid, { delete: msg.key })
          return sock.sendMessage(jid, { text: '🔗 En este grupo no se permiten enlaces de invitación.' })
        }
      } catch (error) { console.error('Error en anti-enlaces:', error?.message || error) }
    }
  }
  if (!body.startsWith(prefix)) return

  const [rawCommand, ...args] = body.slice(prefix.length).trim().split(/\s+/)
  const cmd = (rawCommand || '').toLowerCase()
  const argumentText = args.join(' ')
  const reply = (text, extra = {}) => sock.sendMessage(jid, { text, ...extra }, { quoted: msg })

  if (cmd === 'menu' || cmd === 'help') {
    try {
      const menuGif = await readFile(new URL('../assets/menu.mp4', import.meta.url))
      return sock.sendMessage(jid, { video: menuGif, gifPlayback: true, caption: menu }, { quoted: msg })
    } catch (error) {
      if (error?.code !== 'ENOENT') console.error('No se pudo cargar assets/menu.gif:', error?.message || error)
      return reply(menu)
    }
  }
  if (['ia', 'gemini', 'chatgpt', 'bot', 'olvidaria', 'resetia'].includes(cmd)) {
    return reply('🧠 La IA conversacional está pendiente de conectar un proveedor verificado que permita este tipo de bot y a sus usuarios. No voy a enviar tus mensajes a un servicio externo sin verificar sus condiciones.')
  }

  if (cmd === 'ping') return reply('🏜️ OAXACO BOT activo.')

  if (cmd === 'play' || cmd === 'audio' || cmd === 'play2' || cmd === 'video') {
    const input = argumentText.trim()
    if (!input) return reply(cmd === 'play'
      ? '🎵 Usa .play canción/artista o pega un enlace directo a un MP3 autorizado.'
      : '🎬 Usa .play2 título o pega un enlace directo a un MP4 autorizado.')

    const isAudio = cmd === 'play' || cmd === 'audio'
    if (isAudio && /\bk[\s-]?pop\b/i.test(input)) return reply('😭 No encontramos tu mierda.')
    const directMedia = /^https:\/\//i.test(input) && /\.(mp3|m4a|ogg|opus|wav|mp4|webm)(?:[?#].*)?$/i.test(input)
    if (directMedia) {
      const isVideo = /\.(mp4|webm)(?:[?#].*)?$/i.test(input)
      if ((isAudio && isVideo) || (!isAudio && !isVideo)) {
        return reply(isAudio ? 'Ese enlace parece ser un video, no audio.' : 'Ese enlace parece ser audio, no video.')
      }
      try {
        const response = await fetch(input, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'OAXACO-BOT/1.0' } })
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const type = response.headers.get('content-type') || ''
        if (type && !(isAudio ? type.startsWith('audio/') || type === 'application/octet-stream' : type.startsWith('video/') || type === 'application/octet-stream')) {
          throw new Error('El servidor no entregó un archivo multimedia válido.')
        }
        const declaredLength = Number(response.headers.get('content-length') || 0)
        const limit = isAudio ? 16 * 1024 * 1024 : 48 * 1024 * 1024
        if (declaredLength > limit) throw new Error('El archivo supera el límite permitido.')
        const buffer = Buffer.from(await response.arrayBuffer())
        if (!buffer.length || buffer.length > limit) throw new Error('El archivo está vacío o supera el límite permitido.')
        return isAudio
          ? sock.sendMessage(jid, { audio: buffer, mimetype: type.startsWith('audio/') ? type : 'audio/mpeg', fileName: 'audio' }, { quoted: msg })
          : sock.sendMessage(jid, { video: buffer, mimetype: type.startsWith('video/') ? type : 'video/mp4', caption: '🎬 Video' }, { quoted: msg })
      } catch (error) {
        console.error('Error descargando archivo autorizado:', error?.message || error)
        return reply('No pude descargar ese archivo: ' + String(error?.message || 'error desconocido').slice(0, 180))
      }
    }
    if (isAudio && /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i.test(input)) {
      try {
        await reply('🔎 Revisando licencia y preparando el audio…')
        const result = await downloadLicensedYouTubeAudio(input)
        return sock.sendMessage(jid, {
          audio: result.buffer,
          mimetype: 'audio/mpeg',
          fileName: result.title.replace(/[\\/:*?"<>|]/g, '_') + '.mp3',
          ptt: false
        }, { quoted: msg })
      } catch (error) {
        console.error('Error en descarga de audio con licencia:', error?.message || error)
        return reply('No pude enviar ese audio: ' + String(error?.message || 'error desconocido').slice(0, 220))
      }
    }
    if (isAudio) {
      try {
        await reply('🎵 Buscando una pista completa con descarga permitida…')
        const result = await searchAndDownloadJamendoAudio(input)
        return sock.sendMessage(jid, {
          audio: result.buffer,
          mimetype: 'audio/mpeg',
          fileName: result.fileName,
          ptt: false
        }, { quoted: msg })
      } catch (error) {
        console.error('Error buscando audio abierto:', error?.message || error)
        return reply('🎵 ' + String(error?.message || 'No encontré una pista descargable.').slice(0, 260))
      }
    }
    if (!isAudio) {
      try {
        await reply('🎬 Buscando un video con licencia abierta…')
        const result = await searchAndDownloadCommonsVideo(input)
        return sock.sendMessage(jid, {
          video: result.buffer,
          mimetype: result.mime,
          fileName: result.fileName,
          caption: '🎬 *' + result.title + '*\\n' +
            result.license + '\\n' + result.source
        }, { quoted: msg })
      } catch (error) {
        console.error('Error buscando video con licencia abierta:', error?.message || error)
        return reply('🎬 ' + String(error?.message || 'No encontré un video descargable.').slice(0, 240))
      }
    }
    const query = encodeURIComponent(input)
    const url = isAudio
      ? 'https://music.youtube.com/search?q=' + query
      : 'https://www.youtube.com/results?search_query=' + query
    return reply((isAudio ? '🎵 *Búsqueda de música*' : '🎬 *Búsqueda de videos*') + '\n' + input + '\n' + url + '\n\nPara descargar desde YouTube, el video debe mostrar licencia Creative Commons o ser de dominio público. También puedes pegar un enlace directo a un archivo que tengas permiso de usar.')
  }
  if (cmd === 'pin' || cmd === 'img' || cmd === 'imagen' || cmd === 'image') {
    const query = argumentText.trim()
    if (!query) return reply('📌 Escribe qué imagen quieres buscar. Ejemplo: .pin anime Oaxaca')
    if (/\bk[\s-]?pop\b/i.test(query)) return reply('😭 No encontramos tu mierda.')
    try {
      if (/^https:\/\//i.test(query) && /\.(png|jpe?g|webp|gif)(?:[?#].*)?$/i.test(query)) {
        const response = await fetch(query, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'OAXACO-BOT/1.0' } })
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const type = response.headers.get('content-type') || ''
        if (!type.startsWith('image/')) throw new Error('El enlace no contiene una imagen.')
        const length = Number(response.headers.get('content-length') || 0)
        if (length > 10 * 1024 * 1024) throw new Error('La imagen supera 10 MB.')
        const buffer = Buffer.from(await response.arrayBuffer())
        if (!buffer.length || buffer.length > 10 * 1024 * 1024) throw new Error('La imagen está vacía o supera 10 MB.')
        return sock.sendMessage(jid, { image: buffer, caption: '🖼️ Imagen enviada por OAXACO BOT' }, { quoted: msg })
      }

      const sourceUrl = '/search/pins/?q=' + encodeURIComponent(query)
      const dataParam = JSON.stringify({
        options: {
          query,
          scope: 'pins',
          page_size: 10,
          rs: 'typed',
          auto_correction_disabled: false,
          bookmarks: ['']
        },
        context: {}
      })
      const endpoint = new URL('https://www.pinterest.com/resource/BaseSearchResource/get/')
      endpoint.searchParams.set('source_url', sourceUrl)
      endpoint.searchParams.set('data', dataParam)
      const response = await fetch(endpoint, {
        headers: {
          accept: 'application/json, text/javascript, */*; q=0.01',
          'accept-language': 'es-MX,es;q=0.9,en;q=0.8',
          referer: 'https://www.pinterest.com' + sourceUrl,
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          'x-requested-with': 'XMLHttpRequest',
          'x-pinterest-appstate': 'active',
          'x-pinterest-pws-handler': 'www/search/[scope].js',
          'x-pinterest-source-url': sourceUrl
        },
        signal: AbortSignal.timeout(20000)
      })
      if (!response.ok) throw new Error('Pinterest respondió HTTP ' + response.status)
      const data = await response.json()
      const payload = data?.resource_response?.data
      const pins = Array.isArray(payload) ? payload : payload?.results
      const results = Array.isArray(pins) ? pins.map(item => ({
        url: item?.images?.orig?.url || item?.images?.['736x']?.url || item?.images?.['474x']?.url,
        title: item?.title || item?.grid_title || 'Imagen de Pinterest',
        link: item?.id ? 'https://www.pinterest.com/pin/' + item.id + '/' : 'https://www.pinterest.com/'
      })).filter(item => item.url).slice(0, 5) : []
      if (!results.length) throw new Error('Pinterest no devolvió resultados de imágenes.')

      // Descarga las imágenes primero para evitar que WhatsApp reciba URLs remotas bloqueadas.
      const albumItems = []
      for (const item of results) {
        try {
          const imageResponse = await fetch(item.url, {
            headers: { 'user-agent': 'Mozilla/5.0 (compatible; OAXACO-BOT/1.0)', referer: 'https://www.pinterest.com/' },
            signal: AbortSignal.timeout(20000)
          })
          if (!imageResponse.ok) throw new Error('HTTP ' + imageResponse.status)
          const contentType = (imageResponse.headers.get('content-type') || '').split(';')[0].toLowerCase()
          if (!contentType.startsWith('image/')) throw new Error('Pinterest no devolvió una imagen')
          const declaredSize = Number(imageResponse.headers.get('content-length') || 0)
          if (declaredSize > 8 * 1024 * 1024) throw new Error('Imagen superior a 8 MB')
          const imageBuffer = Buffer.from(await imageResponse.arrayBuffer())
          if (!imageBuffer.length || imageBuffer.length > 8 * 1024 * 1024) throw new Error('Imagen vacía o superior a 8 MB')
          albumItems.push({ image: imageBuffer, caption: String(item.title).slice(0, 180) + '\n' + item.link })
        } catch (imageError) {
          console.error('No se pudo preparar una imagen de Pinterest:', imageError?.message || imageError)
        }
      }

      if (!albumItems.length) throw new Error('No se pudieron descargar las imágenes encontradas.')
      if (albumItems.length === 1) {
        await sock.sendMessage(jid, { image: albumItems[0].image, caption: albumItems[0].caption }, { quoted: msg })
      } else {
        // Baileys v7: crear el contenedor del álbum y asociar cada imagen con su clave.
        const album = await sock.sendMessage(jid, { album: { expectedImageCount: albumItems.length } }, { quoted: msg })
        for (const item of albumItems) {
          await sock.sendMessage(jid, {
            image: item.image,
            caption: item.caption,
            albumParentKey: album.key
          })
        }
      }
      await reply('📌 Envié ' + albumItems.length + ' imagen(es) de Pinterest en ' + (albumItems.length > 1 ? 'un solo álbum.' : 'un mensaje.'))
    } catch (error) {
      console.error('Error en .pin:', error?.message || error)
      return reply('No pude buscar imágenes ahora. Pinterest rechazó la búsqueda o no devolvió imágenes; inténtalo más tarde.')
    }
    return
  }

  if (cmd === 'uptime') return reply('⏱️ Tiempo activo: ' + formatDuration(process.uptime()))

  if (['top', 'topg', 'topguapos', 'topguapas', 'topcrush', 'topmemes'].includes(cmd)) {
    if (!isGroup) return reply('Este comando funciona en grupos.')
    const presets = {
      topguapos: 'más guapos',
      topguapas: 'más guapas',
      topcrush: 'crush del grupo',
      topmemes: 'más memes'
    }
    const parts = argumentText.trim().split(/\s+/).filter(Boolean)
    let limit = 10
    if (parts[0] && /^\d+$/.test(parts[0])) limit = Math.min(10, Math.max(1, Number(parts.shift())))
    const reason = presets[cmd] || parts.join(' ') || 'usuarios aleatorios'
    return topRanking(sock, msg, reason, limit)
  }

  if (cmd === '8ball' || cmd === 'oraculo') {
    if (!argumentText) return reply('Escribe una pregunta. Ejemplo: .8ball ¿ganará mi equipo?')
    const answers = ['Sí, definitivamente.', 'Todo apunta a que sí.', 'Puede ser.', 'Mejor vuelve a preguntar después.', 'No parece probable.', 'Las señales dicen que no.']
    return reply('🔮 ' + answers[Math.floor(Math.random() * answers.length)])
  }

  if (cmd === 'moneda' || cmd === 'coin') {
    return reply(Math.random() < 0.5 ? '🪙 Cayó águila.' : '🪙 Cayó sol.')
  }

  if (cmd === 'dado' || cmd === 'dice') {
    return reply('🎲 Salió: ' + (1 + Math.floor(Math.random() * 6)))
  }

  if (cmd === 'consejo') {
    return reply('🌿 ' + consejos[Math.floor(Math.random() * consejos.length)])
  }

  if (cmd === 'chiste') {
    return reply('😂 ' + chistes[Math.floor(Math.random() * chistes.length)])
  }

  if (cmd === 'elegir' || cmd === 'sorteo') {
    const options = argumentText.split('|').map(x => x.trim()).filter(Boolean)
    if (options.length < 2) return reply('Escribe al menos dos opciones separadas por |.\nEjemplo: .elegir pizza | tacos | torta')
    return reply('🎯 Yo elijo: *' + options[Math.floor(Math.random() * options.length)] + '*')
  }

  if (cmd === 'sa') {
    const context = msg.message.extendedTextMessage?.contextInfo
    const quoted = context?.quotedMessage
    const findVideo = content => {
      let current = content
      for (let depth = 0; current && depth < 5; depth++) {
        if (current.videoMessage) return current.videoMessage
        const wrapper = current.ephemeralMessage || current.documentWithCaptionMessage || current.associatedChildMessage
        current = wrapper?.message
      }
      return null
    }
    const videoMessage = msg.message.videoMessage || findVideo(quoted)
    if (videoMessage) {
      const videoEnvelope = msg.message.videoMessage
        ? msg
        : {
            key: {
              ...msg.key,
              id: context?.stanzaId || msg.key.id,
              participant: context?.participant || msg.key.participant,
              fromMe: false
            },
            message: quoted
          }
      try {
        await createVideoSoundSticker(sock, videoEnvelope, videoMessage)
        return
      } catch (error) {
        console.error('Error creando sticker con audio:', error?.message || error)
        return reply('😿 No pude crear el sticker con sonido. Comprueba que el video tenga audio y que FFmpeg esté disponible.')
      }
    }
    const hasQuotedMedia = quoted && (quoted.imageMessage || quoted.audioMessage || quoted.stickerMessage || quoted.documentMessage)
    if (hasQuotedMedia) return reply('🎬 Responde a un video para crear un sticker con su sonido. Las imágenes y audios no se convierten con este modo.')
    try {
      return await sendRandomSoundEffect(sock, jid, msg)
    } catch (error) {
      console.error('Error generando efecto de sonido:', error?.message || error)
      return reply('🔊 No pude generar el efecto de sonido. Revisa que FFmpeg esté disponible.')
    }
  }

  if (cmd === 'sticker' || cmd === 's') {
    const context = msg.message.extendedTextMessage?.contextInfo
    const imageMessage = msg.message.imageMessage || context?.quotedMessage?.imageMessage
    if (!imageMessage) return reply('🖼️ Envía una imagen con .sticker o responde a una imagen con .sticker.')
    const maxInputBytes = 8 * 1024 * 1024
    if (Number(imageMessage.fileLength || 0) > maxInputBytes) return reply('La imagen supera el límite de 8 MB. Envía una más ligera.')
    try {
      const stream = await downloadContentFromMessage(imageMessage, 'image')
      const chunks = []
      for await (const chunk of stream) chunks.push(chunk)
      const input = Buffer.concat(chunks)
      if (!input.length || input.length > maxInputBytes) return reply('No pude procesar esa imagen o supera los 8 MB.')
      let sticker = await sharp(input)
        .rotate()
        .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 78, effort: 4 })
        .toBuffer()
      if (sticker.length > 1024 * 1024) {
        sticker = await sharp(input)
          .rotate()
          .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 55, effort: 5 })
          .toBuffer()
      }
      if (sticker.length > 1024 * 1024) return reply('La imagen quedó demasiado pesada para convertirla en sticker. Prueba con otra.')
      return sock.sendMessage(jid, { sticker }, { quoted: msg })
    } catch (error) {
      console.error('Error creando sticker:', error?.message || error)
      return reply('😿 No pude convertir esa imagen. Prueba con JPG, PNG o WebP.')
    }
  }

  if (cmd === 'toimg') {
    const context = msg.message.extendedTextMessage?.contextInfo
    const stickerMessage = context?.quotedMessage?.stickerMessage || msg.message.stickerMessage
    if (!stickerMessage) return reply('Responde a un sticker con .toimg para convertirlo en imagen.')
    try {
      const stream = await downloadContentFromMessage(stickerMessage, 'sticker')
      const chunks = []
      for await (const chunk of stream) chunks.push(chunk)
      const input = Buffer.concat(chunks)
      if (!input.length || input.length > 8 * 1024 * 1024) return reply('No pude procesar ese sticker.')
      const image = await sharp(input).png().toBuffer()
      return sock.sendMessage(jid, { image, caption: '🖼️ Sticker convertido a imagen.' }, { quoted: msg })
    } catch (error) {
      console.error('Error convirtiendo sticker:', error?.message || error)
      return reply('😿 No pude convertir ese sticker.')
    }
  }

  if (cmd === 'meme') {
    try {
      const response = await fetch('https://meme-api.com/gimme/SpanishMeme', { headers: { 'User-Agent': 'OAXACO-BOT/1.0' }, signal: AbortSignal.timeout(10000) })
      if (!response.ok) throw new Error('Meme service unavailable')
      const data = await response.json()
      if (!data.url || !/\.(jpg|jpeg|png|webp)(\?|$)/i.test(data.url)) throw new Error('Invalid image')
      return sock.sendMessage(jid, { image: { url: data.url }, caption: '😂 *' + String(data.title || 'Meme del momento').slice(0, 180) + '*' }, { quoted: msg })
    } catch { return reply('😿 No pude conseguir un meme ahora. Inténtalo más tarde.') }
  }

  const animeReactions = {
    hola: { emoji: '👋', label: 'saluda a', urls: ['https://media.tenor.com/R_NC_-tZTYgAAAPo/bleach-anime-ichigo-%26-rukia.mp4', 'https://media.tenor.com/-Araah2gSs4AAAPo/itadori-yuji-jjk.mp4'] },
    feliz: { emoji: '😁', label: 'está feliz', urls: ['https://media.tenor.com/ZQndYO4NwBcAAAPo/gojo-satoru.mp4', 'https://media.tenor.com/UuGHB-dCG_gAAAPo/konata-happy.mp4'] },
    happy: { emoji: '😁', label: 'está feliz', urls: ['https://media.tenor.com/ZQndYO4NwBcAAAPo/gojo-satoru.mp4', 'https://media.tenor.com/UuGHB-dCG_gAAAPo/konata-happy.mp4'] },
    wave: { emoji: '👋', label: 'saluda a todos', urls: ['https://media.tenor.com/R_NC_-tZTYgAAAPo/bleach-anime-ichigo-%26-rukia.mp4', 'https://media.tenor.com/-Araah2gSs4AAAPo/itadori-yuji-jjk.mp4'] },
    dance: { emoji: '💃', label: 'se puso a bailar', urls: ['https://media.tenor.com/nqTDeAS9sL8AAAPo/fairy-tail-natsu.mp4', 'https://media.tenor.com/UuGHB-dCG_gAAAPo/konata-happy.mp4'] },
    pat: { emoji: '🤗', label: 'recibe una palmadita de ánimo', urls: ['https://media.tenor.com/7f9CqFtd4SsAAAPo/hug.mp4', 'https://media.tenor.com/RXbJCXFnwIwAAAPo/hugs-anime.mp4'] },
    triste: { emoji: '🥺', label: 'está triste', urls: ['https://media.tenor.com/YS2hbVD4hGIAAAPo/anime-noragami.mp4', 'https://media.tenor.com/VO2in_SxlvAAAAPo/sad-taiga-aisaka.mp4'] },
    llorar: { emoji: '😭', label: 'está llorando', urls: ['https://media.tenor.com/j_jAo-neywoAAAPo/marin-crying-marin-kitagawa.mp4', 'https://media.tenor.com/PYOMyiz9VckAAAPo/sad-anime-boy-crying.mp4'] },
    reir: { emoji: '🤣', label: 'se está riendo', urls: ['https://media.tenor.com/nqTDeAS9sL8AAAPo/fairy-tail-natsu.mp4', 'https://media.tenor.com/BP9vMzwRSZwAAAPo/laughing-lol.mp4'] },
    enojado: { emoji: '😡', label: 'está enojado', urls: ['https://media.tenor.com/tx3x8ANgbBwAAAPo/the-dreaming-boy-is-a-realist-yumemiru-danshi.mp4', 'https://media.tenor.com/pbqNBWOx6xUAAAPo/annoyed-anime-girl-annoyed.mp4'] },
    cafe: { emoji: '☕', label: 'se está tomando un cafecito', urls: ['https://media.tenor.com/MpCcg8u5LlAAAAPo/yui-hirasawa-k-on.mp4', 'https://media.tenor.com/Ny0Es5mpN5MAAAPo/coffee-ashita-no-joe.mp4', 'https://media.tenor.com/-FuVAsEDlZcAAAPo/aesthetic-coffee.mp4'] },
    angry: { emoji: '😤', label: 'anda de malas', urls: ['https://media.tenor.com/tx3x8ANgbBwAAAPo/the-dreaming-boy-is-a-realist-yumemiru-danshi.mp4'] },
    cry: { emoji: '😭', label: 'anda llorando', urls: ['https://media.tenor.com/j_jAo-neywoAAAPo/marin-crying-marin-kitagawa.mp4'] },
    sad: { emoji: '🥺', label: 'anda triste', urls: ['https://media.tenor.com/YS2hbVD4hGIAAAPo/anime-noragami.mp4'] },
    laugh: { emoji: '🤣', label: 'se está muriendo de risa', urls: ['https://media.tenor.com/nqTDeAS9sL8AAAPo/fairy-tail-natsu.mp4'] },
    buenosdias: { emoji: '🌞', label: 'te desea buenos días', urls: ['https://media.tenor.com/UuGHB-dCG_gAAAPo/konata-happy.mp4'] },
    noches: { emoji: '🌙', label: 'te desea buenas noches', urls: ['https://media.tenor.com/YS2hbVD4hGIAAAPo/anime-noragami.mp4'] },
    jaja: { emoji: '😂', label: 'no puede parar de reír', urls: ['https://media.tenor.com/BP9vMzwRSZwAAAPo/laughing-lol.mp4'] }
  }
  if (Object.hasOwn(animeReactions, cmd)) {
    const reaction = animeReactions[cmd]
    const context = msg.message.extendedTextMessage?.contextInfo
    const target = context?.mentionedJid?.[0] || context?.participant
    const subject = target || msg.key.participant || msg.key.remoteJid
    const caption = reaction.emoji + ' @' + subject.split('@')[0] + ' ' + reaction.label + (cmd === 'feliz' ? ' 😎' : '')
    return sock.sendMessage(jid, {
      video: { url: reaction.urls[Math.floor(Math.random() * reaction.urls.length)] },
      gifPlayback: true, caption, mentions: [subject]
    }, { quoted: msg })
  }
  const gameKey = jid + ':' + (msg.key.participant || jid)
  const normalizeAnswer = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 ]/g, '').trim().toLowerCase()

  if (cmd === 'acertijo') {
    const riddles = [
      { q: 'Si me nombras, desaparezco. ¿Qué soy?', a: ['silencio', 'el silencio'] },
      { q: 'Tengo ciudades pero no casas, montañas pero no árboles y ríos sin agua. ¿Qué soy?', a: ['mapa', 'un mapa', 'el mapa'] },
      { q: 'Cuanto más hay, menos ves. ¿Qué soy?', a: ['oscuridad', 'la oscuridad'] },
      { q: 'Tengo muchos dientes, pero no puedo morder. ¿Qué soy?', a: ['peine', 'un peine', 'el peine'] },
      { q: 'Te pertenece, pero los demás lo usan más que tú. ¿Qué es?', a: ['tu nombre', 'nombre'] },
      { q: 'Puedo viajar por todo el mundo sin salir de una esquina. ¿Qué soy?', a: ['sello', 'un sello', 'estampilla'] }
    ]
    const riddle = riddles[Math.floor(Math.random() * riddles.length)]
    juegosExtra.set(gameKey, { type: 'riddle', answers: riddle.a, attempts: 3, question: riddle.q })
    return reply('🧩 *ACERTIJO*\n' + riddle.q + '\n\nResponde con *.solucion tu respuesta*. Tienes 3 intentos.')
  }

  if (cmd === 'solucion') {
    const game = juegosExtra.get(gameKey)
    if (!game || game.type !== 'riddle') return reply('Primero inicia con .acertijo')
    if (game.answers.includes(normalizeAnswer(argumentText))) {
      juegosExtra.delete(gameKey)
      return reply('🎉 ¡Correcto! Hasta el acertijo se rindió contigo 😂')
    }
    game.attempts--
    if (game.attempts <= 0) {
      juegosExtra.delete(gameKey)
      return reply('❌ Se acabaron los intentos. La respuesta era: *' + game.answers[0] + '*')
    }
    return reply('❌ Nel. Te quedan ' + game.attempts + ' intentos. ¡Piensa, Sherlock! 🕵️')
  }

  if (cmd === 'cineemoji') {
    const movies = [
      { e: '🚢🧊🎻', a: 'titanic' }, { e: '🦁👑🌅', a: 'el rey leon' },
      { e: '🧙💍🌋', a: 'el señor de los anillos' }, { e: '🧸🤠🚀', a: 'toy story' },
      { e: '🕷️🕸️🏙️', a: 'spiderman' }, { e: '🦖🏝️🚙', a: 'jurassic park' },
      { e: '🧊👸❄️', a: 'frozen' }, { e: '👻🚫🏢', a: 'cazafantasmas' }
    ]
    const movie = movies[Math.floor(Math.random() * movies.length)]
    juegosExtra.set(gameKey, { type: 'movie', answer: movie.a, attempts: 3 })
    return reply('🎬 *ADIVINA LA PELÍCULA*\n\n' + movie.e + '\n\nResponde con *.cine tu respuesta*. Tienes 3 intentos.')
  }

  if (cmd === 'cine') {
    const game = juegosExtra.get(gameKey)
    if (!game || game.type !== 'movie') return reply('Primero inicia con .cineemoji')
    if (normalizeAnswer(argumentText) === normalizeAnswer(game.answer)) {
      juegosExtra.delete(gameKey)
      return reply('🍿 ¡Correcto! Ya puedes elegir la película.')
    }
    game.attempts--
    if (game.attempts <= 0) {
      juegosExtra.delete(gameKey)
      return reply('❌ Se acabaron los intentos. Era *' + game.answer + '*')
    }
    return reply('❌ Nope. Te quedan ' + game.attempts + ' intentos.')
  }

  if (cmd === 'verdadfalso') {
    const questions = [
      { q: 'Los pulpos tienen tres corazones.', a: 'verdadero', note: 'Dos bombean sangre a las branquias y uno al resto del cuerpo.' },
      { q: 'Los plátanos crecen en árboles.', a: 'falso', note: 'La planta del plátano es una hierba gigante.' },
      { q: 'El sonido viaja más rápido en el agua que en el aire.', a: 'verdadero', note: 'El agua transmite el sonido mucho más rápido que el aire.' },
      { q: 'La Gran Muralla China se ve claramente desde la Luna a simple vista.', a: 'falso', note: 'Es demasiado estrecha para distinguirse así.' },
      { q: 'Las mariposas saborean con sus patas.', a: 'verdadero', note: 'Tienen receptores químicos en sus patas.' },
      { q: 'Los camellos guardan agua en sus jorobas.', a: 'falso', note: 'Almacenan grasa, no depósitos de agua.' },
      { q: 'La Antártida es un desierto.', a: 'verdadero', note: 'Es un desierto polar por sus bajas precipitaciones.' }
    ]
    const q = questions[Math.floor(Math.random() * questions.length)]
    juegosExtra.set(gameKey, { type: 'tf', answer: q.a, note: q.note })
    return reply('🧠 *¿VERDADERO O FALSO?*\n' + q.q + '\n\nResponde con *.vf verdadero* o *.vf falso*.')
  }

  if (cmd === 'vf') {
    const game = juegosExtra.get(gameKey)
    if (!game || game.type !== 'tf') return reply('Primero inicia con .verdadfalso')
    const answer = normalizeAnswer(argumentText)
    if (!['verdadero', 'falso'].includes(answer)) return reply('Responde únicamente: .vf verdadero  o  .vf falso')
    juegosExtra.delete(gameKey)
    return reply((answer === game.answer ? '✅ ¡Correcto!' : '❌ Incorrecto.') + '\n' + game.note)
  }

  if (cmd === 'reto' || cmd === 'dare') {
    const challenges = [
      'Describe tu película favorita usando solo 5 emojis. 🎬',
      'Inventa un nombre para una banda formada por tu grupo. 🎸',
      'Di tres cosas buenas de tu día, aunque sean pequeñas. 🌞',
      'Escribe una mini historia de dos líneas que termine con “y era un tamal”. 😂',
      'Resume tu serie favorita como si fuera un anuncio de mercado. 📺',
      'Manda un cumplido sincero a alguien del grupo. 💛',
      'Inventa un apodo divertido para el bot (sin pasarse de cruel). 🌵',
      'Di tres palabras que rimen con “Oaxaca”. 🎤',
      'Cuenta un chiste tan malo que dé la vuelta y sea bueno. 🤣',
      'Explica qué harías si fueras presidente del grupo por un día. 👑',
      'Describe tu comida favorita sin decir su nombre. 🌮',
      'Inventa un nuevo comando para OAXACO BOT y explica qué haría. 🤖'
    ]
    return reply('🎯 *RETO OAXACO*\\n\\n' + challenges[Math.floor(Math.random() * challenges.length)] + '\\n\\n_Sin presión: es solo por diversión._')
  }

  if (cmd === 'ppt' || cmd === 'piedrapapeltijera') {
    const user = argumentText.toLowerCase().trim()
    const choices = ['piedra', 'papel', 'tijera']
    if (!choices.includes(user)) return reply('✊ Usa: .ppt piedra, .ppt papel o .ppt tijera')
    const bot = choices[Math.floor(Math.random() * choices.length)]
    const result = user === bot ? 'Empate.' : (user === 'piedra' && bot === 'tijera') || (user === 'papel' && bot === 'piedra') || (user === 'tijera' && bot === 'papel') ? '¡Ganaste!' : 'Esta vez gané yo.'
    return reply(`🎮 Tú: *${user}*\n🤖 Yo: *${bot}*\n\n${result}`)
  }

  if (cmd === 'trivia') {
    const q = preguntas[Math.floor(Math.random() * preguntas.length)]
    partidas.set(jid, { answer: q.a, question: q.q })
    return reply(`🧠 *TRIVIA OAXACO*\n${q.q}\n\nResponde con *.responder tu respuesta*.\nPista: ${q.hint}`)
  }

  if (cmd === 'responder') {
    const game = partidas.get(jid)
    if (!game) return reply('Primero inicia una pregunta con .trivia')
    if (!argumentText) return reply('Escribe tu respuesta. Ejemplo: .responder Marte')
    const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    if (normalize(argumentText) === normalize(game.answer)) {
      partidas.delete(jid)
      return reply('🎉 ¡Correcto! Buena respuesta.')
    }
    return reply('❌ No es esa. ¡Inténtalo otra vez!')
  }

  if (cmd === 'adivina') {
    const key = jid + ':' + (msg.key.participant || jid)
    if (!argumentText) {
      const secret = 1 + Math.floor(Math.random() * 20)
      partidas.set(key, { number: secret })
      return reply('🔢 Ya pensé un número del 1 al 20. Adivínalo con .adivina número')
    }
    const guess = Number(argumentText)
    if (!Number.isInteger(guess) || guess < 1 || guess > 20) return reply('Elige un número entero del 1 al 20.')
    const game = partidas.get(key)
    if (!game || typeof game.number !== 'number') return reply('Primero inicia con .adivina')
    if (guess === game.number) {
      partidas.delete(key)
      return reply('🎉 ¡Le atinaste! Inicia otra ronda con .adivina')
    }
    return reply(guess < game.number ? '⬆️ Es más alto.' : '⬇️ Es más bajo.')
  }

  if (['abrazo', 'hug', 'kiss', 'beso', 'love', 'amor', 'highfive', 'choca'].includes(cmd)) {
    const context = msg.message.extendedTextMessage?.contextInfo
    const target = context?.mentionedJid?.[0] || context?.participant
    const sender = msg.key.participant || msg.key.remoteJid
    const actions = {
      abrazo: { emoji: '🫂', verb: 'le da un abrazo a', clips: ['https://media.tenor.com/7f9CqFtd4SsAAAPo/hug.mp4', 'https://media.tenor.com/RXbJCXFnwIwAAAPo/hugs-anime.mp4', 'https://media.tenor.com/SYsRdiK-T7gAAAPo/hug-anime.mp4'] },
      hug: { emoji: '🫂', verb: 'le da un abrazo a', clips: ['https://media.tenor.com/7f9CqFtd4SsAAAPo/hug.mp4', 'https://media.tenor.com/RXbJCXFnwIwAAAPo/hugs-anime.mp4'] },
      kiss: { emoji: '😘', verb: 'le manda un beso a', clips: ['https://media.tenor.com/J7eGDvGeP9IAAAPo/enage-kiss-anime-hug.mp4'] },
      beso: { emoji: '😘', verb: 'le manda un beso a', clips: ['https://media.tenor.com/J7eGDvGeP9IAAAPo/enage-kiss-anime-hug.mp4'] },
      love: { emoji: '💗', verb: 'le demuestra cariño a', clips: ['https://media.tenor.com/RXbJCXFnwIwAAAPo/hugs-anime.mp4', 'https://media.tenor.com/SYsRdiK-T7gAAAPo/hug-anime.mp4'] },
      amor: { emoji: '💗', verb: 'le demuestra cariño a', clips: ['https://media.tenor.com/RXbJCXFnwIwAAAPo/hugs-anime.mp4'] },
      highfive: { emoji: '🙌', verb: 'choca los cinco con', clips: [] },
      choca: { emoji: '🙌', verb: 'choca los cinco con', clips: ['https://media.tenor.com/9vR2kK7p4gAAAAPo/anime-high-five.mp4'] }
    }
    const action = actions[cmd]
    const recipient = target || sender
    const mentions = target ? [sender, target] : [sender]
    const caption = target
      ? action.emoji + ' @' + sender.split('@')[0] + ' ' + action.verb + ' @' + target.split('@')[0]
      : action.emoji + ' @' + recipient.split('@')[0] + ' recibe cariño del bot. No te emociones, es gratis 😂'
    if (!action.clips.length) return sock.sendMessage(jid, { text: caption + ' 🙌', mentions }, { quoted: msg })
    return sock.sendMessage(jid, { video: { url: action.clips[Math.floor(Math.random() * action.clips.length)] }, gifPlayback: true, caption, mentions }, { quoted: msg })
  }
  if (cmd === 'ship' || cmd === 'parejas' || cmd === 'pareja' || cmd === 'formarpareja') {
    if (!isGroup) return reply('💞 Este comando funciona en grupos.')
    try {
      const metadata = await sock.groupMetadata(jid)
      const mentioned = (msg.message.extendedTextMessage?.contextInfo?.mentionedJid || []).map(normalizeJid)
      const pool = (metadata.participants || [])
        .map(p => normalizeJid(p.id))
        .filter(id => id && id !== normalizeJid(sock.user?.id || ''))
      const shuffle = values => {
        const copy = [...values]
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[copy[i], copy[j]] = [copy[j], copy[i]]
        }
        return copy
      }
      if (cmd === 'ship' || cmd === 'pareja') {
        let pair = mentioned.slice(0, 2)
        if (pair.length === 1) pair.unshift(normalizeJid(msg.key.participant || ''))
        if (pair.length < 2) pair = shuffle(pool).slice(0, 2)
        if (pair.length < 2) return reply('No hay suficientes participantes para el ship.')
        if (pair[0] === pair[1]) return reply('😂 No puedes hacer ship contigo mismo. Busca cómplice.')
        const percent = 50 + Math.floor(Math.random() * 51)
        const bars = '💗'.repeat(Math.round(percent / 10)) + '🤍'.repeat(10 - Math.round(percent / 10))
        const messages = [
          'El comité de chismes ya hizo sus cálculos. 😂',
          'No es oficial, pero el algoritmo anda de metiche. 👀',
          'La química la decide el azar, no nos demanden. 🌵',
          'Cupido pidió vacaciones, así que me tocó trabajar. 🏹'
        ]
        const caption = '💞 *SHIP DEL GRUPO*\\n\\n@' + pair[0].split('@')[0] + '  ×  @' + pair[1].split('@')[0] +
          '\\n\\n' + bars + '\\n*Compatibilidad ficticia: ' + percent + '%*\\n\\n' +
          messages[Math.floor(Math.random() * messages.length)] + '\\n_Solo por diversión; el porcentaje es aleatorio._'
        return sock.sendMessage(jid, { text: caption, mentions: pair }, { quoted: msg })
      }
      const selected = shuffle(pool).slice(0, Math.min(6, pool.length - (pool.length % 2)))
      if (selected.length < 2) return reply('No hay suficientes participantes para formar parejas.')
      const lines = []
      for (let i = 0; i < selected.length; i += 2) {
        const percent = 20 + Math.floor(Math.random() * 81)
        lines.push('💞 @' + selected[i].split('@')[0] + ' × @' + selected[i + 1].split('@')[0] + ' — *' + percent + '%*')
      }
      const caption = '💘 *FORMANDO PAREJAS*\\n\\n' + lines.join('\\n') +
        '\\n\\n😂 El comité de chismes no se hace responsable de los resultados.\\n_Por diversión; porcentajes aleatorios._'
      return sock.sendMessage(jid, { text: caption, mentions: selected }, { quoted: msg })
    } catch (error) {
      console.error('Error en parejas:', error?.message || error)
      return reply('No pude armar las parejas ahora. Inténtalo otra vez.')
    }
  }

  if (cmd === 'infogrupo') {
    if (!isGroup) return reply('Este comando solo funciona en grupos.')
    const metadata = await sock.groupMetadata(jid)
    const admins = (metadata.participants || []).filter(p => p.admin).length
    return reply(`👥 *INFORMACIÓN DEL GRUPO*\n\n📌 Nombre: ${metadata.subject || 'Sin nombre'}\n🆔 Integrantes: ${metadata.participants?.length || 0}\n🛡️ Administradores: ${admins}`)
  }

  if (cmd === 'admins') {
    if (!isGroup) return reply('Este comando solo funciona en grupos.')
    const metadata = await sock.groupMetadata(jid)
    const admins = (metadata.participants || []).filter(p => p.admin)
    if (!admins.length) return reply('No encontré administradores.')
    const lines = admins.map((p, i) => `${i + 1}. @${p.id.split('@')[0]}`)
    return reply('🛡️ *ADMINISTRADORES*\n\n' + lines.join('\n'), { mentions: admins.map(p => p.id) })
  }

  if (cmd === 'id') {
    return reply('🆔 ID del chat: ' + jid + (msg.key.participant ? '\n👤 Tu ID: ' + msg.key.participant : ''))
  }

  if (cmd === 'getpp') {
    const context = msg.message.extendedTextMessage?.contextInfo
    const target = context?.mentionedJid?.[0] || context?.participant || msg.key.participant || jid
    try {
      const pictureUrl = await sock.profilePictureUrl(target, 'image')
      return sock.sendMessage(jid, {
        image: { url: pictureUrl },
        caption: '🖼️ Foto de perfil de @' + target.split('@')[0],
        mentions: [target]
      }, { quoted: msg })
    } catch {
      return reply('No pude obtener la foto de perfil. Puede que la persona no tenga una foto visible para el bot.')
    }
  }

  if (cmd === 'userinfo') {
    const context = msg.message.extendedTextMessage?.contextInfo
    const target = context?.mentionedJid?.[0] || context?.participant || msg.key.participant || jid
    let adminText = 'No aplica en chat privado.'
    if (isGroup) {
      const metadata = await sock.groupMetadata(jid)
      const participant = metadata.participants?.find(p => p.id === target)
      adminText = participant?.admin ? 'Sí' : 'No'
    }
    return reply('👤 *USUARIO*\n🆔 ' + target + '\n🛡️ Administrador: ' + adminText, { mentions: [target] })
  }

  if (['promote', 'demote', 'cerrar', 'abrir', 'del', 'kick', 'mute', 'unmute', 'warn', 'warnings', 'delwarn', 'resetwarn', 'setname', 'setdesc', 'antilink'].includes(cmd)) {
    if (!isGroup) return reply('Este comando solo funciona en grupos.')
    try {
      const metadata = await sock.groupMetadata(jid)
      const normalizeJid = value => String(value || '').replace(/:\d+@/, '@')
      const sender = normalizeJid(msg.key.participant || '')
      const botJid = normalizeJid(sock.user?.id || '')
      const actor = metadata.participants?.find(p => normalizeJid(p.id) === sender)
      const bot = metadata.participants?.find(p => normalizeJid(p.id) === botJid)
      if (!actor?.admin) return reply('⛔ Solo los administradores del grupo pueden usar este comando.')
      if (!bot?.admin) return reply('⚠️ Primero necesito ser administrador del grupo.')
      if (cmd === 'cerrar' || cmd === 'abrir') {
        await sock.groupSettingUpdate(jid, cmd === 'cerrar' ? 'announcement' : 'not_announcement')
        return reply(cmd === 'cerrar' ? '🔒 Grupo cerrado: solo administradores pueden enviar mensajes.' : '🔓 Grupo abierto: todos pueden enviar mensajes.')
      }
      if (cmd === 'antilink') {
        await loadAntiLink()
        const mode = argumentText.trim().toLowerCase()
        if (mode !== 'on' && mode !== 'off') return reply('Uso: .antilink on  o  .antilink off')
        if (mode === 'on') antiLinkGroups.add(jid)
        else antiLinkGroups.delete(jid)
        await saveAntiLink()
        return reply(mode === 'on' ? '🔗 Anti-enlaces activado: se eliminarán invitaciones de WhatsApp de miembros que no sean administradores.' : '✅ Anti-enlaces desactivado.')
      }
      if (cmd === 'setname') {
        const name = argumentText.trim()
        if (!name) return reply('Uso: .setname Nuevo nombre del grupo')
        if (name.length > 100) return reply('El nombre no puede superar 100 caracteres.')
        await sock.groupUpdateSubject(jid, name)
        return reply('✅ Nombre del grupo actualizado.')
      }
      if (cmd === 'setdesc') {
        const description = argumentText.trim()
        if (!description) return reply('Uso: .setdesc Nueva descripción del grupo')
        if (description.length > 2048) return reply('La descripción es demasiado larga.')
        await sock.groupUpdateDescription(jid, description)
        return reply('✅ Descripción del grupo actualizada.')
      }
      if (cmd === 'del') {
        const context = msg.message.extendedTextMessage?.contextInfo
        if (!context?.stanzaId) return reply('Responde al mensaje que quieres borrar con .del')
        const quotedSender = normalizeJid(context.participant || '')
        const botIsQuotedSender = quotedSender && quotedSender === botJid
        await sock.sendMessage(jid, {
          delete: {
            remoteJid: jid,
            fromMe: Boolean(botIsQuotedSender),
            id: context.stanzaId,
            ...(context.participant ? { participant: context.participant } : {})
          }
        })
        return reply('🗑️ Mensaje eliminado.')
      }
      const context = msg.message.extendedTextMessage?.contextInfo
      const target = context?.mentionedJid?.[0] || context?.participant
      if (!target) return reply('Menciona a la persona o responde a uno de sus mensajes.')
      const normalizedTarget = normalizeJid(target)
      const member = metadata.participants?.find(p => normalizeJid(p.id) === normalizedTarget)
      if (!member) return reply('No encontré a esa persona en el grupo.')
      if (normalizedTarget === botJid) return reply('No puedo cambiar mi propio rol.')
      if (['warn', 'warnings', 'delwarn', 'resetwarn'].includes(cmd)) {
        if (member.admin) return reply('No aplicaré advertencias a otro administrador.')
        await loadWarnings()
        const warnKey = jid + ':' + normalizedTarget
        const current = Array.isArray(warnData[warnKey]) ? warnData[warnKey] : []
        if (cmd === 'warn') {
          const reason = argumentText.replace(/^@\d+\s*/, '').trim() || 'Sin motivo especificado'
          current.push({ reason: reason.slice(0, 250), by: sender, at: new Date().toISOString() })
          warnData[warnKey] = current
          try { await saveWarnings() } catch (error) {
            current.pop()
            if (!current.length) delete warnData[warnKey]
            throw error
          }
          const count = current.length
          return sock.sendMessage(jid, {
            text: '⚠️ *ADVERTENCIA*\n👤 @' + normalizedTarget.split('@')[0] + '\n📌 Motivo: ' + reason.slice(0, 250) + '\n🔢 Advertencias: ' + count + '/3' + (count >= 3 ? '\n🚨 Ha llegado a 3 advertencias. Los administradores deben revisar el caso.' : ''),
            mentions: [member.id]
          }, { quoted: msg })
        }
        if (cmd === 'warnings') {
          const detail = current.length ? current.map((item, i) => (i + 1) + '. ' + item.reason).join('\n') : 'Sin advertencias.'
          return sock.sendMessage(jid, { text: '📋 *ADVERTENCIAS*\n👤 @' + normalizedTarget.split('@')[0] + '\n🔢 Total: ' + current.length + '/3\n' + detail, mentions: [member.id] }, { quoted: msg })
        }
        if (!current.length) return reply('Esa persona no tiene advertencias.')
        if (cmd === 'delwarn') {
          current.pop()
          if (current.length) warnData[warnKey] = current
          else delete warnData[warnKey]
          await saveWarnings()
          return reply('✅ Se eliminó la última advertencia.')
        }
        delete warnData[warnKey]
        await saveWarnings()
        return reply('✅ Se reiniciaron todas las advertencias de esa persona.')
      }
      if (cmd === 'kick') {
        if (member.admin) return reply('No expulsaré a otro administrador.')
        await sock.groupParticipantsUpdate(jid, [member.id], 'remove')
        return reply('👢 Se retiró a la persona del grupo.')
      }
      await loadMutedMembers()
      const muteKey = jid + ':' + normalizedTarget
      if (cmd === 'mute') {
        if (member.admin) return reply('No puedo silenciar a un administrador.')
        if (mutedMembers.has(muteKey)) return reply('Esa persona ya está silenciada.')
        mutedMembers.add(muteKey)
        try { await saveMutedMembers() } catch (error) {
          mutedMembers.delete(muteKey)
          throw error
        }
        return reply('🔇 Persona silenciada. El bot borrará sus mensajes mientras siga en la lista.')
      }
      if (cmd === 'unmute') {
        if (!mutedMembers.has(muteKey)) return reply('Esa persona no está silenciada.')
        mutedMembers.delete(muteKey)
        await saveMutedMembers()
        return reply('🔊 Silencio retirado. Sus mensajes volverán a permitirse.')
      }
      const action = cmd === 'promote' ? 'promote' : 'demote'
      if (action === 'promote' && member.admin) return reply('Esa persona ya es administradora.')
      if (action === 'demote' && !member.admin) return reply('Esa persona no es administradora.')
      await sock.groupParticipantsUpdate(jid, [member.id], action)
      return reply(action === 'promote' ? '🛡️ Se otorgó el rol de administrador.' : '✅ Se quitó el rol de administrador.')
    } catch (error) {
      console.error('Error en administración de grupo:', error?.message || error)
      return reply('No pude completar la acción. Verifica los permisos del grupo e inténtalo otra vez.')
    }
  }

  if (cmd === 'encuesta') {
    if (!argumentText.includes('|')) return reply('Formato: .encuesta ¿Qué hacemos? | jugar | platicar')
    const parts = argumentText.split('|').map(x => x.trim()).filter(Boolean)
    const question = parts.shift()
    if (!question || parts.length < 2) return reply('La encuesta necesita una pregunta y al menos dos opciones.')
    if (parts.length > 12) return reply('Puedes poner como máximo 12 opciones.')
    return sock.sendMessage(jid, { poll: { name: question.slice(0, 250), values: parts.map(x => x.slice(0, 100)), selectableCount: 1 } }, { quoted: msg })
  }
  if (cmd === 'linkgrupo') {
    if (!isGroup) return reply('Este comando solo funciona en grupos.')
    try {
      const code = await sock.groupInviteCode(jid)
      return reply('🔗 Enlace de invitación:\nhttps://chat.whatsapp.com/' + code)
    } catch {
      return reply('No pude obtener el enlace. Puede que el bot no tenga permiso de administrador.')
    }
  }
}