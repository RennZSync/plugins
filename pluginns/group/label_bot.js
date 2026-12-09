/* 
 Note: Proto harus yg baru
  By RennZSync & Shiro
 */
import { proto } from 'baileys'

const MAX_LABEL = 30
const INVALID_CHARS = /[^\p{L}\p{N} ]/gu
const ADMIN_FLAG = /(^|\s)--admin(?=\s|$)/gi
const CLEAR_FLAG = /(^|\s)--clear(?=\s|$)/gi

const LABEL_CHANGE_TYPE =
  proto?.Message?.ProtocolMessage?.Type?.GROUP_MEMBER_LABEL_CHANGE ?? 30

const cleanLabel = (s) => s
  .replace(/https?:\/\/\S+/gi, '')
  .replace(INVALID_CHARS, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, MAX_LABEL)
  .trim()

let RennZ = async (m, { conn, text, usedPrefix, command, isBotAdmin }) => {
  const raw = (text || '').trim()
  const p = usedPrefix + command

  if (!raw) {
    return m.reply(
      `*Format Penggunaan:*\n` +
      `\`${p} <teks>\` → set tag\n` +
      `\`${p} <teks> --admin\` → set tag + tanda Admin\n` +
      `\`${p} --admin\` → hanya tanda Admin (tag kosong)\n` +
      `\`${p} hapus\` → hapus tag (eksperimental)\n\n` +
      `Contoh:\n\`${p} Lynna --admin\``
    )
  }

  const wantAdmin = !!raw.match(ADMIN_FLAG)
  const wantClear = !!raw.match(CLEAR_FLAG)
  const rest = raw.replace(ADMIN_FLAG, ' ').replace(CLEAR_FLAG, ' ').trim()
  const isDelete =
    !wantAdmin && (wantClear || /^(hapus|delete|del|off|reset)$/i.test(rest))
  const label = isDelete ? '' : cleanLabel(rest)

  if (!isDelete && !label && !wantAdmin) {
    return m.reply('Tag tidak valid. Pakai huruf/angka saja (maks 30 karakter), tanpa link atau simbol.')
  }

  try {
    const msg = proto.Message.fromObject({
      protocolMessage: {
        type: LABEL_CHANGE_TYPE,
        memberLabel: {
          label,
          labelTimestamp: Math.floor(Date.now() / 1000),
          ...(wantAdmin ? { showAdminBadge: true } : {})
        }
      }
    })
 
    const ml = msg.protocolMessage?.memberLabel
    if (!ml) {
      throw new Error('Proto baileys yang terpasang belum punya field memberLabel.')
    }
    if (wantAdmin && ml.showAdminBadge !== true) {
      throw new Error('Proto yang terpasang belum punya field showAdminBadge.')
    }

    await conn.relayMessage(m.chat, msg, {
      additionalNodes: [{
        tag: 'meta',
        attrs: {
          tag_reason: isDelete ? 'user_delete' : 'user_update',
          appdata: 'member_tag'
        },
        content: undefined
      }]
    })

    await m.react(isDelete ? '🗑️' : '🏷️')

    let reply = 'Sudah'
    if (wantAdmin && isBotAdmin === false) {
      reply += '\n\nCatatan: bot belum jadi admin di grup ini, tanda Admin mungkin tidak tampil.'
    }
    await m.reply(reply)
  } catch (e) {
    console.error(e)
    await m.react('❌')
    m.reply(`Gagal mengubah tag bot: ${e.message}`)
  }
}

RennZ.help = ['label']
RennZ.command = ['label']
RennZ.tags = ['owner']
RennZ.owner = true
RennZ.group = true

export default RennZ
