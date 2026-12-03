export async function topGuapos(sock, msg) {
  const jid = msg.key.remoteJid
  const metadata = await sock.groupMetadata(jid)
  const participants = metadata.participants || []
  if (!participants.length) {
    return sock.sendMessage(jid, { text: 'No encontré participantes.' }, { quoted: msg })
  }

  const shuffled = [...participants].sort(() => Math.random() - 0.5)
  const selected = shuffled.slice(0, Math.min(10, shuffled.length))
  const mentions = selected.map(p => p.id)
  const lines = selected.map((p, i) => `${i + 1}. @${p.id.split('@')[0]}`)
  return sock.sendMessage(jid, {
    text: `🏆 TOP MÁS GUAPOS DEL GRUPO\n\n${lines.join('\n')}\n\n🌵 Ranking aleatorio de OAXACO BOT.`,
    mentions
  }, { quoted: msg })
}
