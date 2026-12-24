import axios from 'axios'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import ytmp3 from '../../lib/scraper/play.js'
import { createCallManager, CallStatus } from 'baileys/voip'
import { attachCallLifecycle, bufferToPcmAudioSource, playAudioOnCall, startCallSilenceKeepalive, stopCallAudio, waitForCallActive } from 'baileys/voip-audio'

if (!process.env.FFMPEG_PATH) process.env.FFMPEG_PATH = ffmpeg.path

const WAIT_ACTIVE_MS = 90000
const MAX_AUDIO_BYTES = 40 * 1024 * 1024
const MAX_QUEUE = 20
const IDLE_LEAVE_MS = 15 * 60 * 1000
const sessions = global.radiocallSessions || (global.radiocallSessions = new Map())
const autoJoin = global.radiocallAutoJoin || (global.radiocallAutoJoin = new Set())
const autoJoinOff = global.radiocallAutoJoinOff || (global.radiocallAutoJoinOff = new Set())
const joining = global.radiocallJoining || (global.radiocallJoining = new Set())
const starting = global.radiocallStarting || (global.radiocallStarting = new Map())
const logs = global.radiocallLog || (global.radiocallLog = [])

function log(text) {
	logs.push(`${new Date().toISOString()} ${text}`)
	if (logs.length > 50) logs.shift()
}

async function audioFromQuery(query) {
	const result = await ytmp3(query)
	const url = result?.download?.downloadUrl
	if (typeof url !== 'string' || !/^https?:\/\//.test(url)) throw new Error('Scraper tidak mengembalikan link unduhan.')
	const dl = result.download || {}
	log(`audio ${result.backend || '-'} ${dl.codec || '-'} ${dl.bitrateKbps ? dl.bitrateKbps + 'kbps' : '-'} ${dl.sampleRate ? dl.sampleRate + 'Hz' : '-'} ${dl.channels ? dl.channels + 'ch' : '-'} ${result.video?.title || query}`)
	const res = await axios.get(url, {
		responseType: 'arraybuffer',
		timeout: 90000,
		maxContentLength: MAX_AUDIO_BYTES,
		headers: { 'user-agent': 'Mozilla/5.0', ...(result.download.headers || {}) }
	})
	const buffer = Buffer.from(res.data || [])
	const type = String(res.headers?.['content-type'] || '')
	if (!buffer.length) throw new Error('Link unduhan mengembalikan file kosong.')
	if (/text\/html|application\/json/.test(type)) throw new Error(`Link unduhan bukan audio (${type}).`)
	const title = result.download.title || result.video?.title || query
	const source = await bufferToPcmAudioSource(buffer, result.download.mime || 'audio/mpeg', title, {
		codec: result.download.codec,
		bitrateKbps: result.download.bitrateKbps,
		sampleRate: result.download.sampleRate,
		channels: result.download.channels
	})
	if (source.audio) log(`pcm ${source.audio.codec} ${source.audio.bitrateKbps}kbps ${source.audio.sampleRate}Hz ${source.audio.channels}ch mean=${source.audio.meanDb}dB gain=${source.audio.gainDb > 0 ? '+' : ''}${source.audio.gainDb}dB`)
	return source
}

function notify(session, text) {
	return session.conn?.sendMessage(session.group, { text }).catch(() => {})
}

function queueText(session) {
	const lines = [`📻 *RADIOCALL*`, `▶️ Sekarang: ${session.title || '(belum ada lagu)'}`]
	if (session.queue.length) {
		lines.push('📋 Antrean:')
		session.queue.forEach((item, i) => lines.push(`${i + 1}. ${item.prepared?.label || item.query}`))
	} else lines.push('📋 Antrean kosong sayang, request pakai radiocall <judul>')
	return lines.join('\n')
}

function armIdle(session) {
	clearTimeout(session.idleTimer)
	if (session.playing || session.queue.length) return
	session.idleTimer = setTimeout(async () => {
		if (sessions.get(session.group) !== session || session.playing || session.queue.length) return
		sessions.delete(session.group)
		log(`idle-leave ${session.group}`)
		await notify(session, '📻 Antrean kosong 15 menit, bot keluar voice chat dulu ya sayang')
		try { stopCallAudio(session.call) } catch {}
		await session.call.hangup().catch(() => {})
	}, IDLE_LEAVE_MS)
	session.idleTimer.unref?.()
}

function prefetch(session) {
	const item = session.queue[0]
	if (!item || item.prepared || item.preparing || item.error) return
	item.preparing = audioFromQuery(item.query)
		.then(source => { item.prepared = source })
		.catch(err => { item.error = err })
}

async function playNext(session) {
	if (session.playing || sessions.get(session.group) !== session) return
	const item = session.queue.shift()
	if (!item) {
		session.title = ''
		armIdle(session)
		return
	}
	session.playing = true
	clearTimeout(session.idleTimer)
	try {
		if (item.preparing) await item.preparing
		if (item.error) throw item.error
		const source = item.prepared || await audioFromQuery(item.query)
		if (sessions.get(session.group) !== session) {
			if (source.cleanup) await source.cleanup().catch(() => {})
			return
		}
		session.source = source
		await waitForCallActive(session.call, WAIT_ACTIVE_MS)
		try { stopCallAudio(session.call) } catch {}
		let settled = false
		const advance = (err) => {
			if (settled) return
			settled = true
			session.playing = false
			session.source = null
			if (err) {
				log(`audio berhenti ${err?.message || err}`)
				notify(session, `Audio berhenti: ${err?.message || err}`)
			} else log(`selesai ${session.group} ${source.label}`)
			playNext(session)
		}
		playAudioOnCall(session.call, source, err => advance(err), () => advance(null))
		session.title = source.label
		log(`play ${session.group} ${source.label}`)
		await notify(session, `📻 Memutar di voice chat: ${source.label}${session.queue.length ? `\n📋 Antrean berikutnya: ${session.queue.length} lagu` : ''}`)
		prefetch(session)
	} catch (err) {
		session.playing = false
		session.source = null
		log(`play gagal ${item.query}: ${err?.message || err}`)
		await notify(session, `❌ Gagal memutar "${item.query}": ${err?.message || err}${session.queue.length ? '\nLanjut lagu berikutnya sayang' : ''}`)
		playNext(session)
	}
}

function enqueue(session, query, prepared) {
	if (session.queue.length >= MAX_QUEUE) return -1
	session.queue.push({ query, prepared: prepared || null, preparing: null, error: null })
	const pos = session.queue.length
	clearTimeout(session.idleTimer)
	if (session.playing) prefetch(session)
	else playNext(session)
	return pos
}

async function clearQueue(session) {
	const items = session.queue.splice(0)
	for (const item of items) {
		if (item.preparing) await item.preparing.catch(() => {})
		if (item.prepared?.cleanup) await item.prepared.cleanup().catch(() => {})
	}
}

function track(group, call, conn) {
	if (!group || !call) return sessions.get(group)
	const existing = sessions.get(group)
	if (existing?.call === call) {
		if (conn) existing.conn = conn
		return existing
	}
	attachCallLifecycle(call)
	const session = { call, conn, group, at: Date.now(), source: null, title: '', queue: [], playing: false, idleTimer: null }
	sessions.set(group, session)
	call.on('stateChange', (_, to) => {
		log(`state ${group} ${to.status}${to.endReason ? ` endReason=${JSON.stringify(to.endReason)}` : ''}`)
		if (to.status === CallStatus.Active) armIdle(session)
		if (to.status === CallStatus.Ended && sessions.get(group)?.call === call) {
			sessions.delete(group)
			clearTimeout(session.idleTimer)
			clearQueue(session).catch(() => {})
		}
	})
	return session
}

function drainPending(session, pending) {
	for (const query of pending.splice(0)) enqueue(session, query)
}

async function joinExisting(conn, group, target) {
	const calls = getManager(conn)
	const known = calls.getVoiceChat?.(group)
	let call = await calls.joinVoiceChat?.(group, { waitMs: known ? 5000 : 0 }).catch(() => null)
	if (call) {
		log(`joined-existing ${group} callId=${call.id}`)
		return { call, session: track(group, call, conn), joined: true }
	}
	call = await calls.startVoiceChat([target], { group })
	log(`start ${group} target=${target} callId=${call.id}`)
	return { call, session: track(group, call, conn), joined: false }
}

function getManager(conn) {
	const calls = conn._callManager || (conn._callManager = createCallManager(conn))
	if (!calls._radiocallOn) {
		calls._radiocallOn = true
		calls.on('voiceChatStarted', info => {
			log(`wave ${info.groupJid || '-'} callId=${info.callId || '-'}`)
			if (!info.groupJid || autoJoinOff.has(info.groupJid) || sessions.has(info.groupJid) || joining.has(info.groupJid)) return
			autoJoin.add(info.groupJid)
			joining.add(info.groupJid)
			setTimeout(async () => {
				try {
					if (sessions.has(info.groupJid) || autoJoinOff.has(info.groupJid)) return
					const joined = await joinExisting(conn, info.groupJid, info.creator)
					log(`auto-join ${info.groupJid} joined=${joined.joined} callId=${joined.call.id}`)
					armIdle(joined.session)
				} catch (err) {
					log(`auto-join gagal ${info.groupJid}: ${err?.message || err}`)
				} finally {
					joining.delete(info.groupJid)
				}
			}, 2000).unref?.()
		})
		calls.on('incoming', async incoming => {
			log(`incoming voiceChat=${!!incoming.isVoiceChat} joinable=${!!incoming.joinable} group=${incoming.groupJid || '-'}`)
			if (!incoming.isVoiceChat || !incoming.joinable) return
			if (!incoming.groupJid || autoJoinOff.has(incoming.groupJid) || !autoJoin.has(incoming.groupJid)) return
			if (sessions.has(incoming.groupJid)) return
			try {
				const call = await incoming.accept()
				const session = track(incoming.groupJid, call, conn)
				armIdle(session)
				log(`joined ${incoming.groupJid || '-'} callId=${call.id}`)
			} catch (err) {
				log(`join gagal ${err?.message || err}`)
			}
		})
		calls.on('error', err => log(`error ${err?.message || err}`))
	}
	return calls
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
	if (!m.isGroup) return m.reply('❌ Radiocall cuma bisa di grup sayang')
	let query = (text || '').trim()
	if (/^req\s+/i.test(query)) query = query.replace(/^req\s+/i, '').trim()
	const sub = query.toLowerCase()
	const calls = getManager(conn)
	if (sub === 'log') {
		const lib = globalThis.__baileysVoipVoiceChatLog || []
		const tail = lib.slice(-8).map(e => `${e.event}${e.mode ? ` mode=${e.mode}` : ''}${e.size ? ` size=${e.size}` : ''}${e.dialer ? ` dialer=${e.dialer}` : ''}${e.lightweight ? ` lightweight=${e.lightweight}` : ''}${e.error ? ` error=${e.error}` : ''}${e.endReason ? ` endReason=${JSON.stringify(e.endReason)}` : ''}${e.attrs ? ` attrs=${JSON.stringify(e.attrs).slice(0, 200)}` : ''}${e.kids?.length ? ` kids=${JSON.stringify(e.kids).slice(0, 200)}` : ''}`)
		return m.reply(['📻 *RADIOCALL LOG*', ...logs.slice(-15), ...tail].join('\n') || 'Log kosong')
	}
	if (sub === 'stop' || sub === 'off') {
		autoJoin.delete(m.chat)
		autoJoinOff.add(m.chat)
		const session = sessions.get(m.chat)
		sessions.delete(m.chat)
		if (session) {
			clearTimeout(session.idleTimer)
			await clearQueue(session)
			try { stopCallAudio(session.call) } catch {}
			await session.call.hangup().catch(() => {})
		}
		log(`stop ${m.chat}`)
		return m.reply(session ? '📻 Radiocall dimatikan, antrean dibersihkan sayang' : '📻 Auto-join radiocall dimatikan sayang')
	}
	const existing = sessions.get(m.chat)
	if (existing) existing.conn = conn
	if (sub === 'queue' || sub === 'list' || sub === 'antrean') {
		return m.reply(existing ? queueText(existing) : '📻 Belum ada radiocall jalan sayang, mulai pakai radiocall <judul>')
	}
	if (sub === 'skip' || sub === 'next') {
		if (!existing?.playing) return m.reply('📻 Tidak ada lagu yang lagi diputar sayang')
		const skipped = existing.title
		try { stopCallAudio(existing.call) } catch {}
		try { startCallSilenceKeepalive(existing.call) } catch {}
		existing.playing = false
		existing.source = null
		existing.title = ''
		log(`skip ${m.chat} ${skipped}`)
		await m.reply(`⏭️ Skip: ${skipped}${existing.queue.length ? '' : '\nAntrean kosong sayang'}`)
		playNext(existing)
		return
	}
	if (sub === 'clear') {
		if (!existing) return m.reply('📻 Belum ada radiocall jalan sayang')
		await clearQueue(existing)
		armIdle(existing)
		return m.reply('📻 Antrean dibersihkan sayang, lagu sekarang tetap jalan')
	}
	if (sub === 'join' || sub === 'on') {
		autoJoin.add(m.chat)
		autoJoinOff.delete(m.chat)
		if (existing) return m.reply(`📻 Bot sudah di voice chat sayang${existing.title ? `, lagi muter: ${existing.title}` : ''}`)
		try {
			const joined = await joinExisting(conn, m.chat, m.mentionedJid?.[0] || m.sender)
			armIdle(joined.session)
			return m.reply(joined.joined ? '📻 Bot masuk voice chat yang sudah jalan sayang, request lagu pakai radiocall <judul>' : '📻 Voice chat dimulai sayang, join dari banner voice chat di grup ya')
		} catch (err) {
			log(`join gagal ${err?.message || err}`)
			return m.reply(`❌ Bot gagal masuk voice chat: ${err?.message || err}\nCek ${usedPrefix}${command} log`)
		}
	}
	if (existing && !query) return m.reply(`${queueText(existing)}\nRequest: ${usedPrefix}${command} <judul> • Skip: ${usedPrefix}${command} skip • Matiin: ${usedPrefix}${command} stop`)
	if (existing && query) {
		const wasPlaying = existing.playing
		const pos = enqueue(existing, query)
		if (pos < 0) return m.reply(`❌ Antrean penuh sayang, maks ${MAX_QUEUE} lagu`)
		if (wasPlaying) return m.reply(`📋 Masuk antrean posisi ${pos} sayang: ${query}\n▶️ Sekarang: ${existing.title || 'lagi disiapkan'}`)
		return m.reply(`Mencari "${query}"...`)
	}
	const pendingStart = starting.get(m.chat)
	if (pendingStart) {
		if (!query) return m.reply('📻 Voice chat lagi disiapkan sayang, tunggu sebentar ya')
		pendingStart.push(query)
		log(`antre-start ${m.chat} ${query}`)
		return m.reply(`📋 Masuk antrean posisi ${pendingStart.length + 1} sayang: ${query}\n▶️ Lagu pertama lagi disiapkan`)
	}
	autoJoin.add(m.chat)
	autoJoinOff.delete(m.chat)
	const target = m.mentionedJid?.[0] || m.sender
	let prepared
	const pending = []
	starting.set(m.chat, pending)
	try {
		const known = calls.getVoiceChat?.(m.chat)
		if (known) {
			const joined = await joinExisting(conn, m.chat, target)
			if (!query) {
				drainPending(joined.session, pending)
				armIdle(joined.session)
				return m.reply(joined.joined ? '📻 Bot masuk voice chat yang sudah jalan sayang, request lagu pakai radiocall <judul>' : '📻 Voice chat dimulai sayang, join dari banner voice chat di grup ya')
			}
			await m.reply(`Mencari "${query}"...`)
			enqueue(joined.session, query)
			drainPending(joined.session, pending)
			return
		}
		if (query) {
			await m.reply(`Mencari "${query}"...`)
			prepared = await audioFromQuery(query)
		}
		const call = await calls.startVoiceChat([target], { group: m.chat })
		const session = track(m.chat, call, conn)
		log(`start ${m.chat} target=${target} callId=${call.id}`)
		if (!query) {
			drainPending(session, pending)
			armIdle(session)
			return m.reply('📻 Voice chat dimulai sayang, join dari banner voice chat di grup ya')
		}
		enqueue(session, query, prepared)
		prepared = null
		drainPending(session, pending)
	} catch (err) {
		if (prepared?.cleanup) await prepared.cleanup().catch(() => {})
		log(`start gagal ${err?.message || err}`)
		if (pending.length) await conn.sendMessage(m.chat, { text: `❌ Antrean ikut gagal sayang: ${pending.join(', ')}` }).catch(() => {})
		return m.reply(`❌ Radiocall gagal: ${err?.message || err}\nCek ${usedPrefix}${command} log`)
	} finally {
		starting.delete(m.chat)
	}
}

handler.all = async function () {
	try { getManager(this) } catch {}
}

handler.help = ['radiocall <judul>', 'radiocall join', 'radiocall queue', 'radiocall skip', 'radiocall clear', 'radiocall stop', 'radiocall log']
handler.tags = ['owner']
handler.command = /^(radiocall|voicechat|vc)$/i
handler.owner = true
handler.group = true

export default handler
