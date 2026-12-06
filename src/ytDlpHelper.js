import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const execFileAsync = promisify(execFile)
const MAX_AUDIO_BYTES = 12 * 1024 * 1024
const MAX_VIDEO_BYTES = 48 * 1024 * 1024
const MAX_DURATION_SECONDS = 15 * 60

function isCreativeCommons(metadata) {
  const license = String(metadata?.license || '')
  const licenseUrl = String(metadata?.license_url || metadata?.licenseUrl || '')
  return /creative commons|cc[- ]by|cc0/i.test(license) ||
    /creativecommons\.org\/(licenses|publicdomain)\//i.test(licenseUrl)
}

async function inspectMedia(input, timeoutMs) {
  const cleanInput = String(input || '').trim()
  if (!cleanInput) throw new Error('Escribe una búsqueda o enlace.')
  const target = /^https?:\/\//i.test(cleanInput) ? cleanInput : 'ytsearch1:' + cleanInput
  const { stdout } = await execFileAsync('yt-dlp', [
    target, '--dump-single-json', '--skip-download', '--no-warnings',
    '--no-playlist', '--no-call-home'
  ], { timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024 })
  let metadata
  try { metadata = JSON.parse(stdout) } catch { throw new Error('yt-dlp no devolvió información válida.') }
  if (Array.isArray(metadata.entries)) metadata = metadata.entries.find(Boolean) || metadata
  if (!isCreativeCommons(metadata)) {
    throw new Error('El contenido no declara una licencia Creative Commons verificable. Solo puedo descargar contenido autorizado o con licencia abierta.')
  }
  if (metadata.duration && Number(metadata.duration) > MAX_DURATION_SECONDS) {
    throw new Error('El límite de duración es de 15 minutos.')
  }
  if (metadata.is_live) throw new Error('No se admiten transmisiones en vivo.')
  return { target, metadata }
}

async function download(input, kind, timeoutMs) {
  const { target, metadata } = await inspectMedia(input, Math.min(timeoutMs, 60000))
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'oaxaco-ytdlp-'))
  try {
    const output = path.join(tempDir, '%(id)s.%(ext)s')
    const args = [
      target, '--no-warnings', '--no-playlist', '--no-call-home',
      '--max-filesize', kind === 'audio' ? '12M' : '48M',
      '--match-filter', 'duration <= 900',
      '-o', output
    ]
    if (kind === 'audio') {
      args.push('-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', '5')
    } else {
      args.push('-f', 'best[height<=720][ext=mp4]/best[height<=720]/best', '--merge-output-format', 'mp4')
    }
    await execFileAsync('yt-dlp', args, { timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024 })
    const files = (await readdir(tempDir)).filter(name =>
      kind === 'audio' ? /\.(mp3|m4a|ogg|opus)$/i.test(name) : /\.(mp4|webm)$/i.test(name)
    )
    if (!files.length) throw new Error('No se generó un archivo compatible.')
    const filePath = path.join(tempDir, files[0])
    const info = await stat(filePath)
    const limit = kind === 'audio' ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES
    if (!info.size || info.size > limit) throw new Error('El archivo supera el límite permitido.')
    const buffer = await readFile(filePath)
    const title = String(metadata.title || 'Contenido').slice(0, 120)
    if (kind === 'audio') {
      return {
        title,
        artist: String(metadata.uploader || metadata.channel || 'Desconocido').slice(0, 100),
        fileName: (title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 90) || 'audio') + '.mp3',
        mimetype: 'audio/mpeg',
        audioBuffer: buffer,
        license: String(metadata.license || 'Creative Commons'),
        source: String(metadata.webpage_url || target)
      }
    }
    return {
      title,
      mimetype: files[0].endsWith('.webm') ? 'video/webm' : 'video/mp4',
      videoBuffer: buffer,
      license: String(metadata.license || 'Creative Commons'),
      source: String(metadata.webpage_url || target)
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
}

export async function downloadMp3WithYtDlp(input, timeoutMs = 180000) {
  return download(input, 'audio', timeoutMs)
}

export async function downloadVideoWithYtDlp(input, timeoutMs = 180000) {
  return download(input, 'video', timeoutMs)
}
