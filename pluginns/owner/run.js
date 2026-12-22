import { downloadContentFromMessage } from 'baileys';

function unwrap(content) {
	if (!content || typeof content !== 'object') return content;
	if (content.ephemeralMessage?.message) return unwrap(content.ephemeralMessage.message);
	if (content.viewOnceMessage?.message) return unwrap(content.viewOnceMessage.message);
	if (content.viewOnceMessageV2?.message) return unwrap(content.viewOnceMessageV2.message);
	if (content.viewOnceMessageV2Extension?.message) return unwrap(content.viewOnceMessageV2Extension.message);
	if (content.documentWithCaptionMessage?.message) return unwrap(content.documentWithCaptionMessage.message);
	return content;
}

function cleanCode(code) {
	let text = String(code || '').trim();
	const fence = text.match(/^```(?:js|javascript)?\s*\n?([\s\S]*?)\n?```$/i);
	if (fence) text = fence[1].trim();
	return text.replace(/^=>\s*/, '').trim();
}

let handler = async (m, { conn, text }) => {
	let code = cleanCode(text);
	if (!code) {
		const rawQuoted = m.quoted?.message || m.msg?.contextInfo?.quotedMessage || m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
		const unwrapped = unwrap(rawQuoted);
		const docMsg = unwrapped?.documentMessage;
		if (docMsg) {
			const fileName = docMsg.fileName || '';
			if (!fileName.endsWith('.js') && docMsg.mimetype !== 'text/javascript' && docMsg.mimetype !== 'application/javascript') {
				return m.reply('❌ Hanya file berformat .js yang bisa dijalankan!');
			}
			try {
				const stream = await downloadContentFromMessage(docMsg, 'document');
				const chunks = [];
				for await (const chunk of stream) chunks.push(chunk);
				code = cleanCode(Buffer.concat(chunks).toString('utf-8'));
			} catch (err) {
				return m.reply(`❌ Gagal membaca file:\n\`\`\`${err?.stack || err?.message || err}\`\`\``);
			}
		} else {
			code = cleanCode(m.quoted?.text || m.quoted?.body || unwrapped?.conversation || unwrapped?.extendedTextMessage?.text || unwrapped?.imageMessage?.caption || unwrapped?.videoMessage?.caption || '');
		}
	}
	if (!code) return m.reply('❌ Reply pesan teks exec atau file .js, atau tulis .run <kode>');
	const msg = { ...m, text: `=> ${code}`, body: `=> ${code}` };
	await conn.ev.emit('messages.upsert', { messages: [msg], type: 'notify' });
};

handler.command = ['run', 'execfile'];
handler.help = ['run (reply teks/file .js)'];
handler.tags = ['owner'];
handler.owner = true;

export default handler;
