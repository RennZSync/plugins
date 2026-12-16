import { delay } from 'baileys'

let handler = async (m, { conn, args, text, usedPrefix, command }) => {
	if (!text || !parseInt(args[0])) {
		return
	}

	const [jump, target, dely] = args
	const much = parseInt(jump)
	const sendto = (target == 'here' ? m.chat : target) || m.chat
	const sabar = parseInt(dely) || 500

	for (let i = 0; i < much; i++) {
		await conn.relayMessage(
			sendto,
			{
				protocolMessage: {
					type: 11
				}
			},
			{
				additionalAttributes: {
					expiration: '7776000'
				}
			}
		)

		await delay(sabar)
	}
}

handler.command = /^notify2$/i
handler.help = ['notify2 <jumlah> <?target> <?delay>']
handler.tags = ['owner']
handler.owner = true


export default handler