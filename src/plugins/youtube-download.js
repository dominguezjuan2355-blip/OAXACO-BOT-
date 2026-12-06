import { isKpopRelatedQuery, KPOP_BLOCK_MESSAGE } from './kpop-block.js'
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const MAX_AUDIO_BYTES = 12 * 1024 * 1024
const MAX_VIDEO_BYTES = 48 * 1024 * 1024
const MAX_DURATION_SECONDS = 15 * 60

function validateYouTubeUrl(value) {
  let url
  try { url = new URL(value) } catch { throw new Error('Pega un enlace válido de YouTube.') }
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (!['youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) {
    throw new Error('Solo acepto enlaces de YouTube para este comando.')
  }
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) {
    throw new Error('El enlace no es válido.')
  }
  return url.toString()
}

function isCreativeCommons(info) {
  return /creative commons|cc-by|cc0/i.test(String(info?.license || ''))
}

export async function handleYoutubeDownload(sock, msg) {
  const jid = msg.key.remoteJid
  const body = msg.message?.conversation || msg.message?.extendedTextMessage?.text || ''
  const match = body.match(/^\.(ytmp3|ytmp4)\s+([\s\S]+)$/i)
  if (!match) return false

  const command = match[1].toLowerCase()
  const kind = command === 'ytmp3' ? 'audio' : 'video'
  if (isKpopRelatedQuery(match[2])) {
    await sock.sendMessage(jid, { text: KPOP_BLOCK_MESSAGE }, { quoted: msg })
    return true
  }
  let tempDir
  const reply = text => sock.sendMessage(jid, { text }, { quoted: msg })

  try {
    const url = validateYouTubeUrl(match[2].trim())
    await reply('⏳ Revisando el enlace y su licencia…')

    const { default: ytdl } = await import('youtube-dl-exec')
    const metadata = await ytdl(url, {
      dumpSingleJson: true,
      noWarnings: true,
      noPlaylist: true,
      skipDownload: true,
      noCallHome: true
    }, { timeout: 45000 })

    if (!isCreativeCommons(metadata)) {
      await reply('🔒 Ese video no indica una licencia Creative Commons verificable. Para respetar los derechos de autor, no lo descargaré. Si es tuyo, cambia la licencia en YouTube a Creative Commons y vuelve a intentarlo.')
      return true
    }
    if (metadata?.duration && Number(metadata.duration) > MAX_DURATION_SECONDS) {
      await reply('⏱️ El límite de duración para este comando es de 15 minutos.')
      return true
    }

    tempDir = await mkdtemp(path.join(os.tmpdir(), 'oaxaco-media-'))
    const { default: ffmpegPath } = await import('ffmpeg-static')
    const options = {
      output: path.join(tempDir, '%(id)s.%(ext)s'),
      noWarnings: true,
      noPlaylist: true,
      noCallHome: true,
      ffmpegLocation: ffmpegPath,
      matchFilter: 'duration <= 900',
      maxFilesize: kind === 'audio' ? '12M' : '48M',
      socketTimeout: 30
    }

    if (kind === 'audio') {
      Object.assign(options, { format: 'bestaudio/best', extractAudio: true, audioFormat: 'mp3', audioQuality: 5 })
    } else {
      Object.assign(options, {
        format: 'best[height<=720][ext=mp4]/best[height<=720]/best',
        mergeOutputFormat: 'mp4'
      })
    }

    await ytdl(url, options, { timeout: 180000 })
    const files = (await readdir(tempDir)).filter(name => /\.(mp3|m4a|mp4|webm)$/i.test(name))
    if (!files.length) throw new Error('No se generó un archivo compatible.')
    const filePath = path.join(tempDir, files[0])
    const fileInfo = await stat(filePath)
    const limit = kind === 'audio' ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES
    if (!fileInfo.size || fileInfo.size > limit) throw new Error('El archivo supera el límite permitido.')

    const buffer = await readFile(filePath)
    const title = String(metadata.title || 'YouTube').slice(0, 100)
    if (kind === 'audio') {
      await sock.sendMessage(jid, {
        audio: buffer,
        mimetype: files[0].endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg',
        fileName: files[0],
        ptt: false
      }, { quoted: msg })
    } else {
      await sock.sendMessage(jid, {
        video: buffer,
        mimetype: files[0].endsWith('.webm') ? 'video/webm' : 'video/mp4',
        fileName: files[0],
        caption: '🎬 ' + title
      }, { quoted: msg })
    }
    await reply('✅ Descarga enviada. Licencia declarada: ' + String(metadata.license || 'Creative Commons'))
  } catch (error) {
    console.error('Error en descarga YouTube con licencia abierta:', error?.message || error)
    await reply('😿 No pude procesar ese enlace. Comprueba que sea público, compatible y tenga licencia Creative Commons.')
  } finally {
    if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
  return true
}
