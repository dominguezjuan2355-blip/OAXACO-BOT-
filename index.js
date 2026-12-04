import 'dotenv/config'
import makeWASocket, { Browsers, DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import pino from 'pino'
import { handleMessage } from './src/handler.js'

const logger = pino({ level: 'silent' })
const sessions = './OaxacoSessions'
let starting = false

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
      browser: Browsers.macOS('Chrome'),
      generateHighQualityLinkPreview: true
    })

    let pairingRequested = false
    sock.ev.on('creds.update', saveCreds)
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return
      for (const message of messages) {
        try { await handleMessage(sock, message) }
        catch (error) { console.error('Error procesando mensaje:', error?.message || error) }
      }
    })

    sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
      if (!state.creds.registered && process.env.BOT_NUMBER && !pairingRequested && (connection === 'connecting' || qr)) {
        pairingRequested = true
        try {
          const number = process.env.BOT_NUMBER.replace(/[^0-9]/g, '')
          const code = await sock.requestPairingCode(number)
          console.log('Código de vinculación de OAXACO BOT:', code)
        } catch (error) {
          pairingRequested = false
          console.error('No se pudo generar el código:', error?.message || error)
        }
      }

      if (connection === 'open') console.log('OAXACO BOT conectado.')
      if (connection === 'close') {
        const status = new Boom(lastDisconnect?.error)?.output?.statusCode
        starting = false
        console.error('Conexión cerrada. Código:', status || 'desconocido', 'Detalle:', lastDisconnect?.error?.message || 'sin detalle')
        if (status !== DisconnectReason.loggedOut) {
          console.log('Conexión cerrada; reintentando...')
          setTimeout(() => startBot().catch(console.error), 3000)
        } else {
          console.error('Sesión cerrada por WhatsApp. No se borraron los archivos de sesión.')
        }
      }
    })
  } catch (error) {
    starting = false
    console.error('No se pudo iniciar:', error?.message || error)
  }
}

startBot()
