import axios from 'axios'
import dgram from 'dgram'
import crypto from 'crypto'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import ytmp3 from '../../lib/scraper/play.js'
import { createCallManager, createNodeDatachannelDialer, createHybridDialer, CallStatus } from 'baileys/voip'
import {
  attachCallLifecycle,
  bufferToPcmAudioSource,
  formatCallFailMessage,
  playAudioOnCall,
  resetRelayTrace,
  resolveAudioInput,
  stopCallAudio,
  waitForCallActive
} from 'baileys/voip-audio'

if (!process.env.FFMPEG_PATH) process.env.FFMPEG_PATH = ffmpeg.path

const WAIT_ACTIVE_MS = 90000
const JOIN_TRY_MS = 25000
const JOIN_TRIES = 3
const MAX_AUDIO_BYTES = 40 * 1024 * 1024
const sleep = ms => new Promise(r => setTimeout(r, ms))
const managers = global.callManagersV3 || (global.callManagersV3 = new WeakMap())
const sessions = global.callSessions || (global.callSessions = new Map())

let relayInfo = 'dialer belum dipanggil'
let lastRelay = null
const iceLog = global.iceLogLines || (global.iceLogLines = [])
async function initIceLog() {
  if (global.iceLogReady) return
  try {
    const native = await import('node-datachannel')
    const api = native.default ?? native
    api.initLogger('Warning', (level, message) => {
      iceLog.push(`${level}: ${String(message).replace(/\s+/g, ' ').slice(0, 170)}`)
      if (iceLog.length > 120) iceLog.shift()
    })
    global.iceLogReady = true
  } catch (e) {
    console.error('[callplay] initLogger', e.message)
  }
}
let trail = []
const note = text => {
  trail.push(text)
  if (trail.length > 20) trail.shift()
}

const dial = createHybridDialer({ timeoutMs: 40000, datachannelDialer: createNodeDatachannelDialer({ timeoutMs: 40000 }) })
const dialRelay = (endpoint, events) => {
  relayInfo = `sedang menyambung ke ${endpoint?.ip}:${endpoint?.port} (UDP)`
  note(`relay ${endpoint?.ip}:${endpoint?.port}`)
  if (endpoint?.ip) lastRelay = { ip: endpoint.ip, port: endpoint.port }
  if (process.env.CALLPLAY_PROBE === '1') probeRelay(endpoint).then(r => note(`probe relay: ${describeProbe(r)}`)).catch(() => {})
  return dial(endpoint, events).then(
    channel => {
      relayInfo = 'tersambung'
      return channel
    },
    error => {
      relayInfo = error.message
      console.error('[callplay] relay', error.message)
      throw error
    }
  )
}

const print = level => (data, msg) => console.log('[voip]', level, msg || data)
const voipLogger = {
  level: 'warn',
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: print('warn'),
  error: print('error'),
  child: () => voipLogger
}

const getManager = conn => {
  if (!managers.has(conn)) {
    const props = {
      logger: { value: voipLogger },

      onUnexpectedError: {
        value: (err, context) => {
          note(`${context}: ${err?.message || err}`)
          console.error('[callplay] unexpected', context, err)
          return conn.onUnexpectedError?.(err, context)
        }
      },

      signalRepository: {
        value: new Proxy(conn.signalRepository, {
          get(target, key) {
            const value = target[key]
            if (key !== 'encryptMessage' || typeof value !== 'function') {
              return typeof value === 'function' ? value.bind(target) : value
            }
            return async arg => {
              try {

                const r = await value.call(target, { ...arg, data: Buffer.from(arg.data) })
                note(`enc ${arg?.jid}: ok ${r?.type}`)
                return r
              } catch (e) {
                note(`enc ${arg?.jid}: GAGAL ${e?.message}`)
                throw e
              }
            }
          }
        })
      }
    }

    if (typeof conn.getStatus !== 'function') {
      props.getStatus = { value: () => (conn.ws?.isOpen ? 'open' : 'close') }
    }
    const sock = Object.create(conn, props)
    managers.set(conn, createCallManager(sock, { dialRelay }))
  }
  return managers.get(conn)
}

const resetManager = async conn => {
  const manager = managers.get(conn)
  managers.delete(conn)
  if (manager) await manager.destroy().catch(() => {})
}

async function stop(chat) {
  const s = sessions.get(chat)
  if (!s) return false
  sessions.delete(chat)
  clearTimeout(s.timer)
  try { if (s.call) stopCallAudio(s.call) } catch {}
  try { if (s.call) await s.call.hangup() } catch {}
  try { if (s.source?.cleanup) await s.source.cleanup() } catch {}
  return true
}
function stunProbe(host, port, timeout = 4000) {
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4')
    const started = Date.now()
    const request = Buffer.alloc(20)
    request.writeUInt16BE(0x0001, 0)
    request.writeUInt32BE(0x2112a442, 4)
    crypto.randomBytes(12).copy(request, 8)
    const finish = result => {
      clearTimeout(timer)
      try { socket.close() } catch {}
      resolve(result)
    }
    const timer = setTimeout(() => finish({ ok: false, error: `tidak ada balasan (${timeout / 1000} dtk)` }), timeout)
    socket.once('error', e => finish({ ok: false, error: e.message }))
    socket.once('message', msg => finish({ ok: msg.length >= 20 && msg.readUInt32BE(4) === 0x2112a442, ms: Date.now() - started, type: msg.readUInt16BE(0) }))
    socket.send(request, port, host, e => { if (e) finish({ ok: false, error: e.message }) })
  })
}
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()
const crc32 = buf => {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const stunAttr = (type, value) => {
  const pad = (4 - (value.length % 4)) % 4
  const out = Buffer.alloc(4 + value.length + pad)
  out.writeUInt16BE(type, 0)
  out.writeUInt16BE(value.length, 2)
  value.copy(out, 4)
  return out
}
function buildAuthStunRequest(remoteUfrag, remotePwd) {
  const header = Buffer.alloc(20)
  header.writeUInt16BE(0x0001, 0)
  header.writeUInt32BE(0x2112a442, 4)
  crypto.randomBytes(12).copy(header, 8)
  const priority = Buffer.alloc(4)
  priority.writeUInt32BE(1845501695)
  const body = Buffer.concat([
    stunAttr(0x0006, Buffer.from(`${remoteUfrag}:${crypto.randomBytes(3).toString('hex')}`)),
    stunAttr(0x802a, crypto.randomBytes(8)),
    stunAttr(0x0024, priority)
  ])
  const withLength = (length, parts) => {
    const h = Buffer.from(header)
    h.writeUInt16BE(length, 2)
    return Buffer.concat([h, ...parts])
  }
  const integrityInput = withLength(body.length + 24, [body])
  const integrity = crypto.createHmac('sha1', remotePwd).update(integrityInput).digest()
  const withIntegrity = Buffer.concat([body, stunAttr(0x0008, integrity)])
  const fingerprintInput = withLength(withIntegrity.length + 8, [withIntegrity])
  const fingerprint = Buffer.alloc(4)
  fingerprint.writeUInt32BE((crc32(fingerprintInput) ^ 0x5354554e) >>> 0)
  const all = Buffer.concat([withIntegrity, stunAttr(0x8028, fingerprint)])
  return withLength(all.length, [all])
}
function parseStunReply(msg) {
  const info = { type: msg.readUInt16BE(0) }
  let pos = 20
  while (pos + 4 <= msg.length) {
    const type = msg.readUInt16BE(pos)
    const len = msg.readUInt16BE(pos + 2)
    const value = msg.subarray(pos + 4, pos + 4 + len)
    if (type === 0x0020 && len >= 8 && value[1] === 1) {
      const port = value.readUInt16BE(2) ^ 0x2112
      const ip = [0, 1, 2, 3].map(i => value[4 + i] ^ [0x21, 0x12, 0xa4, 0x42][i]).join('.')
      info.mapped = `${ip}:${port}`
    }
    if (type === 0x0009 && len >= 4) info.error = `${value[2] * 100 + value[3]}`
    pos += 4 + len + ((4 - (len % 4)) % 4)
  }
  return info
}
function probeRelay(endpoint, timeout = 6000) {
  return new Promise(resolve => {
    if (!endpoint?.iceUfrag || !endpoint?.icePwd) return resolve({ error: 'tanpa kredensial ICE' })
    const socket = dgram.createSocket('udp4')
    const started = Date.now()
    const request = buildAuthStunRequest(endpoint.iceUfrag, endpoint.icePwd)
    const finish = result => {
      clearTimeout(timer)
      try { socket.close() } catch {}
      resolve(result)
    }
    const timer = setTimeout(() => finish({ error: `tidak ada balasan (${timeout / 1000} dtk)` }), timeout)
    socket.once('error', e => finish({ error: e.message }))
    socket.once('message', msg => finish({ ...parseStunReply(msg), ms: Date.now() - started }))
    socket.send(request, endpoint.port, endpoint.ip, e => { if (e) finish({ error: e.message }) })
  })
}
const describeProbe = r => r.error && !r.type
  ? `GAGAL ${r.error}`
  : `balasan 0x${r.type.toString(16)} (${r.ms} ms)${r.mapped ? ` alamat-publik=${r.mapped}` : ''}${r.error ? ` kode-error=${r.error}` : ''}`
async function audioFromQuery(query) {
  const result = await ytmp3(query)
  const url = result?.download?.downloadUrl
  if (!url) throw new Error('Scraper tidak mengembalikan link unduhan.')
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 90000,
    maxContentLength: MAX_AUDIO_BYTES,
    headers: { 'user-agent': 'Mozilla/5.0' }
  })
  const title = result.download.title || result.video?.title || query
  return bufferToPcmAudioSource(Buffer.from(res.data), 'audio/mpeg', title)
}
async function joinLink(calls, url) {
  let lastError
  for (let i = 1; i <= JOIN_TRIES; i++) {
    try {
      const call = await Promise.race([
        calls.joinCallLink(url),
        sleep(JOIN_TRY_MS).then(() => {
          throw new Error(`tidak ada respons dari server (${JOIN_TRY_MS / 1000} dtk)`)
        })
      ])
      call.setApprovalRequired?.(false).catch(() => {})
      return call
    } catch (e) {
      lastError = e
      note(`gabung link #${i}: ${e.message}`)
      if (i < JOIN_TRIES) await sleep(3000)
    }
  }
  throw lastError
}
function autoAdmit(call) {
  call.on('waitingRoom', async room => {
    if (!room?.isAdmin) return
    for (const user of room.users || []) {
      if (user.state && !/wait|pending|request/i.test(user.state)) continue
      await call.admit(user.jid).catch(e => console.error('[callplay] admit', e.message))
    }
  })
}

let handler = async (m, { conn, text = '', usedPrefix = '.', command = '' }) => {
  const cmd = command.toLowerCase()

  if (cmd === 'callstop') {
    return m.reply((await stop(m.chat)) ? 'Call dihentikan.' : 'Tidak ada call yang jalan.')
  }
  if (cmd === 'calllog') {
    return m.reply(iceLog.length ? iceLog.slice(-30).join('\n') : 'Log ICE masih kosong. Jalankan .callplay dulu.')
  }
  if (cmd === 'calludp') {
    const targets = [['stun.l.google.com', 19302], ['stun.cloudflare.com', 3478], ['stun.stunprotocol.org', 3478]]
    const rows = []
    for (const [host, port] of targets) {
      const r = await stunProbe(host, port)
      rows.push(`${host}:${port} -> ${r.ok ? `ok (${r.ms} ms)` : `GAGAL ${r.error || ''}`}`)
    }
    const publicOk = rows.filter(r => r.includes('-> ok')).length
    if (lastRelay) {
      const r = await stunProbe(lastRelay.ip, lastRelay.port, 5000)
      rows.push(`relay WhatsApp ${lastRelay.ip}:${lastRelay.port} -> ${r.ok ? `ada balasan (${r.ms} ms)` : `GAGAL ${r.error || ''}`}`)
    } else {
      rows.push('relay WhatsApp: belum ada (jalankan .callplay sekali dulu)')
    }
    const okCount = publicOk
    rows.push(okCount ? 'UDP dari server ini jalan.' : 'UDP tidak jalan: relay media call tidak akan bisa tersambung dari server ini.')
    return m.reply(rows.join('\n'))
  }
  if (cmd === 'calldiag') {
    const digits = String(text || '').replace(/\D/g, '')
    const jid = digits ? `${digits.startsWith('0') ? '62' + digits.slice(1) : digits}@s.whatsapp.net` : m.sender
    const out = [`Target: ${jid}`]
    try {
      const registered = await conn.onWhatsApp(jid).catch(() => null)
      out.push(`Terdaftar di WhatsApp: ${registered?.[0]?.exists ? 'ya' : registered ? 'tidak' : 'tidak diketahui'}`)
      const mapping = conn.signalRepository?.lidMapping
      const lid = await mapping?.getLIDForPN?.(jid).catch(() => null)
      out.push(`LID: ${lid || 'belum ada di cache'}`)

      const sets = [['PN', jid]]
      if (lid) sets.push(['LID', lid])
      for (const [label, user] of sets) {
        const found = await conn.getUSyncDevices([user], true, false)
        const list = [...new Set((found || []).map(d => d.jid))]
        out.push(`[${label}] perangkat: ${list.length}${list.length ? ' ' + list.join(', ') : ''}`)
        if (!list.length) continue
        await conn.assertSessions(list, false).catch(e => out.push(`[${label}] assertSessions gagal: ${e.message}`))
        for (const j of list) {
          const v = await conn.signalRepository.validateSession(j).catch(e => ({ exists: false, reason: e.message }))
          let enc
          try {
            const r = await conn.signalRepository.encryptMessage({ jid: j, data: Buffer.alloc(32, 1) })
            enc = `enkripsi ok (${r.type})`
          } catch (e) {
            enc = `enkripsi GAGAL: ${e.message}`
          }
          out.push(`[${label}] ${j}\n  sesi: ${v.exists ? 'ada' : 'tidak ada'}${v.reason ? ' (' + v.reason + ')' : ''}\n  ${enc}`)
        }
      }
    } catch (e) {
      out.push(`Diagnosis gagal: ${e.message}`)
    }
    return m.reply(out.join('\n'))
  }
  if (sessions.size) return m.reply(`Masih ada call. Ketik ${usedPrefix}callstop dulu.`)
  let query = String(text || '').trim()
  let linkUrl = null
  let callTarget = m.sender
  if (cmd === 'callplay' || cmd === 'callgrup') {

    const [titlePart = '', ...targetParts] = query.split('|')
    query = titlePart.trim()
    const digits = targetParts.join('|').replace(/\D/g, '')
    if (digits) callTarget = `${digits.startsWith('0') ? '62' + digits.slice(1) : digits}@s.whatsapp.net`
  }
  if (cmd === 'callgrup' && !m.chat.endsWith('@g.us')) {
    return m.reply('Perintah ini hanya untuk grup. Di chat pribadi pakai .callplay')
  }
  if (cmd === 'calljoin') {
    const [linkPart = '', ...titleParts] = query.split('|')
    linkUrl = (linkPart.match(/https?:\/\/call\.whatsapp\.com\/\S+/) || [])[0]
    if (!linkUrl) return m.reply(`Contoh:\n${usedPrefix}calljoin https://call.whatsapp.com/voice/xxxx | judul lagu\nAtau reply audio lalu ${usedPrefix}calljoin <link>`)
    query = titleParts.join('|').trim()
  }

  await initIceLog()
  iceLog.length = 0
  const session = {}
  sessions.set(m.chat, session)
  relayInfo = 'dialer belum dipanggil'
  trail = []
  note(`handler=${typeof conn.setCallStanzaHandler}`)

  try {

    if (query) {
      await m.reply(`Mencari "${query}"...`)
      session.source = await audioFromQuery(query)
    } else {
      session.source = await resolveAudioInput(m)
    }
    if (!session.source) {
      sessions.delete(m.chat)
      return m.reply(`Tulis judul lagu atau reply audio/video.\nContoh: ${usedPrefix}${cmd} Semenjana`)
    }
    await m.reply(`Audio siap: ${session.source.label}\nMenyambungkan call...`)
    resetRelayTrace(getManager(conn))
    const calls = getManager(conn)
    let viaLink = false

    if (linkUrl) {
      session.call = await joinLink(calls, linkUrl)
    } else if (cmd === 'callgrup') {

      const link = await calls.createCallLink('audio')
      await m.reply(`Gabung call lewat link ini:\n${link.url}`)
      viaLink = true
      session.call = await joinLink(calls, link.url)
    } else {

      await m.reply(`Menelepon ${callTarget.split('@')[0]}... angkat teleponnya (maks ${WAIT_ACTIVE_MS / 1000} detik).`)
      session.call = await calls.place(callTarget)
    }

    const call = session.call
    attachCallLifecycle(call)
    autoAdmit(call)
    call.on('stateChange', (_, to) => {
      if (to.status === CallStatus.Ended && sessions.get(m.chat) === session) stop(m.chat)
    })
    const joined = viaLink
      ? new Promise((resolve, reject) => {
          session.timer = setTimeout(() => reject(new Error('Tidak ada yang gabung')), WAIT_ACTIVE_MS)
          call.once('participantJoin', () => {
            clearTimeout(session.timer)
            resolve()
          })
        })
      : null

    await Promise.all([waitForCallActive(call, WAIT_ACTIVE_MS), joined])
    playAudioOnCall(call, session.source, err => {
      console.error('[callplay] audio', err)
      m.reply(`Audio berhenti: ${err?.message || err}`).catch(() => {})
    })
    session.source = null
    await m.reply(`Memutar di call. Ketik ${usedPrefix}callstop untuk berhenti.`)
  } catch (e) {
    console.error('[callplay]', e)
    const ice = iceLog.filter(l => /ice|juice|stun|candidate|agent|dtls|sctp|connect/i.test(l)).slice(-14)
    const failMsg = `${formatCallFailMessage('Gagal', session.call, e, managers.get(conn))}\nRelay: ${relayInfo}\nCatatan: ${trail.join(' > ') || '-'}${ice.length ? `\nLog ICE:\n${ice.join('\n')}` : ''}`
    await stop(m.chat)
    await resetManager(conn)
    await m.reply(failMsg)
  }
}

handler.help = ['callplay', 'callgrup', 'calljoin', 'calldiag', 'calludp', 'calllog', 'callstop']
handler.tags = ['owner']
handler.command = ['callplay', 'callgrup', 'calljoin', 'calldiag', 'calludp', 'calllog', 'callstop']
handler.owner = true

export default handler