> const { proto, generateWAMessageFromContent, jidNormalizedUser } = await import('baileys')
const { randomBytes, createHmac, createCipheriv } = await import('node:crypto')
const chatId = m.chat
const meta = await conn.groupMetadata(chatId)
const selfJid = jidNormalizedUser(meta.addressingMode === 'lid' && conn.user.lid ? conn.user.lid : conn.user.id)
const encryptAddon = ({ messageSecret, stanzaId, parentSender, modSender, modType, payload, iv }) => {
    const sign = Buffer.concat([Buffer.from(stanzaId), Buffer.from(parentSender), Buffer.from(modSender), Buffer.from(modType), Buffer.from([1])])
    const key0 = createHmac('sha256', Buffer.alloc(32)).update(messageSecret).digest()
    const key = createHmac('sha256', key0).update(sign).digest()
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const enc = Buffer.concat([cipher.update(payload), cipher.final()])
    return Buffer.concat([enc, cipher.getAuthTag()])
}
const parentSecret = randomBytes(32)
const parentMsg = generateWAMessageFromContent(chatId, { messageContextInfo: { messageSecret: parentSecret }, conversation: 'YOOO' }, { userJid: conn.user.id })
await conn.relayMessage(chatId, parentMsg.message, { messageId: parentMsg.key.id })
const targetMessageKey = { remoteJid: chatId, fromMe: true, id: parentMsg.key.id, participant: selfJid }
const commentPayload = proto.Message.CommentMessage.encode({ message: { conversation: 'encCommentMessage' }, targetMessageKey }).finish()
const encIv = randomBytes(12)
const encPayload = encryptAddon({ messageSecret: parentSecret, stanzaId: parentMsg.key.id, parentSender: selfJid, modSender: selfJid, modType: 'Enc Comment', payload: commentPayload, iv: encIv })
const commentMsg = generateWAMessageFromContent(chatId, { messageContextInfo: { messageSecret: randomBytes(32) }, encCommentMessage: { targetMessageKey, encPayload, encIv } }, { userJid: conn.user.id })
await conn.relayMessage(chatId, commentMsg.message, { messageId: commentMsg.key.id })
return { mode: meta.addressingMode, selfJid, parent: parentMsg.key.id, comment: commentMsg.key.id }
