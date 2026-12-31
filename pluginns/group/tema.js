import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { downloadContentFromMessage } from '@rennzsync/baileys'

const COLOR_PRESETS = {
pink:'ff69b4',biru:'1e90ff',ungu:'9b59b6',hitam:'121212',hijau:'2ecc71',merah:'e74c3c',kuning:'f1c40f',oren:'e67e22',putih:'f5f6fa',
merah_muda:'ffb6c1',merah_tua:'8b0000',marun:'800000',merah_delima:'e0115f',merah_bata:'b22222',merah_jambu:'ff4d6d',merah_darah:'660000',merah_ceri:'de3163',merah_stroberi:'fc5a8d',merah_semangka:'fc6c85',merah_anggur:'722f37',kirmizi:'dc143c',koral:'ff7f50',salmon:'fa8072',terakota:'e2725b',burgundy:'800020',wine:'722f37',scarlet:'ff2400',ruby:'e0115f',
pink_muda:'ffc0cb',pink_tua:'c71585',pink_bayi:'f4c2c2',pink_permen:'ff85a2',pink_pastel:'ffd1dc',pink_neon:'ff6ec7',magenta:'ff00ff',fusia:'ff1493',rose:'ff007f',mawar:'ff007f',rose_gold:'b76e79',peach:'ffdab9',persik:'ffbe98',blush:'de5d83',hot_pink:'ff69b4',
oren_muda:'ffa07a',oren_tua:'d35400',jingga:'ff7518',jingga_terang:'ff8c00',jingga_senja:'fd5e53',amber:'ffbf00',aprikot:'fbceb1',mandarin:'f37a48',tangerine:'f28500',cokelat:'8b4513',cokelat_muda:'d2691e',cokelat_tua:'3e2723',cokelat_susu:'a0522d',kopi:'6f4e37',kopi_susu:'a67b5b',espresso:'3c280d',cappuccino:'8b5a2b',moka:'967969',karamel:'c68e17',tan:'d2b48c',krem:'fffdd0',gading:'fffff0',beige:'f5f5dc',khaki:'c3b091',sienna:'a0522d',chestnut:'954535',hazelnut:'9e765a',walnut:'773f1a',mahoni:'c04000',
kuning_muda:'fffacd',kuning_tua:'b7950b',kuning_cerah:'ffea00',kuning_mentega:'f8de7e',emas:'ffd700',emas_tua:'d4af37',emas_muda:'f9e076',mustard:'ffdb58',lemon:'fff44f',kunyit:'e1ad01',sampanye:'f7e7ce',gandum:'f5deb3',safron:'f4c430',
hijau_muda:'90ee90',hijau_tua:'006400',hijau_daun:'228b22',hijau_limau:'32cd32',hijau_apel:'8db600',hijau_botol:'006a4e',hijau_giok:'00a86b',hijau_melon:'a8e4a0',hijau_hutan:'228b22',hijau_zamrud:'50c878',hijau_mint:'3eb489',hijau_sage:'9dc183',hijau_zaitun:'808000',hijau_lumut:'4a5d23',hijau_pinus:'01796f',hijau_matcha:'93a87e',hijau_alpukat:'568203',lime:'a3e635',mint:'98ff98',toska:'40e0d0',toska_tua:'008b8b',toska_muda:'afeeee',turquoise:'30d5c8',zamrud:'50c878',emerald:'50c878',jade:'00a86b',zaitun:'808000',olive:'6b8e23',sage:'9dc183',teal:'008080',teal_muda:'5f9ea0',teal_gelap:'004d40',aquamarine:'7fffd4',pistachio:'93c572',lumut:'4a5d23',pinus:'01796f',seafoam:'93e9be',
biru_muda:'87cefa',biru_tua:'00008b',biru_langit:'87ceeb',biru_laut:'006994',biru_dongker:'000080',dongker:'000080',biru_elektrik:'7df9ff',biru_bayi:'89cff0',biru_samudra:'0077be',biru_senja:'4682b4',biru_malam:'191970',biru_es:'e0f7fa',biru_pastel:'aec6cf',navy:'1b263b',nila:'4b0082',indigo:'4b0082',sian:'00ffff',aqua:'00bcd4',kobalt:'0047ab',safir:'0f52ba',sapphire:'0f52ba',denim:'1560bd',cerulean:'007ba7',periwinkle:'ccccff',steel_blue:'4682b4',cornflower:'6495ed',
ungu_muda:'dda0dd',ungu_tua:'4b0082',ungu_terong:'614051',ungu_anggur:'6f2da8',ungu_pastel:'cb99c9',ungu_lembut:'c3b1e1',ungu_gelap:'301934',lavender:'e6e6fa',lavender_tua:'967bb6',lilac:'c8a2c8',terong:'614051',plum:'8e4585',amethyst:'9966cc',orchid:'da70d6',violet:'8f00ff',mauve:'e0b0ff',wisteria:'c9a0dc',mulberry:'c54b8c',
abu:'808080',abu_abu:'808080',abu_muda:'d3d3d3',abu_tua:'4a4a4a',abu_perak:'a9a9a9',abu_asap:'848482',abu_batu:'778899',arang:'36454f',charcoal:'36454f',perak:'c0c0c0',silver:'bdc3c7',slate:'708090',gunmetal:'2c3539',putih_bersih:'ffffff',putih_tulang:'f8f9fa',putih_susu:'fdfdfd',putih_mutiara:'eae0c8',putih_salju:'fffafa',hitam_pekat:'000000',hitam_karbon:'1c1c1c',hitam_matte:'28282b',onyx:'353839',obsidian:'1c1b1d',
pastel_pink:'ffd1dc',pastel_biru:'aec6cf',pastel_ungu:'cb99c9',pastel_hijau:'77dd77',pastel_kuning:'fdfd96',pastel_oren:'ffb347',pastel_peach:'ffdab9',pastel_mint:'b5ead7',pastel_lavender:'dcd0ff',pastel_krem:'fff5e4',perunggu:'cd7f32',bronze:'cd7f32',tembaga:'b87333',copper:'b87333',karat:'b7410e',rust:'b7410e',titanium:'878681',kuningan:'b5a642'
}
const WA_PRESETS = new Set(['default','whatsapp-green','pearl-indigo','tyrian-purple','sunset-orange','merino-teal','royal-blue','dark-cerulean','charcoal-green','persian-plum','dune-mono','default-blue','default-mono','sky-blue','brown','cream','emerald','lemon','lime','pink','red','sunrise-orange','warm-yellow'])
const LIVE = { aurora:'aurora', 'lava-lamp':'lava-lamp', lavalamp:'lava-lamp', gradient:'gradient', gradien:'gradient', iridescent:'iridescent' }
const STOCK = new Set(['sunset','copper-blue','neon-dusk','fresh-rose','orange','morning','peach','bloom','dusk','laser','violet','leak','lilac','night','space','blue-gray','muk','late-night'])
const normId = jid => String(jid || '').split('@')[0].split(':')[0]
const norm = v => String(v || '').trim().toLowerCase().replace(/\s+/g, '_')
const hexOf = v => COLOR_PRESETS[norm(v)] || (/^#?[0-9a-f]{6}$/i.test(v || '') ? String(v).replace('#', '').toLowerCase() : null)
const WRAPPERS = ['viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension','ephemeralMessage','documentWithCaptionMessage','editedMessage']
const findImage = (obj, depth = 0, hint = '') => {
if (!obj || typeof obj !== 'object' || depth > 7) return null
if (obj.imageMessage) return findImage(obj.imageMessage, depth + 1, 'image')
if (obj.documentMessage && /^image\//i.test(obj.documentMessage.mimetype || '')) return findImage(obj.documentMessage, depth + 1, 'document')
for (const key of WRAPPERS) if (obj[key]?.message) return findImage(obj[key].message, depth + 1, key === 'documentWithCaptionMessage' ? 'document' : hint)
if (obj.msg && typeof obj.msg === 'object') {
const found = findImage(obj.msg, depth + 1, /image/i.test(obj.mtype || '') ? 'image' : /document/i.test(obj.mtype || '') ? 'document' : hint)
if (found) return found
}
for (const inner of [obj.message, obj.fakeObj?.message]) if (inner && typeof inner === 'object') {
const found = findImage(inner, depth + 1, hint)
if (found) return found
}
if (obj.mediaKey && (obj.directPath || obj.url) && (hint === 'image' || /^image\//i.test(obj.mimetype || ''))) return { media: obj, dlType: hint || 'image' }
return null
}
const findVideo = (obj, depth = 0) => {
if (!obj || typeof obj !== 'object' || depth > 7) return null
if (obj.videoMessage) return findVideo(obj.videoMessage, depth + 1)
if (obj.documentMessage && /^video\//i.test(obj.documentMessage.mimetype || '')) return findVideo(obj.documentMessage, depth + 1)
for (const key of WRAPPERS) if (obj[key]?.message) return findVideo(obj[key].message, depth + 1)
if (obj.msg && typeof obj.msg === 'object') {
const found = findVideo(obj.msg, depth + 1)
if (found) return found
}
for (const inner of [obj.message, obj.fakeObj?.message]) if (inner && typeof inner === 'object') {
const found = findVideo(inner, depth + 1)
if (found) return found
}
if (obj.mediaKey && (obj.directPath || obj.url) && /^video\//i.test(obj.mimetype || '')) return { media: obj, dlType: 'video' }
return null
}
const videoTarget = m => {
const quoted = m.quoted && findVideo(m.quoted)
if (quoted) return { holder: m.quoted, ...quoted }
const self = findVideo(m)
return self ? { holder: m, ...self } : null
}
const mediaTarget = m => {
const quoted = m.quoted && findImage(m.quoted)
if (quoted) return { holder: m.quoted, ...quoted }
const self = findImage(m)
return self ? { holder: m, ...self } : null
}
const mediaBuffer = async ({ holder, media, dlType }) => {
if (typeof holder?.download === 'function') {
const buf = await holder.download().catch(() => null)
if (Buffer.isBuffer(buf) && buf.length) return buf
}
const stream = await downloadContentFromMessage(media, dlType)
const chunks = []
for await (const chunk of stream) chunks.push(chunk)
return Buffer.concat(chunks)
}
const urlBuffer = async url => {
const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
if (!res.ok) throw new Error(`HTTP ${res.status}`)
if (!/^image\//i.test(res.headers.get('content-type') || '')) throw new Error('URL bukan file gambar')
return Buffer.from(await res.arrayBuffer())
}
const isVideoUrl = url => {
try {
const u = new URL(url)
return /\.(mp4|mov|webm|mkv|enc)$/i.test(u.pathname) || /(^|\.)whatsapp\.net$/i.test(u.hostname)
} catch { return false }
}
const videoUrlBuffer = async url => {
const u = new URL(url)
if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1)/i.test(u.hostname)) throw new Error('URL lokal/private diblokir')
const res = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'Mozilla/5.0' } })
if (!res.ok) throw new Error(`HTTP ${res.status} ambil link video`)
const type = res.headers.get('content-type') || ''
if (!/^(video\/|application\/octet-stream|binary\/octet-stream)/i.test(type) && !isVideoUrl(url)) throw new Error('URL bukan file video')
const buf = Buffer.from(await res.arrayBuffer())
if (buf.length > 64 * 1024 * 1024) throw new Error('Video kegedean, maksimal 64 MB buat eksperimen ini')
return buf
}
const encryptWallpaper = imgBuf => {
const mediaKey = crypto.randomBytes(32)
const keys = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), Buffer.from('WhatsApp Chat Wallpaper Keys'), 112))
const iv = keys.subarray(0, 16)
const cipher = crypto.createCipheriv('aes-256-cbc', keys.subarray(16, 48), iv)
const enc = Buffer.concat([cipher.update(imgBuf), cipher.final()])
const mac = crypto.createHmac('sha256', keys.subarray(48, 80)).update(Buffer.concat([iv, enc])).digest().subarray(0, 10)
const encFile = Buffer.concat([enc, mac])
return { encFile, mediaKey, fileSha256: crypto.createHash('sha256').update(imgBuf).digest(), fileEncSha256: crypto.createHash('sha256').update(encFile).digest() }
}
const uploadDirect = async (conn, encFile, fileEncSha256) => {
const mediaConn = await conn.refreshMediaConn?.(false).catch(() => null) || await conn.refreshMediaConn?.(true).catch(() => null)
if (!mediaConn?.auth) return null
const token = fileEncSha256.toString('base64url')
for (const h of mediaConn.hosts?.length ? mediaConn.hosts : [{ hostname: 'mmg.whatsapp.net' }]) {
const url = `https://${h.hostname || h}/mms/chat-wallpaper-image/${encodeURIComponent(token)}?auth=${encodeURIComponent(mediaConn.auth)}&token=${encodeURIComponent(token)}`
const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Origin: 'https://web.whatsapp.com' }, body: encFile }).catch(() => null)
if (!res?.ok) continue
const json = await res.json().catch(() => null)
if (json?.direct_path || json?.directPath) return json.direct_path || json.directPath
}
return null
}
const uploadBaileys = async (conn, encFile, fileEncSha256) => {
const tmpFile = path.join(os.tmpdir(), `wp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.enc`)
try {
fs.writeFileSync(tmpFile, encFile)
for (const mediaType of ['chat-wallpaper-image', 'image']) {
const up = await conn.waUploadToServer(tmpFile, { fileEncSha256B64: fileEncSha256.toString('base64'), mediaType }).catch(() => null)
if (up?.directPath) return up.directPath
}
return null
} finally {
fs.rmSync(tmpFile, { force: true })
}
}
const uploadWallpaper = async (conn, imgBuf) => {
const { encFile, mediaKey, fileSha256, fileEncSha256 } = encryptWallpaper(imgBuf)
const directPath = await uploadDirect(conn, encFile, fileEncSha256) || await uploadBaileys(conn, encFile, fileEncSha256)
if (!directPath) throw new Error('Server CDN tidak mengembalikan directPath')
return { directPath, mediaKey, fileEncSha256, fileSha256 }
}
let handler = async (m, { conn, text, usedPrefix, command, isOwner, isROwner }) => {
const reply = t => typeof m.reply === 'function' ? m.reply(t) : conn.sendMessage(m.chat, { text: t }, { quoted: m })
const react = emoji => conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {})
if (!m.chat.endsWith('@g.us')) return reply('❌ Perintah ini hanya bisa digunakan di dalam grup yaa~')
if (typeof conn.setThemeGroup !== 'function') return reply('❌ Baileys kamu belum ada setThemeGroup, update dulu yaa~')
const meta = await conn.groupMetadata(m.chat).catch(() => null)
if (!meta) return reply('❌ Gagal mengambil metadata grup~')
const me = conn.authState?.creds?.me || conn.user || {}
const senderIds = new Set([m.sender, m.key?.participant, m.key?.participantAlt].map(normId).filter(Boolean))
const botIds = new Set([me.id, me.lid, conn.user?.id, conn.user?.lid].map(normId).filter(Boolean))
const isAdminOf = ids => meta.participants?.some(p => (p.admin === 'admin' || p.admin === 'superadmin') && [p.id, p.lid, p.phoneNumber].map(normId).some(x => x && ids.has(x)))
if (!isAdminOf(senderIds) && !isOwner && !isROwner) return reply('❌ Khusus Admin Grup atau Owner yang bisa mengganti tema grup yaa~')
if (meta.restrict && !isAdminOf(botIds)) return reply('❌ Jadikan bot sebagai Admin Grup dulu supaya bisa mengubah tema grup~')
const q = String(text || '').trim()
const target = mediaTarget(m)
const quotedText = String(m.quoted?.text || m.quoted?.body || m.quoted?.msg?.caption || m.quoted?.caption || '')
const urlMatch = q.match(/https?:\/\/\S+/i) || quotedText.match(/https?:\/\/\S+/i)
const tokens = q.replace(/https?:\/\/\S+/i, '').trim().split(/\s+/).filter(Boolean)
if (!tokens.length && !target && !urlMatch) return reply(`🎨 *TEMA & WALLPAPER GRUP*\n\n• Bubble: ${usedPrefix}${command} biru gelap\n• Preset WA: ${usedPrefix}${command} royal-blue\n• Wallpaper warna: ${usedPrefix}${command} wallpaper #ff69b4\n• Live: ${usedPrefix}${command} ungu gelap live aurora\n• Stock: ${usedPrefix}${command} stock sunset\n• Foto: reply foto + ${usedPrefix}${command}\n• Video eksperimen: reply video + ${usedPrefix}${command} video\n• Video dari link: ${usedPrefix}${command} video <link mp4/enc>\n• List warna: ${usedPrefix}${command} warna\n• Reset: ${usedPrefix}${command} reset`)
if (/^(warna|list|listwarna)$/i.test(tokens[0] || '')) return reply(`🎨 *LIST WARNA (${Object.keys(COLOR_PRESETS).length})*\n\n` + Object.keys(COLOR_PRESETS).map(k => `• \`${k}\``).join('\n'))
const options = {}
let i = 0
while (i < tokens.length) {
const raw = tokens[i]
const key = raw.toLowerCase().replace(/_/g, '-')
const next = tokens[i + 1]
if (/^(reset|hapus|clear)$/.test(key)) { options.reset = true; i++ }
else if (/^(gelap|dark|malam)$/.test(key)) { options.mode = 'gelap'; i++ }
else if (/^(terang|light|siang)$/.test(key)) { options.mode = 'terang'; i++ }
else if (key === 'live' || key === 'animated') { options.live = LIVE[String(next || 'aurora').toLowerCase()] || 'aurora'; i += next && LIVE[next.toLowerCase()] ? 2 : 1 }
else if (LIVE[key]) { options.live = LIVE[key]; i++ }
else if (key === 'stock') { if (!next) throw 'Stock-nya apa? contoh: stock sunset'; options.stock = next.toLowerCase(); i += 2 }
else if (STOCK.has(key) && !options.bubble) { options.stock = key; i++ }
else if (/^(wallpaper|bg|background|warna)$/.test(key)) { const hex = hexOf(next); if (!hex) throw 'Warna wallpaper tidak dikenal'; options.warna = '#' + hex; i += 2 }
else if (/^(bubble|preset|tema)$/.test(key)) { if (!next) throw 'Bubble-nya apa? contoh: bubble biru'; options.bubble = next.toLowerCase().replace(/_/g, '-'); i += 2 }
else if (key === 'video') { options.videoEksperimen = true; i++ }
else if (key === 'dim') { options.dim = Math.max(0, Math.min(1, Number(next) || 0)); i += 2 }
else if (key === 'doodle') { options.doodle = !/^(off|mati|tidak)$/i.test(next || ''); i += /^(on|off|mati|tidak)$/i.test(next || '') ? 2 : 1 }
else if (WA_PRESETS.has(key)) { options.bubble = key; i++ }
else if (hexOf(raw)) { if (!options.bubble) options.bubble = raw.toLowerCase().replace(/_/g, '-'); else if (!options.warna) options.warna = '#' + hexOf(raw); i++ }
else throw `Format tidak dikenali: ${raw}\nKetik ${usedPrefix}${command} buat contohnya`
}
await react('⏳')
try {
if (!options.reset && (options.videoEksperimen || (urlMatch && isVideoUrl(urlMatch[0])))) {
options.videoEksperimen = true
const vTarget = videoTarget(m)
if (!vTarget && !urlMatch) throw 'Reply video atau kasih link video dulu yaa, ini mode eksperimen belum terbukti'
const vidBuf = vTarget ? await mediaBuffer(vTarget) : await videoUrlBuffer(urlMatch[0])
if (!Buffer.isBuffer(vidBuf) || !vidBuf.length) throw new Error('Buffer video kosong atau gagal diunduh')
options.customImage = { ...await uploadWallpaper(conn, vidBuf), dimLevel: options.dim ?? 0 }
delete options.live
delete options.stock
delete options.warna
} else if (!options.reset && (target || urlMatch)) {
const imgBuf = target ? await mediaBuffer(target) : await urlBuffer(urlMatch[0])
if (!Buffer.isBuffer(imgBuf) || !imgBuf.length) throw new Error('Buffer gambar kosong atau gagal diunduh')
options.customImage = { ...await uploadWallpaper(conn, imgBuf), dimLevel: options.dim ?? 0 }
delete options.live
delete options.stock
delete options.warna
}
if (!options.reset && !options.bubble && !options.warna && !options.live && !options.stock && !options.customImage) throw 'Temanya apa? ketik ' + usedPrefix + command + ' buat contohnya'
delete options.videoEksperimen
await conn.setThemeGroup(m.chat, options)
await react('✅')
} catch (err) {
await react('❌')
return reply(`❌ Gagal mengubah tema grup:\n${err.message || err}`)
}
}
handler.help = ['tema <warna/preset/live/reset>']
handler.tags = ['group']
handler.command = /^(tema|settema|theme|temagc)$/i
handler.group = true
export default handler
