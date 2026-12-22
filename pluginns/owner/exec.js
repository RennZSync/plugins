import syntaxerror from 'syntax-error';
import * as baileys from 'baileys';
import util from 'util';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { createRequire } from 'module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(__dirname);

function isOwnerNumber(m, conn) {
	if (m.fromMe) return true;
	if (typeof conn?.isOwner === 'function' && conn.isOwner(m.sender)) return true;
	const raw = [
		...(Array.isArray(global.owner) ? global.owner : []),
		...(Array.isArray(global.DATA?.owner) ? global.DATA.owner : []),
	];
	const ownerNumbers = raw
		.map((o) => (Array.isArray(o) ? o[0] : o))
		.map((n) => String(n).replace(/\D/g, ''));
	const sender = String(m.sender || '').split('@')[0].split(':')[0];
	return ownerNumbers.includes(sender);
}

async function safeReply(conn, m, text) {
	if (typeof conn.reply === 'function') return conn.reply(m.chat, text, m);
	return conn.sendMessage(m.chat, { text }, { quoted: m });
}

function inspectOutput(value) {
	if (value instanceof Error) return value.stack || value.message;
	if (Buffer.isBuffer(value)) return `<Buffer ${value.length} bytes>`;
	if (typeof value === 'string') return value;
	return util.inspect(value, { depth: null, showHidden: false, colors: false, maxArrayLength: null, maxStringLength: null });
}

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
	return text.replace(/^(?:=>|>)\s*/, '').trim();
}

async function quotedCode(m) {
	const rawQuoted = m.quoted?.message || m.msg?.contextInfo?.quotedMessage || m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
	const unwrapped = unwrap(rawQuoted);
	const docMsg = unwrapped?.documentMessage;
	if (docMsg) {
		const fileName = docMsg.fileName || '';
		if (!fileName.endsWith('.js') && docMsg.mimetype !== 'text/javascript' && docMsg.mimetype !== 'application/javascript') {
			throw new Error('Hanya file berformat .js yang bisa dijalankan!');
		}
		const stream = await baileys.downloadContentFromMessage(docMsg, 'document');
		const chunks = [];
		for await (const chunk of stream) chunks.push(chunk);
		return cleanCode(Buffer.concat(chunks).toString('utf-8'));
	}
	const text = m.quoted?.text || m.quoted?.body || unwrapped?.conversation || unwrapped?.extendedTextMessage?.text || unwrapped?.imageMessage?.caption || unwrapped?.videoMessage?.caption || unwrapped?.documentMessage?.caption || '';
	return cleanCode(text);
}

let handler = async (m, _2) => {
	const conn = _2.conn || _2.sock;
	const sock = conn;
	const client = conn;
	const bot = conn;
	const { groupMetadata, participants, isOwner } = _2;
	const usedPrefix = _2.usedPrefix || '';
	const noPrefix = _2.noPrefix ?? String(m.text || '').replace(usedPrefix, '');
	if (!(isOwner || isOwnerNumber(m, conn))) {
		return safeReply(conn, m, '❎ Command ini cuma buat owner.');
	}
	const isRun = /(?:run|execfile)/i.test(usedPrefix);
	let code = '';
	if (isRun) {
		try {
			code = cleanCode(noPrefix) || await quotedCode(m);
		} catch (e) {
			return safeReply(conn, m, `❌ ${e?.message || e}`);
		}
		if (!code) return safeReply(conn, m, '❌ Reply pesan teks exec atau file .js, atau tulis .run <kode>');
	} else {
		code = String(noPrefix || '').trim();
	}
	const withReturn = isRun || /^=/.test(usedPrefix);
	const oldExp = m.exp * 1;
	let _return;
	let _syntax = '';
	const build = (body) => {
		const f = { exports: {} };
		const exec = new (async () => {}).constructor(
			'print',
			'm',
			'require',
			'conn',
			'sock',
			'client',
			'bot',
			'baileys',
			'groupMetadata',
			'participants',
			'jid',
			'db',
			'plugins',
			'store',
			'module',
			'exports',
			'argument',
			body
		);
		return () => exec.call(
			conn,
			(...args) => {
				console.log(...args);
				const out = args.length === 1 ? inspectOutput(args[0]) : util.format(...args);
				return safeReply(conn, m, out);
			},
			m,
			require,
			conn,
			sock,
			client,
			bot,
			baileys,
			groupMetadata,
			participants || groupMetadata?.participants,
			m.chat,
			global.db,
			global.plugins,
			global.store,
			f,
			f.exports,
			[conn, _2]
		);
	};
	try {
		let run;
		const body = withReturn && !/^return\b/.test(code) ? 'return ' + code : code;
		try {
			run = build(body);
		} catch (e) {
			if (body === code) throw e;
			run = build(code);
		}
		_return = await run();
	} catch (e) {
		const err = syntaxerror(code, 'Execution Function', {
			allowReturnOutsideFunction: true,
			allowAwaitOutsideFunction: true,
			sourceType: 'module',
		});
		if (err) _syntax = '```' + err + '```\n\n';
		_return = e;
	} finally {
		const output = _syntax + String(inspectOutput(_return) ?? 'undefined');
		await safeReply(conn, m, output);
		m.exp = oldExp;
	}
};

handler.help = ['>', '=>', 'run (reply teks/file .js)'];
handler.tags = ['owner'];
handler.customPrefix = /^(?:=> |> |[.!#\/](?:run|execfile)(?:\s+|$))/i;
handler.command = /(?:)/i;
handler.owner = true;

export default handler;
