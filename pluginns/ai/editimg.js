import { editImage } from '../../lib/scraper/qwenedit.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
  try {
    let q = m.quoted ? m.quoted : m
    let mime = (q.msg || q).mimetype || q.mediaType || ''
    let prompt = (text || '').trim()
    if (!prompt) prompt = 'Edit karakter ini jadi tersenyum'

    let imageInput = null
    if (/image/.test(mime)) {
      let media = await q.download()
      if (!media) throw 'Gagal mengunduh media!'
      imageInput = media
    } else {
      let urlMatch = (text || '').match(/https?:\/\/\S+/)
      if (urlMatch) {
        imageInput = urlMatch[0]
        prompt = text.replace(imageInput, '').trim() || prompt
      }
    }

    if (!imageInput) {
      throw `Kirim / reply foto yang mau diedit dengan caption:\n` +
            `${usedPrefix + command} <prompt>\n\n` +
            `Contoh:\n${usedPrefix + command} Edit karakter ini jadi tersenyum`
    }

    await m.react("🕒");

    let res = await editImage({ image: imageInput, prompt })

    if (!res.status) throw res.msg || 'Gagal mengedit foto!'

    let buffer = res.buffer || null
    if (!buffer && res.url) {
      let axios = (await import('axios')).default
      let dl = await axios.get(res.url, { responseType: 'arraybuffer' })
      buffer = Buffer.from(dl.data)
    }
    if (!buffer) throw 'Gagal mengambil hasil edit!'

    await conn.sendFile(
      m.chat,
      buffer,
      'edit.jpg',
      ``,
      m
    )
  } catch (e) {
    console.error(e)
    m.reply(typeof e === 'string' ? e : (e?.message || 'Terjadi error, coba lagi nanti.'))
  }
}

handler.help = ['editimg']
handler.example = "instruksi"
handler.media = "reply/kirim gambar"
handler.tags = ['ai']
handler.command = /^editimg$/i
handler.premium = true

export default handler
