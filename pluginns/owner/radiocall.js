import axios from 'axios'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import ytmp3 from '../../lib/scraper/play.js'
import { createCallManager, CallStatus } from 'baileys/voip'
import { attachCallLifecycle, bufferToPcmAudioSource, playAudioOnCall, stopCallAudio, waitForCallActive } from 'baileys/voip-audio'

if (!process.env.FFMPEG_PATH) process.env.FFMPEG_PATH = ffmpeg.path

const WAIT_ACTIVE_MS = 90000
const MAX_AUDIO_BYTES = 40 * 1024 * 1024
const sessions = global.radiocallSessions || (global.radiocallSessions = new Map())
const autoJoin = global.radiocallAutoJoin || (global.radiocallAutoJoin = new Set())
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

async function play(m, session, query, prepared) {
	if (!prepared) await m.reply(`Mencari "${query}"...`)
	const source = prepared || await audioFromQuery(query)
	session.source = source
	await m.reply(`Audio siap: ${source.label}\nMenunggu voice chat aktif, join dari banner ya sayang`)
	await waitForCallActive(session.call, WAIT_ACTIVE_MS)
	try { stopCallAudio(session.call) } catch {}
	playAudioOnCall(session.call, source, err => {
		log(`audio berhenti ${err?.message || err}`)
		m.reply(`Audio berhenti: ${err?.message || err}`).catch(() => {})
	})
	session.source = null
	session.title = source.label
	log(`play ${m.chat} ${source.label}`)
	return m.reply(`📻 Memutar di voice chat: ${source.label}`)
}

function getManager(conn) {
	const calls = conn._callManager || (conn._callManager = createCallManager(conn))
	if (!calls._radiocallOn) {
		calls._radiocallOn = true
		calls.on('voiceChatStarted', info => {
			log(`wave ${info.groupJid || '-'} callId=${info.callId || '-'}`)
			if (info.groupJid) autoJoin.add(info.groupJid)
		})
		calls.on('incoming', async incoming => {
			log(`incoming voiceChat=${!!incoming.isVoiceChat} joinable=${!!incoming.joinable} group=${incoming.groupJid || '-'}`)
			if (!incoming.isVoiceChat || !incoming.joinable) return
			if (incoming.groupJid && !autoJoin.has(incoming.groupJid)) return
			try {
				const call = await incoming.accept()
				track(incoming.groupJid, call)
				log(`joined ${incoming.groupJid || '-'} callId=${call.id}`)
			} catch (err) {
				log(`join gagal ${err?.message || err}`)
			}
		})
		calls.on('error', err => log(`error ${err?.message || err}`))
	}
	return calls
}

function track(group, call) {
	if (!group || !call) return sessions.get(group)
	attachCallLifecycle(call)
	const session = { call, at: Date.now(), source: null, title: '' }
	sessions.set(group, session)
	call.on('stateChange', (_, to) => {
		log(`state ${group} ${to.status}${to.endReason ? ` endReason=${JSON.stringify(to.endReason)}` : ''}`)
		if (to.status === CallStatus.Ended && sessions.get(group)?.call === call) sessions.delete(group)
	})
	return session
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
	if (!m.isGroup) return m.reply('❌ Radiocall cuma bisa di grup sayang')
	const query = (text || '').trim()
	const sub = query.toLowerCase()
	const calls = getManager(conn)
	if (sub === 'log') {
		const lib = globalThis.__baileysVoipVoiceChatLog || []
		const tail = lib.slice(-8).map(e => `${e.event}${e.mode ? ` mode=${e.mode}` : ''}${e.size ? ` size=${e.size}` : ''}${e.dialer ? ` dialer=${e.dialer}` : ''}${e.lightweight ? ` lightweight=${e.lightweight}` : ''}${e.error ? ` error=${e.error}` : ''}${e.endReason ? ` endReason=${JSON.stringify(e.endReason)}` : ''}${e.attrs ? ` attrs=${JSON.stringify(e.attrs).slice(0, 200)}` : ''}${e.kids?.length ? ` kids=${JSON.stringify(e.kids).slice(0, 200)}` : ''}`)
		return m.reply(['📻 *RADIOCALL LOG*', ...logs.slice(-15), ...tail].join('\n') || 'Log kosong')
	}
	if (sub === 'stop' || sub === 'off') {
		autoJoin.delete(m.chat)
		const session = sessions.get(m.chat)
		sessions.delete(m.chat)
		if (session?.call) {
			try { stopCallAudio(session.call) } catch {}
			await session.call.hangup().catch(() => {})
		}
		if (session?.source?.cleanup) await session.source.cleanup().catch(() => {})
		log(`stop ${m.chat}`)
		return m.reply(session ? '📻 Radiocall dimatikan sayang' : '📻 Auto-join radiocall dimatikan sayang')
	}
	if (sub === 'join' || sub === 'on') {
		autoJoin.add(m.chat)
		log(`auto-join on ${m.chat}`)
		return m.reply('📻 Auto-join radiocall ON sayang, mulai voice chat swipe terus ping bot dari dalam ya')
	}
	const existing = sessions.get(m.chat)
	if (existing && !query) return m.reply(`📻 Radiocall lagi jalan sayang${existing.title ? `: ${existing.title}` : ''}, ganti lagu pakai ${usedPrefix}${command} <judul>, matiin pakai ${usedPrefix}${command} stop`)
	if (existing && query) {
		try {
			return await play(m, existing, query)
		} catch (err) {
			log(`play gagal ${err?.message || err}`)
			return m.reply(`❌ Radiocall gagal: ${err?.message || err}\nCek ${usedPrefix}${command} log`)
		}
	}
	autoJoin.add(m.chat)
	const target = m.mentionedJid?.[0] || m.sender
	let prepared
	try {
		if (query) {
			await m.reply(`Mencari "${query}"...`)
			prepared = await audioFromQuery(query)
		}
		const call = await calls.startVoiceChat([target], { group: m.chat })
		const session = track(m.chat, call)
		log(`start ${m.chat} target=${target} callId=${call.id}`)
		if (!query) return m.reply('📻 Voice chat dimulai sayang, join dari banner voice chat di grup ya')
		return await play(m, session, query, prepared)
	} catch (err) {
		if (prepared?.cleanup) await prepared.cleanup().catch(() => {})
		log(`start gagal ${err?.message || err}`)
		return m.reply(`❌ Radiocall gagal: ${err?.message || err}\nCek ${usedPrefix}${command} log`)
	}
}

handler.all = async function () {
	try { getManager(this) } catch {}
}

handler.help = ['radiocall <judul>', 'radiocall join', 'radiocall stop', 'radiocall log']
handler.tags = ['owner']
handler.command = /^(radiocall|voicechat|vc)$/i
handler.owner = true
handler.group = true

export default handler
