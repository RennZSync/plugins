import axios from 'axios'

const HEAD = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
  'accept-language': 'id-ID,id;q=0.9'
}

const ok = (data) => ({ ok: true, status: 200, data })
const err = (m) => ({ ok: false, status: 500, data: { message: String(m) } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const request = async (config, tries = 3) => {
  for (let i = 1; ; i++) {
    let res

    try {
      res = await axios({ timeout: 20000, headers: HEAD, validateStatus: () => true, ...config })
    } catch (e) {
      if (i >= tries) throw e
      await sleep(i * 1000)
      continue
    }

    if (![429, 502, 503, 504].includes(res.status) || i >= tries) return res

    const wait = Number(res.headers['retry-after']) * 1000 || i * 1500
    if (wait > 10000) return res
    await sleep(wait)
  }
}

const get = async (url, params) => {
  const r = await request({ url, params })
  if (r.status !== 200) return null
  return r.data
}

async function stalkRoblox(input) {
  const username = String(input || '').trim().replace(/^@/, '')
  if (!username) return err('Isi username Roblox')

  const found = await request({
    method: 'post',
    url: 'https://users.roblox.com/v1/usernames/users',
    data: { usernames: [username], excludeBannedUsers: true }
  })
  const hit = found.data && found.data.data && found.data.data[0]
  if (!hit) return err('Username tidak ditemukan')
  const id = hit.id

  const [profile, followers, following, friends, groups, games, inventory, avatar, headshot, presence] =
    await Promise.all([
      get('https://users.roblox.com/v1/users/' + id),
      get('https://friends.roblox.com/v1/users/' + id + '/followers/count'),
      get('https://friends.roblox.com/v1/users/' + id + '/followings/count'),
      get('https://friends.roblox.com/v1/users/' + id + '/friends/count'),
      get('https://groups.roblox.com/v2/users/' + id + '/groups/roles'),
      get('https://games.roblox.com/v2/users/' + id + '/games', { limit: 10 }),
      get('https://inventory.roblox.com/v2/users/' + id + '/inventory', { limit: 10 }),
      get('https://thumbnails.roblox.com/v1/users/avatar', { userIds: id, size: '420x420', format: 'Png' }),
      get('https://thumbnails.roblox.com/v1/users/avatar-headshot', { userIds: id, size: '420x420', format: 'Png' }),
      request({
        method: 'post',
        url: 'https://presence.roblox.com/v1/presence/users',
        data: { userIds: [id] }
      }).then((r) => (r.status === 200 ? r.data : null))
    ])

  if (!profile) return err('Profil tidak ditemukan')

  const thumb = (data) =>
    data && data.data && data.data[0] ? data.data[0].imageUrl : ''

  return ok({
    id: profile.id,
    username: profile.name,
    displayName: profile.displayName,
    description: profile.description || '',
    createdAt: profile.created,
    isBanned: Boolean(profile.isBanned),
    hasVerifiedBadge: Boolean(profile.hasVerifiedBadge),
    followers: followers ? followers.count : 0,
    following: following ? following.count : 0,
    friends: friends ? friends.count : 0,
    avatar: thumb(avatar),
    headshot: thumb(headshot),
    presence: presence && presence.userPresences ? presence.userPresences[0] : null,
    groups: ((groups && groups.data) || []).map((item) => ({
      id: item.group.id,
      name: item.group.name,
      memberCount: item.group.memberCount,
      role: item.role.name,
      rank: item.role.rank
    })),
    games: ((games && games.data) || []).map((game) => ({
      id: game.id,
      name: game.name,
      description: game.description || '',
      creator: game.creator ? game.creator.name : '',
      placeVisits: game.placeVisits || 0,
      createdAt: game.created,
      updatedAt: game.updated
    })),
    inventory: ((inventory && inventory.data) || []).map((item) => ({
      assetId: item.assetId,
      name: item.name,
      assetType: item.assetType
    })),
    url: 'https://www.roblox.com/users/' + id + '/profile'
  })
}

const num = (value) => Number(value || 0).toLocaleString('id-ID')
const clip = (value, max) => {
  const text = String(value ?? '').trim()
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
}
const STATUS = ['Offline', 'Online', 'Sedang bermain', 'Di Roblox Studio']

function profileText(u) {
  const date = u.createdAt ? new Date(u.createdAt).toLocaleDateString('id-ID', { dateStyle: 'long' }) : '-'
  let text = `*[ ROBLOX STALK ]*\n\n` +
    `• Username: ${u.username}\n` +
    `• Nama: ${u.displayName}\n` +
    `• ID: ${u.id}\n` +
    `• Dibuat: ${date}\n` +
    `• Status: ${STATUS[u.presence?.userPresenceType] || '-'}\n` +
    `• Verified: ${u.hasVerifiedBadge ? 'Ya' : 'Tidak'}\n` +
    `• Banned: ${u.isBanned ? 'Ya' : 'Tidak'}\n` +
    `• Friends: ${num(u.friends)}\n` +
    `• Followers: ${num(u.followers)}\n` +
    `• Following: ${num(u.following)}\n` +
    `• Bio: ${clip(u.description || '-', 300)}\n`

  if (u.groups.length) {
    text += `\n*Grup (${u.groups.length})*\n` +
      u.groups.slice(0, 5).map((g) => `• ${clip(g.name, 50)} - ${g.role}`).join('\n') + '\n'
  }
  if (u.games.length) {
    text += `\n*Game*\n` +
      u.games.slice(0, 5).map((g) => `• ${clip(g.name, 50)} (${num(g.placeVisits)} visit)`).join('\n') + '\n'
  }
  return `${text}\n${u.url}`
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  const username = String(text || '').trim()
  if (!username) return m.reply(`Contoh: ${usedPrefix + command} TEMPE415`)

  await m.react('🔎').catch(() => {})
  try {
    const res = await stalkRoblox(username)
    if (!res.ok) {
      await m.react('❌').catch(() => {})
      return m.reply(`❌ ${res.data.message}`)
    }
    const caption = profileText(res.data)
    const image = res.data.avatar || res.data.headshot
    const sent = image
      ? await conn.sendMessage(m.chat, { image: { url: image }, caption }, { quoted: m }).catch(() => null)
      : null
    if (!sent) await m.reply(caption)
    await m.react('✅').catch(() => {})
  } catch (error) {
    console.error('[ROBLOX]', error?.message || error)
    await m.react('❌').catch(() => {})
    await m.reply('❌ Gagal mengambil data Roblox. Coba lagi nanti.')
  }
}

handler.help = ['robloxstalk']
handler.example = 'TEMPE415'
handler.tags = ['search']
handler.command = /^(robloxstalk|rbstalk)$/i
handler.limit = true

export default handler
