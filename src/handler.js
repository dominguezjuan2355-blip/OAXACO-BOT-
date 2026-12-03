import { topGuapos } from './plugins/top.js'

const prefix = process.env.PREFIX || '.'
const botName = process.env.BOT_NAME || 'OAXACO BOT'

export async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return
  const jid = msg.key.remoteJid
  const text = msg.message.conversation || msg.message.extendedTextMessage?.text || ''
  if (!text.startsWith(prefix)) return
  const [command, ...args] = text.slice(prefix.length).trim().split(/\s+/)
  const cmd = (command || '').toLowerCase()
  const isGroup = jid.endsWith('@g.us')

  if (cmd === 'menu' || cmd === 'help') {
    return sock.sendMessage(jid, {
      text: `╭━━〔 🌵 ${botName} 〕━━╮
┃ ✦ .menu
┃ ✦ .ping
┃ ✦ .top más guapos
╰━━━━━━━━━━━━━━━━━━╯
Más comandos se irán incorporando y probando.`
    }, { quoted: msg })
  }

  if (cmd === 'ping') {
    return sock.sendMessage(jid, { text: '🏜️ OAXACO BOT activo.' }, { quoted: msg })
  }

  if (cmd === 'top' && args.join(' ').toLowerCase().includes('guapos')) {
    if (!isGroup) return sock.sendMessage(jid, { text: 'Este comando funciona en grupos.' }, { quoted: msg })
    return topGuapos(sock, msg)
  }
}
