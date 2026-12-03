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

const chistes = [
  '¿Qué hace una abeja en el gimnasio? ¡Zum-ba!',
  '¿Qué le dijo un techo a otro? Techo de menos.',
  '¿Por qué el libro de matemáticas estaba triste? Porque tenía muchos problemas.',
  '¿Qué hace una computadora cuando tiene frío? Cierra Windows.',
  '¿Cuál es el colmo de un jardinero? Que siempre lo dejen plantado.'
]

const menu = `╭━━〔 🌵 ${botName} 〕━━╮
┃ ✦ .menu
┃ ✦ .ping
┃ ✦ .uptime
┃
┃ 🎲 DIVERSIÓN
┃ ✦ .top más guapos
┃ ✦ .8ball <pregunta>
┃ ✦ .moneda
┃ ✦ .dado
┃ ✦ .elegir opción1 | opción2
┃ ✦ .chiste
┃ ✦ .abrazo @persona
┃ ✦ .consejo
┃
┃ 👥 GRUPOS
┃ ✦ .infogrupo
┃ ✦ .admins
┃ ✦ .linkgrupo
╰━━━━━━━━━━━━━━━━━━╯
🌺 Prefijo: ${prefix}`

const formatDuration = (seconds) => {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`].filter(Boolean).join(' ') || 'menos de 1m'
}

export async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') return
  const jid = msg.key.remoteJid
  const body = msg.message.conversation
    || msg.message.extendedTextMessage?.text
    || msg.message.imageMessage?.caption
    || msg.message.videoMessage?.caption
    || ''
  if (!body.startsWith(prefix)) return

  const [rawCommand, ...args] = body.slice(prefix.length).trim().split(/\s+/)
  const cmd = (rawCommand || '').toLowerCase()
  const argumentText = args.join(' ')
  const isGroup = jid.endsWith('@g.us')
  const reply = (text, extra = {}) => sock.sendMessage(jid, { text, ...extra }, { quoted: msg })

  if (cmd === 'menu' || cmd === 'help') return reply(menu)
  if (cmd === 'ping') return reply('🏜️ OAXACO BOT activo.')
  if (cmd === 'uptime') return reply('⏱️ Tiempo activo: ' + formatDuration(process.uptime()))

  if (cmd === 'top' && argumentText.toLowerCase().includes('guapos')) {
    if (!isGroup) return reply('Este comando funciona en grupos.')
    return topGuapos(sock, msg)
  }

  if (cmd === '8ball' || cmd === 'oraculo') {
    if (!argumentText) return reply('Escribe una pregunta. Ejemplo: .8ball ¿ganará mi equipo?')
    const answers = ['Sí, definitivamente.', 'Todo apunta a que sí.', 'Puede ser.', 'Mejor vuelve a preguntar después.', 'No parece probable.', 'Las señales dicen que no.']
    return reply('🔮 ' + answers[Math.floor(Math.random() * answers.length)])
  }

  if (cmd === 'moneda' || cmd === 'coin') {
    return reply(Math.random() < 0.5 ? '🪙 Cayó águila.' : '🪙 Cayó sol.')
  }

  if (cmd === 'dado' || cmd === 'dice') {
    return reply('🎲 Salió: ' + (1 + Math.floor(Math.random() * 6)))
  }

  if (cmd === 'consejo') {
    return reply('🌿 ' + consejos[Math.floor(Math.random() * consejos.length)])
  }

  if (cmd === 'chiste') {
    return reply('😂 ' + chistes[Math.floor(Math.random() * chistes.length)])
  }

  if (cmd === 'elegir' || cmd === 'sorteo') {
    const options = argumentText.split('|').map(x => x.trim()).filter(Boolean)
    if (options.length < 2) return reply('Escribe al menos dos opciones separadas por |.\\nEjemplo: .elegir pizza | tacos | torta')
    return reply('🎯 Yo elijo: *' + options[Math.floor(Math.random() * options.length)] + '*')
  }

  if (cmd === 'abrazo' || cmd === 'hug') {
    const context = msg.message.extendedTextMessage?.contextInfo
    const target = context?.mentionedJid?.[0] || context?.participant
    const clips = [
      'https://media.tenor.com/J7eGDvGeP9IAAAPo/enage-kiss-anime-hug.mp4',
      'https://media.tenor.com/7f9CqFtd4SsAAAPo/hug.mp4',
      'https://media.tenor.com/RXbJCXFnwIwAAAPo/hugs-anime.mp4',
      'https://media.tenor.com/SYsRdiK-T7gAAAPo/hug-anime.mp4'
    ]
    const mentions = target ? [msg.key.participant || msg.key.remoteJid, target] : [msg.key.participant || msg.key.remoteJid]
    const caption = target
      ? '🫂 @' + mentions[0].split('@')[0] + ' le manda un abrazo a @' + target.split('@')[0]
      : '🫂 ¡Un abrazo para ti!'
    return sock.sendMessage(jid, {
      video: { url: clips[Math.floor(Math.random() * clips.length)] },
      gifPlayback: true,
      caption,
      mentions
    }, { quoted: msg })
  }

  if (cmd === 'infogrupo') {
    if (!isGroup) return reply('Este comando solo funciona en grupos.')
    const metadata = await sock.groupMetadata(jid)
    const admins = (metadata.participants || []).filter(p => p.admin).length
    return reply(`👥 *INFORMACIÓN DEL GRUPO*\\n\\n📌 Nombre: ${metadata.subject || 'Sin nombre'}\\n🆔 Integrantes: ${metadata.participants?.length || 0}\\n🛡️ Administradores: ${admins}`)
  }

  if (cmd === 'admins') {
    if (!isGroup) return reply('Este comando solo funciona en grupos.')
    const metadata = await sock.groupMetadata(jid)
    const admins = (metadata.participants || []).filter(p => p.admin)
    if (!admins.length) return reply('No encontré administradores.')
    const lines = admins.map((p, i) => `${i + 1}. @${p.id.split('@')[0]}`)
    return reply('🛡️ *ADMINISTRADORES*\\n\\n' + lines.join('\\n'), { mentions: admins.map(p => p.id) })
  }

  if (cmd === 'linkgrupo') {
    if (!isGroup) return reply('Este comando solo funciona en grupos.')
    try {
      const code = await sock.groupInviteCode(jid)
      return reply('🔗 Enlace de invitación:\\nhttps://chat.whatsapp.com/' + code)
    } catch {
      return reply('No pude obtener el enlace. Puede que el bot no tenga permiso de administrador.')
    }
  }
}
