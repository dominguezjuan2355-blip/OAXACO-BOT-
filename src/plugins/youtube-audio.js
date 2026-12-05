import youtubedl from 'youtube-dl-exec'
import ffmpegPath from 'ffmpeg-static'
import { mkdtemp, stat, readFile, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const MAX_AUDIO_BYTES = 16 * 1024 * 1024
const MAX_SECONDS = 15 * 60

function isAllowedLicense(metadata) {
  const license = String(metadata?.license || '').toLowerCase()
  return license.includes('creative commons') || license.includes('public domain')
}

function youtubeUrl(input) {
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return 'https://www.youtube.com/watch?v=' + input
  const normalized = /^https?:\/\//i.test(input) ? input : 'https://' + input
  const parsed = new URL(normalized)
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(parsed.hostname)) {
    throw new Error('Por ahora solo acepto enlaces de YouTube.')
  }
  return parsed.toString()
}

export async function downloadLicensedYouTubeAudio(input) {
  const url = youtubeUrl(input)
  const metadataResult = await youtubedl(url, {
    dumpSingleJson: true,
    skipDownload: true,
    noWarnings: true,
    noCallHome: true,
    noPlaylist: true,
    socketTimeout: 20
  })
  let metadata
  try {
    metadata = typeof metadataResult === 'string' ? JSON.parse(metadataResult) : metadataResult
  } catch {
    throw new Error('YouTube devolvió metadatos que no pude interpretar.')
  }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('YouTube no devolvió información válida del video.')
  }
  if (!isAllowedLicense(metadata)) {
    throw new Error('No pude verificar que el video tenga licencia Creative Commons o sea de dominio público. No lo descargaré.')
  }
  const seconds = Number(metadata.duration || 0)
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('YouTube no informó una duración válida; no descargaré un archivo sin límite verificable.')
  if (seconds > MAX_SECONDS) throw new Error('El audio supera el límite de 15 minutos.')
  const dir = await mkdtemp(path.join(tmpdir(), 'oaxaco-audio-'))
  const sourceTemplate = path.join(dir, 'source.%(ext)s')
  const mp3Path = path.join(dir, 'audio-completo.mp3')
  try {
    await youtubedl(url, {
      format: 'bestaudio',
      output: sourceTemplate,
      noPlaylist: true,
      noWarnings: true,
      noCallHome: true,
      socketTimeout: 35,
      retries: 2
    })
    const files = await readdir(dir)
    const sourceName = files.find(name => name.startsWith('source.'))
    if (!sourceName) throw new Error('YouTube no entregó la pista de audio.')
    const sourcePath = path.join(dir, sourceName)
    await execFileAsync(ffmpegPath, [
      '-y', '-i', sourcePath,
      '-vn', '-codec:a', 'libmp3lame', '-b:a', '128k',
      '-map_metadata', '-1', mp3Path
    ], { timeout: 120000, maxBuffer: 2 * 1024 * 1024 })
    const info = await stat(mp3Path)
    if (!info.size || info.size > MAX_AUDIO_BYTES) throw new Error('El audio completo supera el límite de 16 MB de WhatsApp; no se dividirá en partes.')
    return {
      buffer: await readFile(mp3Path),
      title: String(metadata.title || 'Audio').slice(0, 120),
      seconds: Math.ceil(seconds)
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
