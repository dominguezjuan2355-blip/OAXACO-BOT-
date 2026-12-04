export async function topRanking(sock, msg, reason = 'usuarios aleatorios', requestedLimit = 10) {
  const jid = msg.key.remoteJid
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: 'Este comando funciona dentro de grupos.' }, { quoted: msg })
  }
  const metadata = await sock.groupMetadata(jid)
  const participants = metadata.participants || []
  if (!participants.length) {
    return sock.sendMessage(jid, { text: 'No encontré participantes.' }, { quoted: msg })
  }

  const limit = Math.min(10, Math.max(1, Number(requestedLimit) || 10), participants.length)
  const safeReason = String(reason || 'usuarios aleatorios').replace(/[\r\n*_~]/g, ' ').trim().slice(0, 60) || 'usuarios aleatorios'
  const shuffled = [...participants]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  const selected = shuffled.slice(0, limit)
  const mentions = selected.map(p => p.id)
  const lines = selected.map((p, i) => `${i + 1}. @${p.id.split('@')[0]}`)
  return sock.sendMessage(jid, {
    text: `🏆 *TOP ${selected.length} ${safeReason.toUpperCase()}*\n\n${lines.join('\n')}\n\n🌵 Ranking aleatorio de OAXACO BOT.`,
    mentions
  }, { quoted: msg })
}

export async function topGuapos(sock, msg) {
  return topRanking(sock, msg, 'más guapos', 10)
}
