import { createCallManager, CallStatus } from 'baileys/voip'

const sessions = global.radiocallSessions || (global.radiocallSessions = new Map())
const autoJoin = global.radiocallAutoJoin || (global.radiocallAutoJoin = new Set())
const logs = global.radiocallLog || (global.radiocallLog = [])

function log(text) {
	logs.push(`${new Date().toISOString()} ${text}`)
	if (logs.length > 50) logs.shift()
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
	if (!group || !call) return
	sessions.set(group, { call, at: Date.now() })
	call.on('stateChange', (_, to) => {
		log(`state ${group} ${to.status}`)
		if (to.status === CallStatus.Ended && sessions.get(group)?.call === call) sessions.delete(group)
	})
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
	if (!m.isGroup) return m.reply('❌ Radiocall cuma bisa di grup sayang')
	const sub = (text || '').trim().toLowerCase()
	const calls = getManager(conn)
	if (sub === 'log') {
		const lib = globalThis.__baileysVoipVoiceChatLog || []
		const tail = lib.slice(-8).map(e => `${e.event}${e.dialer ? ` dialer=${e.dialer}` : ''}${e.lightweight ? ` lightweight=${e.lightweight}` : ''}`)
		return m.reply(['📻 *RADIOCALL LOG*', ...logs.slice(-15), ...tail].join('\n') || 'Log kosong')
	}
	if (sub === 'stop' || sub === 'off') {
		autoJoin.delete(m.chat)
		const session = sessions.get(m.chat)
		sessions.delete(m.chat)
		if (session?.call) await session.call.hangup().catch(() => {})
		log(`stop ${m.chat}`)
		return m.reply(session ? '📻 Radiocall dimatikan sayang' : '📻 Auto-join radiocall dimatikan sayang')
	}
	if (sub === 'join' || sub === 'on') {
		autoJoin.add(m.chat)
		log(`auto-join on ${m.chat}`)
		return m.reply('📻 Auto-join radiocall ON sayang, mulai voice chat swipe terus ping bot dari dalam ya')
	}
	if (sessions.has(m.chat)) return m.reply(`📻 Radiocall lagi jalan sayang, matiin pakai ${usedPrefix}${command} stop`)
	autoJoin.add(m.chat)
	const target = m.mentionedJid?.[0] || m.sender
	try {
		const call = await calls.startVoiceChat([target], { group: m.chat })
		track(m.chat, call)
		log(`start ${m.chat} target=${target} callId=${call.id}`)
		return m.reply('📻 Voice chat dimulai sayang, join dari banner voice chat di grup ya')
	} catch (err) {
		log(`start gagal ${err?.message || err}`)
		return m.reply(`❌ Radiocall gagal: ${err?.message || err}\nCek ${usedPrefix}${command} log`)
	}
}

handler.all = async function () {
	try { getManager(this) } catch {}
}

handler.help = ['radiocall', 'radiocall join', 'radiocall stop', 'radiocall log']
handler.tags = ['owner']
handler.command = /^(radiocall|voicechat|vc)$/i
handler.owner = true
handler.group = true

export default handler
