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
  const intros = ['📋 El comité de chismes ya deliberó:', '🔮 El algoritmo sacó sus conclusiones (no preguntes cuáles):', '🏜️ Directamente desde Oaxaca, el ranking del día:', '😂 Nadie pidió este ranking, pero aquí está:']
  const endings = ['No se aceptan reclamos; el sorteo fue más rápido que ustedes. 😂', 'Si no apareces, culpa al algoritmo, no al bot. 🤖', 'La fama dura 5 minutos. Aprovechen. 🌵', 'Premios imaginarios para todos. 🏆']
  return sock.sendMessage(jid, {
    text: `${intros[Math.floor(Math.random() * intros.length)]}\n\n🏆 *TOP ${selected.length} ${safeReason.toUpperCase()}*\n\n${lines.join('\n')}\n\n${endings[Math.floor(Math.random() * endings.length)]}`,
    mentions
  }, { quoted: msg })
}

export async function topGuapos(sock, msg) {
  return topRanking(sock, msg, 'más guapos', 10)
}
