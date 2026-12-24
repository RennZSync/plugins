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

function loopText(session) {
	return session.loop === 'queue' ? 'playlist 🔁' : session.loop === 'song' ? 'lagu ini 🔂' : 'mati'
}

function queueText(session) {
	const lines = [`📻 *RADIOCALL*`, `▶️ Sekarang: ${session.title || '(belum ada lagu)'}`, `🔁 Loop: ${loopText(session)}`]
	if (session.queue.length) {
		lines.push('📋 Antrean:')
		session.queue.forEach((item, i) => lines.push(`${i + 1}. ${item.prepared?.label || item.query}`))
	} else lines.push('📋 Antrean kosong sayang, request pakai radiocall <judul>')
	return lines.join('\n')
}

function armIdle(session) {
	clearTimeout(session.idleTimer)
	if (session.loop && session.loop !== 'off') return
	if (session.playing || session.queue.length) return
	session.idleTimer = setTimeout(async () => {
		if (sessions.get(session.group) !== session || session.playing || session.queue.length || (session.loop && session.loop !== 'off')) return
		session.manualStop = true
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

function makeItem(query, prepared) {
	return { query, prepared: prepared || null, preparing: null, error: null }
}

async function dropLoopItem(session) {
	const item = session.loopItem
	session.loopItem = null
	if (!item) return
	if (item.preparing) await item.preparing.catch(() => {})
	if (item.prepared?.cleanup) await item.prepared.cleanup().catch(() => {})
}

function armLoopSong(session) {
	if (session.loop !== 'song' || !session.playing || !session.current || session.loopItem) return
	const item = makeItem(session.current.query)
	session.loopItem = item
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
	session.current = item
	const gen = session.gen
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
			if (settled || session.gen !== gen) return
			settled = true
			session.playing = false
			session.source = null
			session.current = null
			if (err) {
				log(`audio berhenti ${err?.message || err}`)
				notify(session, `Audio berhenti: ${err?.message || err}`)
				dropLoopItem(session).catch(() => {})
			} else {
				log(`selesai ${session.group} ${source.label}`)
				if (session.loop === 'song') {
					const again = session.loopItem && !session.loopItem.error ? session.loopItem : makeItem(item.query)
					session.loopItem = null
					session.queue.unshift(again)
					log(`loop-song ${session.group} ${item.query}`)
				} else if (session.loop === 'queue') {
					if (session.queue.length < MAX_QUEUE) session.queue.push(makeItem(item.query))
					log(`loop-queue ${session.group} ${item.query} antrean=${session.queue.length}`)
				}
			}
			playNext(session)
		}
		playAudioOnCall(session.call, source, err => advance(err), () => advance(null))
		session.title = source.label
		armLoopSong(session)
		log(`play ${session.group} ${source.label}`)
		await notify(session, `📻 Memutar di voice chat: ${source.label}${session.queue.length ? `\n📋 Antrean berikutnya: ${session.queue.length} lagu` : ''}`)
		prefetch(session)
	} catch (err) {
		session.playing = false
		session.source = null
		session.current = null
		dropLoopItem(session).catch(() => {})
		log(`play gagal ${item.query}: ${err?.message || err}`)
		await notify(session, `❌ Gagal memutar "${item.query}": ${err?.message || err}${session.queue.length ? '\nLanjut lagu berikutnya sayang' : ''}`)
		playNext(session)
	}
}

function enqueue(session, query, prepared) {
	if (session.queue.length >= MAX_QUEUE) return -1
	session.queue.push(makeItem(query, prepared))
	const pos = session.queue.length
	clearTimeout(session.idleTimer)
	if (session.playing) prefetch(session)
	else playNext(session)
	return pos
}

async function clearQueue(session) {
	await dropLoopItem(session)
	const items = session.queue.splice(0)
	for (const item of items) {
		if (item.preparing) await item.preparing.catch(() => {})
		if (item.prepared?.cleanup) await item.prepared.cleanup().catch(() => {})
	}
}

function track(group, call, conn, reuse) {
	if (!group || !call) return sessions.get(group)
	const existing = sessions.get(group)
	if (existing?.call === call) {
		if (conn) existing.conn = conn
		return existing
	}
	attachCallLifecycle(call)
	const session = reuse || { call, conn, group, at: Date.now(), source: null, title: '', queue: [], playing: false, idleTimer: null, loop: 'off', current: null, loopItem: null, gen: 0, rejoins: 0, lastEndAt: 0, manualStop: false, target: null }
	session.call = call
	if (conn) session.conn = conn
	sessions.set(group, session)
	call.on('stateChange', (_, to) => {
		log(`state ${group} ${to.status}${to.endReason ? ` endReason=${JSON.stringify(to.endReason)}` : ''}`)
		if (to.status === CallStatus.Active) armIdle(session)
		if (to.status === CallStatus.Ended && sessions.get(group) === session && session.call === call) {
			const mauLanjut = !session.manualStop && !autoJoinOff.has(group)
				&& (session.loop !== 'off' || session.queue.length || session.current)
			if (Date.now() - (session.lastEndAt || 0) > 5 * 60 * 1000) session.rejoins = 0
			session.lastEndAt = Date.now()
			if (mauLanjut && (session.rejoins || 0) < 3) {
				session.rejoins = (session.rejoins || 0) + 1
				session.gen++
				if (session.current) session.queue.unshift(makeItem(session.current.query))
				session.playing = false
				session.current = null
				session.source = null
				session.title = ''
				log(`rejoin ${group} percobaan=${session.rejoins} antrean=${session.queue.length} loop=${session.loop}`)
				notify(session, '📻 Voice chat-nya putus di tengah sayang, bot masuk lagi ya, playlist lanjut')
				setTimeout(async () => {
					if (sessions.get(group) !== session || session.manualStop) return
					try {
						const joined = await joinExisting(session.conn, group, session.target, session)
						log(`rejoin-ok ${group} joined=${joined.joined} callId=${joined.call.id}`)
						playNext(session)
					} catch (err) {
						log(`rejoin gagal ${group}: ${err?.message || err}`)
						session.loop = 'off'
						sessions.delete(group)
						clearTimeout(session.idleTimer)
						clearQueue(session).catch(() => {})
					}
				}, 3000).unref?.()
				return
			}
			session.loop = 'off'
			sessions.delete(group)
			clearTimeout(session.idleTimer)
			clearQueue(session).catch(() => {})
		}
	})
	return session
}

function drainPending(session, pending) {
	if (pending.loop) session.loop = pending.loop
	for (const query of pending.splice(0)) enqueue(session, query)
}

async function joinExisting(conn, group, target, reuse) {
	const calls = getManager(conn)
	const known = calls.getVoiceChat?.(group)
	let call = await calls.joinVoiceChat?.(group, { waitMs: known ? 5000 : 0 }).catch(() => null)
	if (call) {
		log(`joined-existing ${group} callId=${call.id}`)
		const session = track(group, call, conn, reuse)
		if (target) session.target = target
		return { call, session, joined: true }
	}
	call = await calls.startVoiceChat([target], { group })
	log(`start ${group} target=${target} callId=${call.id}`)
	const session = track(group, call, conn, reuse)
	if (target) session.target = target
	return { call, session, joined: false }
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
			session.manualStop = true
			session.loop = 'off'
			session.gen++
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
	let playlistTitles = null
	if (/^playlist\b/i.test(query)) {
		playlistTitles = query.replace(/^playlist\b/i, '').split('|').map(t => t.trim()).filter(Boolean).slice(0, MAX_QUEUE)
		if (!playlistTitles.length) return m.reply(existing ? queueText(existing) : `📻 Playlist-nya gini sayang: ${usedPrefix}${command} playlist judul1 | judul2 | judul3`)
	}
	if (/^loop\b/i.test(query)) {
		if (!existing) return m.reply(`📻 Belum ada radiocall jalan sayang, mulai pakai ${usedPrefix}${command} playlist judul1 | judul2`)
		const arg = query.replace(/^loop\b/i, '').trim().toLowerCase()
		if (!arg) existing.loop = existing.loop === 'off' ? 'queue' : 'off'
		else if (['on', 'queue', 'playlist', 'antrean'].includes(arg)) existing.loop = 'queue'
		else if (['song', 'lagu', 'satu'].includes(arg)) existing.loop = 'song'
		else if (['off', 'mati', 'stop'].includes(arg)) existing.loop = 'off'
		else return m.reply(`📻 Loop-nya pilih sayang: ${usedPrefix}${command} loop on | song | off`)
		if (existing.loop === 'song') armLoopSong(existing)
		else await dropLoopItem(existing)
		if (existing.loop === 'off') armIdle(existing)
		else clearTimeout(existing.idleTimer)
		log(`loop ${m.chat} ${existing.loop}`)
		return m.reply(existing.loop === 'off' ? '🔁 Loop dimatikan sayang' : existing.loop === 'song' ? '🔂 Loop lagu ini nyala sayang, diulang terus sampai kamu skip/stop' : '🔁 Loop playlist nyala sayang, antrean muter terus, tinggal bobok')
	}
	if (playlistTitles && existing) {
		existing.loop = 'queue'
		await dropLoopItem(existing)
		clearTimeout(existing.idleTimer)
		let masuk = 0
		for (const title of playlistTitles) if (enqueue(existing, title) > 0) masuk++
		log(`playlist ${m.chat} masuk=${masuk}`)
		return m.reply(`🔁 Playlist loop nyala sayang, ${masuk} lagu masuk antrean:\n${playlistTitles.slice(0, masuk).map((t, i) => `${i + 1}. ${t}`).join('\n')}\nMuter terus sampai ${usedPrefix}${command} stop, tinggal bobok`)
	}
	if (sub === 'queue' || sub === 'list' || sub === 'antrean') {
		return m.reply(existing ? queueText(existing) : '📻 Belum ada radiocall jalan sayang, mulai pakai radiocall <judul>')
	}
	if (sub === 'skip' || sub === 'next') {
		if (!existing?.playing) return m.reply('📻 Tidak ada lagu yang lagi diputar sayang')
		const skipped = existing.title
		const skippedItem = existing.current
		existing.gen++
		try { stopCallAudio(existing.call) } catch {}
		try { startCallSilenceKeepalive(existing.call) } catch {}
		existing.playing = false
		existing.source = null
		existing.current = null
		existing.title = ''
		if (existing.loop === 'queue' && skippedItem && existing.queue.length < MAX_QUEUE) existing.queue.push(makeItem(skippedItem.query))
		if (existing.loop === 'song') await dropLoopItem(existing)
		log(`skip ${m.chat} ${skipped}`)
		await m.reply(`⏭️ Skip: ${skipped}${existing.queue.length ? '' : '\nAntrean kosong sayang'}`)
		playNext(existing)
		return
	}
	if (sub === 'clear') {
		if (!existing) return m.reply('📻 Belum ada radiocall jalan sayang')
		existing.loop = 'off'
		await clearQueue(existing)
		armIdle(existing)
		return m.reply('📻 Antrean dibersihkan, loop dimatikan sayang, lagu sekarang tetap jalan')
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
		if (playlistTitles) {
			pendingStart.loop = 'queue'
			for (const title of playlistTitles) pendingStart.push(title)
			log(`antre-start playlist ${m.chat} ${playlistTitles.length} lagu`)
			return m.reply(`🔁 Playlist loop masuk antrean sayang, ${playlistTitles.length} lagu:\n${playlistTitles.map((t, i) => `${i + 1}. ${t}`).join('\n')}`)
		}
		if (!query) return m.reply('📻 Voice chat lagi disiapkan sayang, tunggu sebentar ya')
		pendingStart.push(query)
		log(`antre-start ${m.chat} ${query}`)
		return m.reply(`📋 Masuk antrean posisi ${pendingStart.length + 1} sayang: ${query}\n▶️ Lagu pertama lagi disiapkan`)
	}
	autoJoin.add(m.chat)
	autoJoinOff.delete(m.chat)
	const extraTitles = playlistTitles ? playlistTitles.slice(1) : []
	if (playlistTitles) query = playlistTitles[0]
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
			if (playlistTitles) {
				joined.session.loop = 'queue'
				await m.reply(`🔁 Playlist loop nyala sayang, ${playlistTitles.length} lagu muter terus, tinggal bobok`)
			} else await m.reply(`Mencari "${query}"...`)
			enqueue(joined.session, query)
			for (const title of extraTitles) enqueue(joined.session, title)
			drainPending(joined.session, pending)
			return
		}
		if (query) {
			await m.reply(`Mencari "${query}"...`)
			prepared = await audioFromQuery(query)
		}
		const call = await calls.startVoiceChat([target], { group: m.chat })
		const session = track(m.chat, call, conn)
		if (playlistTitles) session.loop = 'queue'
		log(`start ${m.chat} target=${target} callId=${call.id}`)
		if (!query) {
			drainPending(session, pending)
			armIdle(session)
			return m.reply('📻 Voice chat dimulai sayang, join dari banner voice chat di grup ya')
		}
		enqueue(session, query, prepared)
		prepared = null
		for (const title of extraTitles) enqueue(session, title)
		drainPending(session, pending)
		if (playlistTitles) await m.reply(`🔁 Playlist loop nyala sayang, ${playlistTitles.length} lagu muter terus, tinggal bobok`)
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

handler.help = ['radiocall <judul>', 'radiocall playlist judul1 | judul2', 'radiocall loop on|song|off', 'radiocall join', 'radiocall queue', 'radiocall skip', 'radiocall clear', 'radiocall stop', 'radiocall log']
handler.tags = ['owner']
handler.command = /^(radiocall|voicechat|vc)$/i
handler.owner = true
handler.group = true

export default handler
