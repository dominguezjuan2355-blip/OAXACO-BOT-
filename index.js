import 'dotenv/config'
import makeWASocket, { DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } from '@whiskeysockets/baileys'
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
      browser: ['OAXACO BOT', 'Chrome', '1.0.0'],
      generateHighQualityLinkPreview: true
    })

    sock.ev.on('creds.update', saveCreds)
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return
      for (const message of messages) {
        try { await handleMessage(sock, message) }
        catch (error) { console.error('Error procesando mensaje:', error?.message || error) }
      }
    })

    if (!state.creds.registered && process.env.BOT_NUMBER) {
      setTimeout(async () => {
        try {
          const number = process.env.BOT_NUMBER.replace(/[^0-9]/g, '')
          const code = await sock.requestPairingCode(number)
          console.log('Código de vinculación de OAXACO BOT:', code)
        } catch (error) {
          console.error('No se pudo generar el código:', error?.message || error)
        }
      }, 3000)
    }

    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
      if (connection === 'open') console.log('OAXACO BOT conectado.')
      if (connection === 'close') {
        const status = new Boom(lastDisconnect?.error)?.output?.statusCode
        starting = false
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
