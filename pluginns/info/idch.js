const handler = async (m, { conn, text = '', usedPrefix = '.', command = 'idch' }) => {
  const fwdJid = m.quoted?.msg?.contextInfo?.forwardedNewsletterMessageInfo?.newsletterJid || m.quoted?.contextInfo?.forwardedNewsletterMessageInfo?.newsletterJid
  if (!text && fwdJid) return m.reply(fwdJid)
  const raw = String(text || '').trim()
  const link = raw.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/)
  const code = link?.[1] || (/^[A-Za-z0-9_-]{10,}$/.test(raw) ? raw : '')
  if (!code) return m.reply(`Masukkan link channel WhatsApp atau reply pesan forward dari channel.\n\nContoh: ${usedPrefix}${command} https://whatsapp.com/channel/xxxxx`)
  await m.react?.('🕕').catch(() => {})
  const res = await conn.newsletterMetadata('invite', code).catch(() => null)
  const id = res?.id
  if (!id) {
    await m.react?.('❌').catch(() => {})
    return m.reply('Gagal mengambil ID channel. Pastikan link valid dan channel masih publik.')
  }
  const meta = res.thread_metadata || {}
  const name = meta.name?.text || res.name || 'Unknown Channel'
  const subscribers = meta.subscribers_count ?? res.subscribers
  const invite = meta.invite || code
  const lines = ['*INFORMASI CHANNEL*', '', `• *Nama:* ${name}`, `• *ID:* ${id}`]
  if (subscribers != null) lines.push(`• *Pengikut:* ${subscribers}`)
  lines.push(`• *Link:* https://whatsapp.com/channel/${invite}`)
  await m.reply(lines.join('\n'))
  await m.react?.('✅').catch(() => {})
}

handler.help = ['cekidch <link>', 'idch <link>']
handler.tags = ['info', 'tools']
handler.command = /^(cekidch|idch)$/i
handler.limit = false

export default handler
