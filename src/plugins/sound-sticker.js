import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import pino from 'pino'
import ffmpegPath from 'ffmpeg-static'
import {
  downloadMediaMessage,
  prepareWAMessageMedia,
  generateWAMessageFromContent,
  proto
} from '@whiskeysockets/baileys'

const execFileAsync = promisify(execFile)
const AUDIO_MIMETYPE = 'audio/ogg; codecs=opus'
const STICKER_AUDIO_FIELD_TAG = (26 << 3) | 2
const SOUND_STICKER_MESSAGE_TAG = (134 << 3) | 2
const pendingAudio = new Map()
const STICKER_PATCHED = Symbol.for('oaxaco.sound-sticker-patch')
const MESSAGE_PATCHED = Symbol.for('oaxaco.sound-sticker-message-patch')
let encodingSoundSticker = false
const MAX_AUDIO_SECONDS = 25
const MAX_STICKER_SECONDS = 25
const MAX_INPUT_BYTES = 64 * 1024 * 1024
const MAX_WEBP_BYTES = 1000000
const STICKER_EXIF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x16, 0x00, 0x00, 0x00
])

function riffChunk(name, payload) {
  const header = Buffer.alloc(8)
  header.write(name, 0, 4, 'ascii')
  header.writeUInt32LE(payload.length, 4)
  return Buffer.concat([header, payload, payload.length % 2 ? Buffer.from([0]) : Buffer.alloc(0)])
}

function stickerExif() {
  const metadata = Buffer.from(JSON.stringify({
    'sticker-pack-id': 'com.oaxaco.bot.soundsticker',
    'sticker-pack-name': 'OAXACO BOT',
    'sticker-pack-publisher': 'OAXACO BOT',
    emojis: ['🔊']
  }))
  const header = Buffer.from(STICKER_EXIF_HEADER)
  header.writeUInt32LE(metadata.length, 14)
  return Buffer.concat([header, metadata])
}

function injectWebpExif(input, exif) {
  if (input.toString('ascii', 0, 4) !== 'RIFF' || input.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('FFmpeg no generó un WebP válido.')
  }
  const chunks = []
  let offset = 12
  let hasVp8x = false
  let hasAlpha = false
  let hasAnim = false
  while (offset + 8 <= input.length) {
    const name = input.toString('ascii', offset, offset + 4)
    const size = input.readUInt32LE(offset + 4)
    const start = offset + 8
    const end = start + size
    if (end > input.length) throw new Error('WebP incompleto.')
    if (name !== 'EXIF') {
      const payload = Buffer.from(input.subarray(start, end))
      if (name === 'VP8X') {
        if (payload.length < 10) throw new Error('Cabecera VP8X inválida.')
        payload[0] |= 0x08
        hasVp8x = true
      }
      if (name === 'ALPH') hasAlpha = true
      if (name === 'ANIM') hasAnim = true
      chunks.push(riffChunk(name, payload))
    }
    offset = end + (size % 2)
  }
  if (!hasVp8x) {
    const vp8x = Buffer.alloc(10)
    vp8x[0] = 0x08 | (hasAlpha ? 0x10 : 0) | (hasAnim ? 0x02 : 0)
    vp8x.writeUIntLE(511, 4, 3)
    vp8x.writeUIntLE(511, 7, 3)
    chunks.unshift(riffChunk('VP8X', vp8x))
  }
  chunks.push(riffChunk('EXIF', exif))
  const body = Buffer.concat(chunks)
  const header = Buffer.alloc(12)
  header.write('RIFF', 0, 4, 'ascii')
  header.writeUInt32LE(4 + body.length, 4)
  header.write('WEBP', 8, 4, 'ascii')
  return Buffer.concat([header, body])
}


function keyOf(hash) {
  return Buffer.from(hash).toString('base64')
}

function attachAudio(hash, encodedAudio) {
  const key = keyOf(hash)
  pendingAudio.set(key, { encodedAudio, expires: Date.now() + 2 * 60 * 1000 })
}

function installStickerAudioPatch() {
  const stickerEncoder = proto.Message.StickerMessage
  if (stickerEncoder?.encode && !stickerEncoder.encode[STICKER_PATCHED]) {
    const originalStickerEncode = stickerEncoder.encode
    const patchedStickerEncode = function (message, writer) {
      const result = originalStickerEncode.call(this, message, writer)
      try {
        if (message?.fileSha256) {
          const key = keyOf(message.fileSha256)
          const entry = pendingAudio.get(key)
          if (entry && entry.expires > Date.now()) {
            // WhatsApp sound-sticker fields: premium=0, audioMessage=26.
            result.uint32(24 << 3).uint32(0)
            result.uint32(STICKER_AUDIO_FIELD_TAG).bytes(entry.encodedAudio)
            pendingAudio.delete(key)
          } else if (entry) {
            pendingAudio.delete(key)
          }
        }
      } catch (error) {
        console.error('No se pudo adjuntar el audio al sticker:', error?.message || error)
      }
      return result
    }
    patchedStickerEncode[STICKER_PATCHED] = true
    stickerEncoder.encode = patchedStickerEncode
  }

  const messageEncoder = proto.Message
  if (messageEncoder?.encode && !messageEncoder.encode[MESSAGE_PATCHED]) {
    const originalMessageEncode = messageEncoder.encode
    const patchedMessageEncode = function (message, writer) {
      const sticker = message?.stickerMessage
      const hasAudio = Boolean(sticker?.fileSha256 && pendingAudio.has(keyOf(sticker.fileSha256)))
      if (!hasAudio || encodingSoundSticker) {
        return originalMessageEncode.call(this, message, writer)
      }

      let innerBytes
      encodingSoundSticker = true
      try {
        // Encode the ordinary Message first; StickerMessage.encode appends field 26.
        innerBytes = originalMessageEncode.call(this, message).finish()
      } finally {
        encodingSoundSticker = false
      }

      // WhatsApp expects Message.134 -> FutureProofMessage.1 -> Message.
      const output = writer || originalMessageEncode.call(this, {})
      const futureProof = output.uint32(SOUND_STICKER_MESSAGE_TAG).fork()
      futureProof.uint32(10).bytes(innerBytes)
      futureProof.ldelim()
      return output
    }
    patchedMessageEncode[MESSAGE_PATCHED] = true
    messageEncoder.encode = patchedMessageEncode
  }
}
installStickerAudioPatch()

async function runFfmpeg(args, timeout = 120000) {
  if (!ffmpegPath) throw new Error('No se encontró el binario de FFmpeg')
  return execFileAsync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    timeout,
    maxBuffer: 8 * 1024 * 1024
  })
}

async function inspectMedia(file) {
  try {
    await execFileAsync(ffmpegPath, ['-hide_banner', '-i', file], {
      timeout: 20000,
      maxBuffer: 2 * 1024 * 1024
    })
  } catch (error) {
    const details = String(error?.stderr || error?.message || '')
    const durationMatch = details.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/)
    const duration = durationMatch
      ? Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3])
      : 0
    return { duration, hasAudio: /Stream #\d+:\d+.*Audio:/i.test(details) }
  }
  return { duration: 0, hasAudio: false }
}

async function upload(sock, media) {
  return prepareWAMessageMedia(media, { upload: sock.waUploadToServer })
}

function waveform() {
  return Uint8Array.from({ length: 64 }, (_, i) => 28 + ((i * 19) % 68))
}

export async function createVideoSoundSticker(sock, message, videoMessage) {
  const jid = message.key.remoteJid
  const dir = await mkdtemp(path.join(tmpdir(), 'oaxaco-sound-sticker-'))
  const input = path.join(dir, 'input-video')
  const webp = path.join(dir, 'sticker.webp')
  const ogg = path.join(dir, 'audio.ogg')
  try {
    const data = await downloadMediaMessage(message, 'buffer', {}, {
      logger: pino({ level: 'silent' }),
      reuploadRequest: sock.updateMediaMessage
    })
    if (!Buffer.isBuffer(data) || !data.length || data.length > MAX_INPUT_BYTES) {
      throw new Error('El video está vacío o supera 64 MB.')
    }
    await writeFile(input, data)

    const mediaInfo = await inspectMedia(input)
    if (!mediaInfo.hasAudio) {
      throw new Error('Ese video no contiene una pista de audio compatible. Prueba con otro video que sí tenga sonido.')
    }
    const declaredDuration = Number(videoMessage?.seconds) || mediaInfo.duration || MAX_AUDIO_SECONDS
    const audioDuration = Math.min(MAX_AUDIO_SECONDS, Math.max(1, declaredDuration), mediaInfo.duration || MAX_AUDIO_SECONDS)
    // WhatsApp limita la animación del sticker; el audio adjunto puede durar hasta 60 s.
    const stickerDuration = Math.min(MAX_STICKER_SECONDS, audioDuration)

    let stickerBytes
    let stickerSize = 512
    let converted = false
    let lastError = null
    const exif = stickerExif()
    const webpLadder = [
      [512, 60, 15], [384, 60, 15], [320, 60, 15],
      [384, 45, 12], [320, 45, 12], [256, 45, 10],
      [320, 30, 10], [256, 30, 8], [256, 20, 8]
    ]
    for (const [size, quality, fps] of webpLadder) {
      try {
        await runFfmpeg([
          '-i', input, '-t', String(stickerDuration),
          '-vf', `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}`,
          '-an', '-loop', '0', '-c:v', 'libwebp_anim', '-lossless', '0',
          '-q:v', String(quality), '-preset', 'default', '-f', 'webp', webp
        ])
        const stamped = injectWebpExif(await readFile(webp), exif)
        if (stamped.length <= MAX_WEBP_BYTES) {
          stickerBytes = stamped
          stickerSize = size
          converted = true
          break
        }
      } catch (error) {
        lastError = error
        // Some ffmpeg-static builds expose libwebp but not libwebp_anim.
        try {
          await runFfmpeg([
            '-i', input, '-t', String(stickerDuration),
            '-vf', `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}`,
            '-an', '-loop', '0', '-c:v', 'libwebp', '-lossless', '0',
            '-q:v', String(quality), '-compression_level', '4', '-f', 'webp', webp
          ])
          const stamped = injectWebpExif(await readFile(webp), exif)
          if (stamped.length <= MAX_WEBP_BYTES) {
            stickerBytes = stamped
            stickerSize = size
            converted = true
            break
          }
        } catch (fallbackError) {
          lastError = fallbackError
        }
      }
    }
    if (!converted) {
      if (lastError) console.error('Falló la conversión del sticker:', lastError?.message || lastError)
      throw new Error('No pude generar un sticker animado compatible de menos de 1 MB. Prueba con un video más corto.')
    }

    const intermediate = path.join(dir, 'audio-step1.ogg')
    await runFfmpeg([
      '-i', input, '-t', String(audioDuration), '-vn', '-map', '0:a:0',
      '-c:a', 'libopus', '-b:a', '64k', intermediate
    ])
    await runFfmpeg([
      '-i', intermediate, '-ac', '1', '-c:a', 'libopus', '-b:a', '32k', ogg
    ])
    const audioBytes = await readFile(ogg)
    const finalStickerBytes = stickerBytes
    if (!audioBytes.length) throw new Error('FFmpeg no pudo extraer el audio del video.')
    if (!finalStickerBytes?.length) {
      throw new Error('FFmpeg generó un sticker vacío.')
    }
    const seconds = Math.max(1, Math.ceil(audioDuration))

    const uploadedAudio = await upload(sock, { audio: audioBytes, mimetype: AUDIO_MIMETYPE, seconds, ptt: false })
    const uploadedSticker = await upload(sock, { sticker: finalStickerBytes, isAnimated: true })
    const audio = uploadedAudio?.audioMessage
    const sticker = uploadedSticker?.stickerMessage
    if (!audio?.url || !audio?.mediaKey || !sticker?.fileSha256) {
      throw new Error('WhatsApp no devolvió los datos necesarios para adjuntar el sonido.')
    }

    const audioMessageBytes = proto.Message.AudioMessage.encode(proto.Message.AudioMessage.create({
      url: audio.url,
      mimetype: AUDIO_MIMETYPE,
      fileSha256: audio.fileSha256,
      fileLength: audio.fileLength,
      seconds,
      ptt: false,
      mediaKey: audio.mediaKey,
      fileEncSha256: audio.fileEncSha256,
      directPath: audio.directPath,
      mediaKeyTimestamp: audio.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
      streamingSidecar: audio.streamingSidecar,
      waveform: waveform()
    })).finish()

    sticker.isAnimated = true
    sticker.width = stickerSize
    sticker.height = stickerSize
    attachAudio(sticker.fileSha256, audioMessageBytes)

    const outgoing = generateWAMessageFromContent(jid, { stickerMessage: sticker }, {
      quoted: message,
      userJid: sock.user?.id
    })
    await sock.relayMessage(jid, outgoing.message, { messageId: outgoing.key.id })
    return outgoing
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

const soundEffects = [
  { hz: 440, seconds: 0.55, filter: 'afade=t=out:st=0.30:d=0.25' },
  { hz: 660, seconds: 0.70, filter: 'tremolo=f=12:d=0.8,afade=t=out:st=0.45:d=0.25' },
  { hz: 880, seconds: 0.42, filter: 'afade=t=out:st=0.18:d=0.24' },
  { hz: 330, seconds: 0.85, filter: 'vibrato=f=7:d=0.6,afade=t=out:st=0.55:d=0.30' },
  { hz: 990, seconds: 0.60, filter: 'tremolo=f=18:d=0.7,afade=t=out:st=0.35:d=0.25' },
  { hz: 520, seconds: 0.95, filter: 'aecho=0.8:0.88:60:0.4,afade=t=out:st=0.65:d=0.30' }
]

export async function sendRandomSoundEffect(sock, jid, quoted) {
  const effect = soundEffects[Math.floor(Math.random() * soundEffects.length)]
  const dir = await mkdtemp(path.join(tmpdir(), 'oaxaco-sa-effect-'))
  const output = path.join(dir, 'effect.ogg')
  try {
    await runFfmpeg([
      '-f', 'lavfi', '-i', `sine=frequency=${effect.hz}:duration=${effect.seconds}`,
      '-af', effect.filter, '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1', output
    ])
    const audio = await readFile(output)
    return sock.sendMessage(jid, {
      audio,
      mimetype: AUDIO_MIMETYPE,
      ptt: true,
      seconds: Math.ceil(effect.seconds)
    }, { quoted })
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
