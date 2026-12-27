import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data')
const DB_FILE = path.join(DATA_DIR, 'jkt48.json')
const POLL_INTERVAL = 60 * 1000
const SHOWROOM_API = 'https://www.showroom-live.com/api/live/onlives'
const IDN_API = 'https://api.idn.app/graphql'
const IDN_QUERY = 'query SearchLivestream { searchLivestream(query: "", limit: 100) { next_cursor result { slug title image_url view_count status live_at category { name slug } creator { uuid username name avatar } } } }'
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/154.0.0.0 Safari/537.36',
  Accept: 'application/json,text/plain,*/*',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  Referer: 'https://www.showroom-live.com/'
}
const state = globalThis.__jkt48Notifier || (globalThis.__jkt48Notifier = { conn: null, timer: null, polling: false })

function readDatabase() {
  try {
    const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
    if (!data.groups || typeof data.groups !== 'object') data.groups = {}
    if (!data.notified || typeof data.notified !== 'object') data.notified = {}
    return data
  } catch {
    return { groups: {}, notified: {} }
  }
}

function writeDatabase(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const tmp = `${DB_FILE}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
  fs.renameSync(tmp, DB_FILE)
}

function isJKT48Room(room) {
  const key = String(room?.room_url_key || '').toLowerCase()
  const name = String(room?.main_name || room?.room_name || '')
  return key.startsWith('jkt48_') || /\(jkt48\)/i.test(name)
}

function extractLives(payload) {
  const result = []
  const push = item => {
    if (!item || typeof item !== 'object') return
    if (Array.isArray(item.lives)) result.push(...item.lives)
    else if (item.room_url_key || item.room_id) result.push(item)
  }
  if (Array.isArray(payload)) payload.forEach(push)
  for (const key of ['onlives', 'lives', 'data']) {
    if (Array.isArray(payload?.[key])) payload[key].forEach(push)
  }
  return result
}

function normalizeLive(room) {
  const roomKey = String(room?.room_url_key || '').trim()
  if (!roomKey) return null
  return {
    platform: 'SHOWROOM',
    roomKey,
    liveId: room.live_id || null,
    name: String(room.main_name || room.room_name || room.name || 'Member JKT48').trim(),
    title: String(room.telop || room.genre_name || room.live_title || '').trim(),
    viewers: Number(room.view_num || room.viewers || room.online_user_num || 0),
    startedAt: Number(room.started_at || room.current_live_started_at || 0),
    image: String(room.image || room.room_image || '').trim(),
    url: `https://www.showroom-live.com/r/${roomKey}`
  }
}

async function fetchShowroomLives() {
  const response = await fetch(SHOWROOM_API, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`SHOWROOM HTTP ${response.status} ${response.statusText}`)
  const json = await response.json().catch(() => null)
  if (!json) throw new Error('SHOWROOM mengembalikan response bukan JSON')
  const seen = new Set()
  const lives = []
  for (const room of extractLives(json)) {
    if (!isJKT48Room(room)) continue
    const live = normalizeLive(room)
    if (!live || seen.has(live.roomKey)) continue
    seen.add(live.roomKey)
    lives.push(live)
  }
  return lives
}

async function fetchIdnLives() {
  const response = await fetch(IDN_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': HEADERS['User-Agent'] },
    body: JSON.stringify({ query: IDN_QUERY }),
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error(`IDN HTTP ${response.status} ${response.statusText}`)
  const json = await response.json().catch(() => null)
  const result = json?.data?.searchLivestream?.result
  if (!Array.isArray(result)) throw new Error('IDN mengembalikan response tidak valid')
  const seen = new Set()
  const lives = []
  for (const item of result) {
    const username = String(item?.creator?.username || '').toLowerCase()
    const name = String(item?.creator?.name || '').trim()
    if (!username.startsWith('jkt48_') && !/\bjkt48\b/i.test(name)) continue
    const slug = String(item?.slug || '').trim()
    if (!slug || seen.has(slug)) continue
    seen.add(slug)
    const startedMs = Date.parse(item.live_at || '')
    lives.push({
      platform: 'IDN',
      roomKey: username,
      liveId: slug,
      name: name || 'Member JKT48',
      title: String(item.title || '').trim(),
      viewers: Number(item.view_count || 0),
      startedAt: Number.isFinite(startedMs) ? Math.floor(startedMs / 1000) : 0,
      image: String(item.image_url || item.creator?.avatar || '').trim(),
      url: `https://www.idn.app/${username}/live/${slug}`
    })
  }
  return lives
}

async function fetchAllLives(platform = '') {
  const wanted = String(platform || '').toLowerCase()
  const jobs = []
  if (!wanted || wanted === 'showroom' || wanted === 'sr') jobs.push(['SHOWROOM', fetchShowroomLives()])
  if (!wanted || wanted === 'idn') jobs.push(['IDN', fetchIdnLives()])
  if (!jobs.length) throw new Error('Platform tidak dikenal, pakai idn atau showroom')
  const settled = await Promise.allSettled(jobs.map(([, job]) => job))
  const lives = []
  const errors = []
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') lives.push(...result.value)
    else errors.push(`${jobs[index][0]}: ${result.reason?.message || result.reason}`)
  })
  if (!lives.length && errors.length === jobs.length) throw new Error(errors.join('\n'))
  return { lives, errors }
}

function formatDuration(startedAt) {
  if (!startedAt) return '-'
  const startMs = startedAt < 10000000000 ? startedAt * 1000 : startedAt
  const diff = Date.now() - startMs
  if (diff < 0) return 'baru mulai'
  const totalMinutes = Math.floor(diff / 60000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours > 0 ? `${hours} jam ${minutes} menit` : `${minutes} menit`
}

function createNotification(live) {
  return [
    '╭━━━〔 🔴 JKT48 LIVE 〕━━━╮',
    '',
    `👤 *${live.name}*`,
    `📺 ${live.title || `${live.platform} Live`}`,
    `👀 Penonton: ${live.viewers.toLocaleString('id-ID')}`,
    `⏱️ Durasi: ${formatDuration(live.startedAt)}`,
    '',
    `🔗 *${live.platform}*`,
    live.url,
    '',
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n')
}

function liveIdentity(live) {
  if (live.platform === 'IDN') return `idn:${live.liveId || live.roomKey}`
  return live.liveId ? `live:${live.liveId}` : `${live.roomKey}:${live.startedAt || 'unknown'}`
}

async function checkAndNotify() {
  if (state.polling || !state.conn) return
  state.polling = true
  try {
    const db = readDatabase()
    const enabledGroups = Object.entries(db.groups).filter(([jid, enabled]) => enabled === true && jid.endsWith('@g.us')).map(([jid]) => jid)
    if (!enabledGroups.length) return
    const { lives, errors } = await fetchAllLives()
    for (const error of errors) console.error('[JKT48 POLLING]', error)
    const cutoff = Date.now() - 48 * 60 * 60 * 1000
    for (const [key, value] of Object.entries(db.notified)) {
      if (!value?.notifiedAt || value.notifiedAt < cutoff) delete db.notified[key]
    }
    let changed = false
    for (const live of lives) {
      const identity = liveIdentity(live)
      if (db.notified[identity]) continue
      const message = createNotification(live)
      let sent = 0
      for (const jid of enabledGroups) {
        try {
          if (live.image) {
            try {
              await state.conn.sendMessage(jid, { image: { url: live.image }, caption: message })
            } catch {
              await state.conn.sendMessage(jid, { text: message })
            }
          } else {
            await state.conn.sendMessage(jid, { text: message })
          }
          sent++
        } catch (error) {
          console.error('[JKT48 NOTIFIER]', jid, error?.message || error)
        }
      }
      if (sent > 0) {
        db.notified[identity] = { platform: live.platform, roomKey: live.roomKey, name: live.name, startedAt: live.startedAt, notifiedAt: Date.now() }
        changed = true
      }
    }
    if (changed) writeDatabase(db)
  } catch (error) {
    console.error('[JKT48 POLLING]', error?.message || error)
  } finally {
    state.polling = false
  }
}

function startPolling(conn) {
  if (conn) state.conn = conn
  if (state.timer || !state.conn) return
  state.timer = setInterval(() => checkAndNotify().catch(() => {}), POLL_INTERVAL)
  state.timer.unref?.()
  setTimeout(() => checkAndNotify().catch(() => {}), 10000).unref?.()
  console.log('[JKT48] Auto notification aktif - polling 60 detik')
}

const handler = async (m, { conn, command, args, usedPrefix, isAdmin, isOwner, isROwner }) => {
  startPolling(conn)
  const action = String(args?.[0] || '').toLowerCase()
  if (!m.chat.endsWith('@g.us')) return m.reply('❌ Fitur JKT48 notifier hanya bisa digunakan di grup.')
  if (['on', 'off'].includes(action) && !isAdmin && !isOwner && !isROwner) {
    return m.reply('❌ Fitur ini hanya bisa diubah oleh admin grup.')
  }
  const db = readDatabase()
  if (action === 'on') {
    if (db.groups[m.chat] === true) return m.reply('🌸 *JKT48 Notifier* sudah aktif di grup ini.')
    db.groups[m.chat] = true
    writeDatabase(db)
    checkAndNotify().catch(() => {})
    return m.reply('╭━━━〔 🌸 JKT48 NOTIFIER 〕━━━╮\n\n✅ *Berhasil diaktifkan!*\n\nBot akan memantau SHOWROOM + IDN Live JKT48\nsecara otomatis setiap 60 detik.\n\n🔴 Jika member mulai live,\nnotifikasi akan dikirim otomatis.\n\n╰━━━━━━━━━━━━━━━━━━━━╯')
  }
  if (action === 'off') {
    if (db.groups[m.chat] !== true) return m.reply('⚠️ JKT48 Notifier belum aktif di grup ini.')
    delete db.groups[m.chat]
    writeDatabase(db)
    return m.reply('╭━━━〔 🌸 JKT48 NOTIFIER 〕━━━╮\n\n❌ *Auto notification dimatikan.*\n\n╰━━━━━━━━━━━━━━━━━━━━╯')
  }
  if (action === 'status') {
    const groups = Object.entries(db.groups).filter(([, enabled]) => enabled === true)
    return m.reply(`╭━━━〔 🌸 JKT48 NOTIFIER 〕━━━╮\n\n📡 Status: *${groups.length ? 'AKTIF' : 'NONAKTIF'}*\n👥 Grup aktif: *${groups.length}*\n🔄 Polling: *${POLL_INTERVAL / 1000} detik*\n💾 Database: *data/jkt48.json*\n\n╰━━━━━━━━━━━━━━━━━━━━╯`)
  }
  if (['cek', 'check', 'live'].includes(action)) {
    try {
      const platform = String(args?.[1] || '').toLowerCase()
      const { lives, errors } = await fetchAllLives(platform)
      if (!lives.length) return m.reply(`╭━━━〔 🔴 JKT48 LIVE 〕━━━╮\n\n😴 Saat ini tidak ditemukan\n*member JKT48 yang sedang live*${platform ? ` di ${platform.toUpperCase()}` : ' di SHOWROOM / IDN Live'}.${errors.length ? `\n\n⚠️ ${errors.join('\n⚠️ ')}` : ''}\n\n╰━━━━━━━━━━━━━━━━━━━━╯`)
      const text = ['╭━━━〔 🔴 JKT48 LIVE 〕━━━╮', '']
      for (const live of lives) {
        text.push(`👤 *${live.name}* (${live.platform})`, `📺 ${live.title || `${live.platform} Live`}`, `👀 ${live.viewers.toLocaleString('id-ID')} penonton`, `⏱️ ${formatDuration(live.startedAt)}`, `🔗 ${live.url}`, '')
      }
      text.push(`📡 Total live: *${lives.length}*`)
      if (errors.length) text.push(`⚠️ ${errors.join('\n⚠️ ')}`)
      text.push('', '╰━━━━━━━━━━━━━━━━━━━━╯')
      return m.reply(text.join('\n'))
    } catch (error) {
      return m.reply(`❌ Gagal mengecek live JKT48.\n\n${error?.message || error}`)
    }
  }
  return m.reply(`╭━━━〔 🌸 JKT48 NOTIFIER 〕━━━╮\n\n• ${usedPrefix + command} on\n• ${usedPrefix + command} off\n• ${usedPrefix + command} status\n• ${usedPrefix + command} cek\n• ${usedPrefix + command} cek idn\n• ${usedPrefix + command} cek showroom\n\n🔴 Auto notifikasi live SHOWROOM + IDN Live JKT48\n⏱️ Polling setiap 60 detik\n🛡️ Anti duplicate notification\n\n╰━━━━━━━━━━━━━━━━━━━━╯`)
}

handler.help = ['jkt48 on', 'jkt48 off', 'jkt48 status', 'jkt48 cek']
handler.tags = ['info']
handler.command = /^jkt48$/i
handler.group = true
handler.all = async function () {
  startPolling(this)
}

export default handler
