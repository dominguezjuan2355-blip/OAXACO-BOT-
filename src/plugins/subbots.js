import 'dotenv/config'
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import pino from 'pino'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import path from 'node:path'
import { handleMessage } from '../handler.js'
import { handleMediaSearch } from './media-search.js'
import { handleYoutubeDownload } from './youtube-download.js'

const logger = pino({ level: 'silent' })
const dataDir = path.resolve('./data')
const configFile = path.join(dataDir, 'subbots.json')
const sessionsDir = path.resolve('./SubBotSessions')
const sockets = new Map()
const starts = new Map()
const retryTimers = new Map()
const pendingCodeApprovals = new Map()
let mainSocket = null

const cleanNumber = value => String(value || '').replace(/\D/g, '')
const cleanJid = value => String(value || '').replace(/:\d+@/, '@')
const ownerNumber = () => cleanNumber(process.env.BOT_OWNER || process.env.OWNER_NUMBER)

async function readConfig() {
  await mkdir(dataDir, { recursive: true })
  try {
    const saved = JSON.parse(await readFile(configFile, 'utf8'))
    return {
      numbers: [...new Set((Array.isArray(saved.numbers) ? saved.numbers : []).map(cleanNumber).filter(n => /^\d{10,15}$/.test(n)))],
      primary: saved.primary === 'main' || /^\d{10,15}$/.test(String(saved.primary || '')) ? saved.primary : 'main'
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') console.error('No se pudo leer data/subbots.json:', error?.message || error)
    return { numbers: [], primary: 'main' }
  }
}

async function saveConfig(config) {
  await mkdir(dataDir, { recursive: true })
  const temp = configFile + '.tmp'
  await writeFile(temp, JSON.stringify(config, null, 2))
  await rename(temp, configFile)
}

function isOwner(msg) {
  const expected = ownerNumber()
  if (!expected) return false

  // Baileys/WhatsApp can identify the same account with a LID and
  // expose its phone-number JID in one of the alternate key fields.
  const senderIds = [
    msg.key?.participantPn,
    msg.key?.participantAlt,
    msg.key?.senderPn,
    msg.key?.remoteJidAlt,
    msg.key?.participant,
    msg.key?.remoteJid
  ]

  return senderIds.some(value => {
    const jid = cleanJid(value)
    const number = cleanNumber(jid.split('@')[0])
    return number === expected
  })
}

function getText(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || ''
}

function reply(sock, msg, text) {
  return sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg })
}

async function connectSubBot(number, notifySock = mainSocket, notifyJid = null, askForCode = false) {
  const active = sockets.get(number)
  if (active?._isOpen) return { status: 'connected', sock: active, code: null }
  if (starts.has(number)) return starts.get(number)

  const task = (async () => {
    await mkdir(sessionsDir, { recursive: true })
    const authDir = path.join(sessionsDir, number)
    const { state, saveCreds } = await useMultiFileAuthState(authDir)
    const registered = Boolean(state.creds.registered)
    const { version } = await fetchLatestBaileysVersion()
    const sock = makeWASocket({
      version,
      auth: state,
      logger,
      printQRInTerminal: false,
      browser: Browsers.windows('Chrome'),
      keepAliveIntervalMs: 30000,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: undefined,
      generateHighQualityLinkPreview: true
    })

    let code = null
    let codeRequested = false
    let resolvePairing
    const pairingResult = new Promise(resolve => { resolvePairing = resolve })
    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return
      for (const message of messages) {
        try {
          const youtubeHandled = await handleYoutubeDownload(sock, message)
          const mediaHandled = youtubeHandled || await handleMediaSearch(sock, message)
          if (!mediaHandled) await handleMessage(sock, message)
        } catch (error) {
          console.error('Error en subbot ' + number + ':', error?.message || error)
        }
      }
    })

    sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
      if (qr && !registered && askForCode && !codeRequested) {
        codeRequested = true
        try {
          await new Promise(resolve => setTimeout(resolve, 4500))
          const pairing = await sock.requestPairingCode(number)
          code = pairing?.match(/.{1,4}/g)?.join('-') || pairing
          resolvePairing({ status: 'pairing', sock, code })
        } catch (error) {
          console.error('No se pudo generar código para subbot ' + number + ':', error?.message || error)
          resolvePairing({ status: 'error', sock, code: null, error: error?.message || 'No se pudo generar el código' })
        }
      }

      if (connection === 'open') {
        sock._isOpen = true
        sockets.set(number, sock)
        const config = await readConfig()
        if (!config.numbers.includes(number)) config.numbers.push(number)
        await saveConfig(config)
        if (notifySock && notifyJid) {
          notifySock.sendMessage(notifyJid, { text: '✅ Subbot ' + number + ' ya está conectado.' }).catch(() => {})
        }
        resolvePairing({ status: 'connected', sock, code: null })
        console.log('Subbot ' + number + ' conectado.')
      }

      if (connection === 'close') {
        sock._isOpen = false
        if (sockets.get(number) === sock) sockets.delete(number)
        const status = new Boom(lastDisconnect?.error)?.output?.statusCode
        if (status === DisconnectReason.loggedOut || !state.creds.registered) {
          const reason = status === DisconnectReason.loggedOut ? 'cerró sesión' : 'no terminó la vinculación'
          console.error('Subbot ' + number + ' ' + reason + '. Su carpeta se conservó.')
          if (notifySock && notifyJid) {
            notifySock.sendMessage(notifyJid, { text: '⚠️ El subbot ' + number + ' ' + reason + '. Su sesión guardada se conservó.' }).catch(() => {})
          }
          resolvePairing({ status: 'error', sock, code: null, error: reason })
          return
        }
        const previous = retryTimers.get(number)
        if (previous) clearTimeout(previous)
        const timer = setTimeout(() => {
          retryTimers.delete(number)
          connectSubBot(number, notifySock, notifyJid, false).catch(error => console.error('Reintento subbot ' + number + ':', error?.message || error))
        }, status === DisconnectReason.restartRequired ? 1200 : 5000)
        retryTimers.set(number, timer)
      }
    })

    if (registered) {
      return { status: 'starting', sock, code: null }
    }
    if (!askForCode) {
      sock.end?.(new Error('Sesión de subbot todavía no vinculada'))
      return { status: 'unlinked', sock, code: null }
    }
    const result = await Promise.race([
      pairingResult,
      new Promise(resolve => setTimeout(() => resolve({ status: 'waiting', sock, code: null }), 18000))
    ])
    return result
  })()

  starts.set(number, task)
  try {
    return await task
  } finally {
    starts.delete(number)
  }
}

export async function loadSubBots(sock) {
  mainSocket = sock
  const config = await readConfig()
  for (const number of config.numbers) {
    try {
      const authPath = path.join(sessionsDir, number, 'creds.json')
      let credentials = null
      try { credentials = JSON.parse(await readFile(authPath, 'utf8')) } catch {}
      if (!credentials?.registered) continue
      const result = await connectSubBot(number, sock, null, false)
      if (result.status === 'unlinked') continue
      await new Promise(resolve => setTimeout(resolve, 1800))
    } catch (error) {
      console.error('No se pudo iniciar subbot ' + number + ':', error?.message || error)
    }
  }
}

export async function handleSubBotCommand(sock, msg) {
  const body = getText(msg)
  const prefix = process.env.PREFIX || '.'
  if (!body.startsWith(prefix)) return false
  const [raw, ...args] = body.slice(prefix.length).trim().split(/\s+/)
  const cmd = String(raw || '').toLowerCase()
  if (!['code', 'addbot', 'subbots', 'bots', 'botprimario', 'primarybot'].includes(cmd)) return false

  const jid = msg.key.remoteJid
  const send = text => reply(sock, msg, text)
  if (cmd !== 'code' && !isOwner(msg)) {
    await send('⛔ Este comando es exclusivo del propietario.')
    return true
  }
  if (cmd !== 'code' && !ownerNumber()) {
    await send('⚙️ Falta configurar BOT_OWNER con tu número de WhatsApp en formato internacional, solo dígitos.')
    return true
  }
  if ((cmd === 'code' || cmd === 'addbot') && (jid.endsWith('@g.us') || jid === 'status@broadcast')) {
    await send('🔐 Usa este comando desde el chat privado del bot.')
    return true
  }

  const config = await readConfig()
  if (cmd === 'code' || cmd === 'addbot') {
    let number
    if (cmd === 'code') {
      const senderJids = [msg.key?.remoteJidAlt, msg.key?.participantPn, msg.key?.senderPn, jid]
      const senderPhone = senderJids
        .filter(value => typeof value === 'string' && value.endsWith('@s.whatsapp.net'))
        .map(value => cleanNumber(value.split('@')[0]))[0]
      if (!senderPhone || !/^\\d{10,15}$/.test(senderPhone)) {
        await send('⚠️ No pude verificar tu número de WhatsApp. Abre un chat privado con el bot desde tu cuenta principal e inténtalo otra vez.')
        return true
      }

      if (String(args[0] || '').toLowerCase() === 'aceptar') {
        const pending = pendingCodeApprovals.get(senderPhone)
        if (!pending || pending.expires < Date.now()) {
          pendingCodeApprovals.delete(senderPhone)
          await send('⌛ La solicitud venció. Escribe .code seguido de tu número para empezar de nuevo.')
          return true
        }
        number = pending.number
        pendingCodeApprovals.delete(senderPhone)
      } else {
        number = cleanNumber(args.join(' '))
        if (!/^\\d{10,15}$/.test(number)) {
          await send('Uso: .code 521XXXXXXXXXX\nEscribe tu propio número con código de país, sin + ni espacios.')
          return true
        }
        if (number !== senderPhone) {
          await send('⛔ Solo puedes generar un código para el mismo número desde el que estás escribiendo. No se permiten vincular cuentas ajenas.')
          return true
        }
        pendingCodeApprovals.set(senderPhone, { number, expires: Date.now() + 5 * 60 * 1000 })
        await send('🔐 *Antes de continuar:* al vincular tu WhatsApp, este bot guardará una sesión de tu cuenta y podrá procesar tus mensajes. El administrador del servidor puede tener acceso a esa cuenta. Continúa solo si es tu número y confías en quien opera el bot.\n\nSi aceptas, responde: *.code aceptar*\nLa solicitud vence en 5 minutos.')
        return true
      }
    } else {
      number = cleanNumber(args.join(' '))
    }
    if (!/^\d{10,15}$/.test(number)) {
      await send('Uso: .code 521XXXXXXXXXX\nEscribe el número del nuevo WhatsApp con código de país, sin + ni espacios.')
      return true
    }
    if (number === cleanNumber(sock.user?.id?.split('@')[0])) {
      await send('Ese número ya es el bot principal.')
      return true
    }
    if (config.numbers.includes(number) && sockets.get(number)?._isOpen) {
      await send('Ese subbot ya está conectado.')
      return true
    }
    const result = await connectSubBot(number, sock, jid, true)
    if (result.status === 'pairing' && result.code) {
      if (!config.numbers.includes(number)) config.numbers.push(number)
      await saveConfig(config)
      await send('🔗 *CÓDIGO PARA VINCULAR SUBBOT*\nNúmero: ' + number + '\nCódigo: *' + result.code + '*\n\nEn ese teléfono abre WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.')
    } else if (result.status === 'connected' || result.status === 'starting') {
      if (!config.numbers.includes(number)) config.numbers.push(number)
      await saveConfig(config)
      await send('⏳ El subbot ' + number + ' está iniciando. Revisa .subbots en unos segundos.')
    } else {
      await send('⚠️ No pude generar el código. Inténtalo de nuevo más tarde. ' + String(result.error || ''))
    }
    return true
  }

  if (cmd === 'subbots' || cmd === 'bots') {
    const primary = config.primary || 'main'
    const rows = ['🤖 *OAXACO BOT — SUBBOTS*', '']
    rows.push('⭐ Principal: ' + (primary === 'main' ? 'OAXACO BOT (principal)' : primary))
    rows.push('🟢 OAXACO BOT: conectado')
    if (!config.numbers.length) rows.push('No hay subbots registrados.')
    for (let i = 0; i < config.numbers.length; i++) {
      const number = config.numbers[i]
      const status = sockets.get(number)?._isOpen ? '🟢 conectado' : '⚪ guardado / desconectado'
      rows.push((i + 1) + '. ' + number + ' — ' + status + (primary === number ? ' ⭐ PRINCIPAL' : ''))
    }
    rows.push('', 'Usa .botprimario 1 o .botprimario ' + (config.numbers[0] || 'número') + ' para elegir.', 'Para vincular otro número: .code 521XXXXXXXXXX (en privado).')
    return send(rows.join('\n'))
  }

  const target = String(args[0] || '').toLowerCase()
  if (!target) return send('Uso: .botprimario 1\nTambién puedes usar .botprimario main para dejar a OAXACO BOT como principal.')
  if (target === 'main' || target === 'oaxaco') {
    config.primary = 'main'
    await saveConfig(config)
    return send('⭐ OAXACO BOT quedó como bot principal.')
  }
  let selected = cleanNumber(target)
  if (/^\d+$/.test(target) && Number(target) >= 1 && Number(target) <= config.numbers.length) {
    selected = config.numbers[Number(target) - 1]
  }
  if (!config.numbers.includes(selected)) return send('No encontré ese subbot. Primero revisa .subbots.')
  if (!sockets.get(selected)?._isOpen) return send('Ese subbot está desconectado. Conéctalo primero y vuelve a elegirlo.')
  config.primary = selected
  await saveConfig(config)
  return send('⭐ El subbot ' + selected + ' quedó como principal.')
}
