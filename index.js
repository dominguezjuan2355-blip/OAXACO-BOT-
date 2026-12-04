import 'dotenv/config'
import makeWASocket, { Browsers, DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import pino from 'pino'
import { handleMessage } from './src/handler.js'
import { handleMediaSearch } from './src/plugins/media-search.js'
import { handleYoutubeDownload } from './src/plugins/youtube-download.js'
import { handleSubBotCommand, loadSubBots } from './src/plugins/subbots.js'

const logger = pino({ level: 'silent' })
const sessions = './OaxacoSessions'
let starting = false
let subBotsLoaded = false

async function startBot() {
  if (starting) return
  starting = true
  try {
    const { state, saveCreds } = await useMultiFileAuthState(sessions)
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

    let pairingRequested = false
    sock.ev.on('creds.update', saveCreds)
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return
      for (const message of messages) {
        try {
          const subBotCommandHandled = await handleSubBotCommand(sock, message)
          if (subBotCommandHandled) continue
          const youtubeHandled = await handleYoutubeDownload(sock, message)
          const handled = youtubeHandled || await handleMediaSearch(sock, message)
          if (!handled) await handleMessage(sock, message)
        }
        catch (error) { console.error('Error procesando mensaje:', error?.message || error) }
      }
    })

    sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
      if (!state.creds.registered && process.env.BOT_NUMBER && qr && !pairingRequested) {
        pairingRequested = true
        try {
          // WhatsApp necesita unos segundos para completar el handshake antes de pedir el código.
          await new Promise(resolve => setTimeout(resolve, 5000))
          if (connection === 'close') throw new Error('La conexión se cerró antes de solicitar el código')
          const number = process.env.BOT_NUMBER.replace(/[^0-9]/g, '')
          if (!/^\d{10,15}$/.test(number)) throw new Error('BOT_NUMBER debe tener entre 10 y 15 dígitos en formato internacional')
          const code = await sock.requestPairingCode(number)
          console.log('Código de vinculación de OAXACO BOT:', code)
        } catch (error) {
          pairingRequested = false
          console.error('No se pudo generar el código:', error?.message || error)
        }
      }

      if (connection === 'open') {
        console.log('OAXACO BOT conectado.')
        if (!subBotsLoaded) {
          subBotsLoaded = true
          loadSubBots(sock).catch(error => console.error('No se pudieron cargar los subbots:', error?.message || error))
        }
      }
      if (connection === 'close') {
        const status = new Boom(lastDisconnect?.error)?.output?.statusCode
        starting = false
        console.error('Conexión cerrada. Código:', status || 'desconocido', 'Detalle:', lastDisconnect?.error?.message || lastDisconnect?.error || 'sin detalle')
        if (status !== DisconnectReason.loggedOut) {
          console.log('Conexión cerrada; reintentando...')
          setTimeout(() => startBot().catch(console.error), status === DisconnectReason.restartRequired ? 1000 : 5000)
        } else {
          console.error('Sesión cerrada por WhatsApp (401). No se borraron los archivos de sesión; se necesita revisar o volver a vincular.')
        }
      }
    })
  } catch (error) {
    starting = false
    console.error('No se pudo iniciar:', error?.message || error)
  }
}

startBot()
