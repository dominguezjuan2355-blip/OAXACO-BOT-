import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const execFileAsync = promisify(execFile)
const MAX_AUDIO_BYTES = 12 * 1024 * 1024
const MAX_VIDEO_BYTES = 48 * 1024 * 1024

function assertAllowedMediaUrl(value, kind) {
  let url
  try { url = new URL(String(value || '').trim()) }
  catch { throw new Error('Pega un enlace HTTPS válido de un archivo autorizado.') }

  if (url.protocol !== 'https:') throw new Error('Solo se permiten enlaces HTTPS.')
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const allowed = kind === 'audio'
    ? ['archive.org']
    : ['commons.wikimedia.org', 'archive.org']

  if (!allowed.some(domain => host === domain || host.endsWith('.' + domain))) {
    throw new Error('Por seguridad, yt-dlp solo acepta enlaces de Internet Archive o Wikimedia Commons en esta integración.')
  }
  return url.toString()
}

async function runYtDlp(url, args, timeoutMs, maxBytes, prefix) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), prefix + '-'))
  const outputTemplate = path.join(tempDir, 'media.%(ext)s')
  try {
    const { stdout } = await execFileAsync('yt-dlp', [
      ...args,
      '--no-playlist',
      '--no-warnings',
      '--print', '%(title)s|||%(uploader)s',
      '--print', 'after_move:filepath',
      '-o', outputTemplate,
      url
    ], { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 })

    const lines = String(stdout || '').trim().split('\n').map(line => line.trim()).filter(Boolean)
    const filePath = lines[lines.length - 1]
    const metadataLine = lines.length > 1 ? lines[lines.length - 2] : ''
    const [rawTitle, rawArtist] = metadataLine.split('|||')
    if (!filePath || !path.resolve(filePath).startsWith(path.resolve(tempDir) + path.sep)) {
      throw new Error('yt-dlp no devolvió una ruta de archivo válida.')
    }

    const stat = await fs.stat(filePath)
    if (!stat.isFile() || stat.size < 1 || stat.size > maxBytes) {
      throw new Error('El archivo está vacío o supera el límite permitido.')
    }

    return {
      buffer: await fs.readFile(filePath),
      title: (rawTitle || 'Archivo multimedia').slice(0, 140),
      artist: (rawArtist || '').slice(0, 100),
      fileName: path.basename(filePath)
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Descarga un archivo de audio desde un enlace HTTPS de Internet Archive.
 * No realiza búsquedas ni extrae audio de plataformas comerciales.
 */
export async function downloadMp3WithYtDlp(input, timeoutMs = 60000) {
  const url = assertAllowedMediaUrl(input, 'audio')
  const result = await runYtDlp(url, [
    '-x', '--audio-format', 'mp3', '--audio-quality', '0'
  ], timeoutMs, MAX_AUDIO_BYTES, 'oaxaco-audio')
  return {
    title: result.title,
    artist: result.artist,
    fileName: (result.title + '.mp3').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120),
    mimetype: 'audio/mpeg',
    audioBuffer: result.buffer
  }
}

/**
 * Descarga un video desde un enlace HTTPS de Internet Archive o Wikimedia Commons.
 */
export async function downloadVideoWithYtDlp(input, timeoutMs = 90000) {
  const url = assertAllowedMediaUrl(input, 'video')
  const result = await runYtDlp(url, [
    '-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b',
    '--merge-output-format', 'mp4'
  ], timeoutMs, MAX_VIDEO_BYTES, 'oaxaco-video')
  return {
    title: result.title,
    mimetype: 'video/mp4',
    videoBuffer: result.buffer
  }
}
