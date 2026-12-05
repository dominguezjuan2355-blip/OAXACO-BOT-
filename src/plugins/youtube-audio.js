import youtubedl from 'youtube-dl-exec'
import { mkdtemp, stat, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const MAX_AUDIO_BYTES = 16 * 1024 * 1024
const MAX_SECONDS = 8 * 60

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
  const metadataText = await youtubedl(url, {
    dumpSingleJson: true,
    skipDownload: true,
    noWarnings: true,
    noCallHome: true,
    noPlaylist: true,
    socketTimeout: 20
  })
  const metadata = JSON.parse(metadataText)
  if (!isAllowedLicense(metadata)) {
    throw new Error('No pude verificar que el video tenga licencia Creative Commons o sea de dominio público. No lo descargaré.')
  }
  const seconds = Number(metadata.duration || 0)
  if (seconds > MAX_SECONDS) throw new Error('El audio supera el límite de 8 minutos.')
  const dir = await mkdtemp(path.join(tmpdir(), 'oaxaco-audio-'))
  const output = path.join(dir, 'audio.%(ext)s')
  try {
    await youtubedl(url, {
      format: 'bestaudio[ext=m4a]',
      output,
      maxFilesize: '16M',
      noPlaylist: true,
      noWarnings: true,
      noCallHome: true,
      socketTimeout: 25,
      retries: 2
    })
    const { readdir } = await import('node:fs/promises')
    const files = await readdir(dir)
    const audioFile = files.find(name => name.startsWith('audio.'))
    if (!audioFile) throw new Error('YouTube no entregó un archivo de audio.')
    const filePath = path.join(dir, audioFile)
    const info = await stat(filePath)
    if (!info.size || info.size > MAX_AUDIO_BYTES) throw new Error('El audio está vacío o supera 16 MB.')
    return {
      buffer: await readFile(filePath),
      title: String(metadata.title || 'Audio').slice(0, 120),
      seconds: Math.ceil(seconds)
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
