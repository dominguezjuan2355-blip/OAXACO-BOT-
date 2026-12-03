import { topGuapos } from './plugins/top.js'

const prefix = process.env.PREFIX || '.'
const botName = process.env.BOT_NAME || 'OAXACO BOT'

const consejos = [
  'No tienes que resolver todo hoy; avanza un paso a la vez.',
  'La constancia le gana a la motivación cuando la motivación falla.',
  'Pregunta, aprende y vuelve a intentarlo.',
  'Cuida tu tiempo: es de las pocas cosas que no se recuperan.',
  'Un error no te define; lo importante es qué haces después.'
]

const menu = `╭━━〔 🌵 ${botName} 〕━━╮
┃ ✦ .menu
┃ ✦ .ping
┃ ✦ .top más guapos
┃ ✦ .8ball <pregunta>
┃ ✦ .moneda
┃ ✦ .dado
┃ ✦ .consejo
╰━━━━━━━━━━━━━━━━━━╯
🌺 Prefijo: ${prefix}
Más módulos se incorporarán después de adaptarlos y probarlos.`

export async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') return
  const jid = msg.key.remoteJid
  const body = msg.message.conversation
    || msg.message.extendedTextMessage?.text
    || msg.message.imageMessage?.caption
    || msg.message.videoMessage?.caption
    || ''
  if (!body.startsWith(prefix)) return

  const [rawCommand, ...args] = body.slice(prefix.length).trim().split(/\\s+/)
  const cmd = (rawCommand || '').toLowerCase()
  const argumentText = args.join(' ')
  const isGroup = jid.endsWith('@g.us')

  if (cmd === 'menu' || cmd === 'help') {
    return sock.sendMessage(jid, { text: menu }, { quoted: msg })
  }

  if (cmd === 'ping') {
    return sock.sendMessage(jid, { text: '🏜️ OAXACO BOT activo.' }, { quoted: msg })
  }

  if (cmd === 'top' && argumentText.toLowerCase().includes('guapos')) {
    if (!isGroup) return sock.sendMessage(jid, { text: 'Este comando funciona en grupos.' }, { quoted: msg })
    return topGuapos(sock, msg)
  }

  if (cmd === '8ball' || cmd === 'oraculo') {
    if (!argumentText) return sock.sendMessage(jid, { text: 'Escribe una pregunta. Ejemplo: .8ball ¿ganará mi equipo?' }, { quoted: msg })
    const answers = ['Sí, definitivamente.', 'Todo apunta a que sí.', 'Puede ser.', 'Mejor vuelve a preguntar después.', 'No parece probable.', 'Las señales dicen que no.']
    const answer = answers[Math.floor(Math.random() * answers.length)]
    return sock.sendMessage(jid, { text: '🔮 ' + answer }, { quoted: msg })
  }

  if (cmd === 'moneda' || cmd === 'coin') {
    return sock.sendMessage(jid, { text: Math.random() < 0.5 ? '🪙 Cayó águila.' : '🪙 Cayó sol.' }, { quoted: msg })
  }

  if (cmd === 'dado' || cmd === 'dice') {
    return sock.sendMessage(jid, { text: '🎲 Salió: ' + (1 + Math.floor(Math.random() * 6)) }, { quoted: msg })
  }

  if (cmd === 'consejo') {
    return sock.sendMessage(jid, { text: '🌿 ' + consejos[Math.floor(Math.random() * consejos.length)] }, { quoted: msg })
  }
}
