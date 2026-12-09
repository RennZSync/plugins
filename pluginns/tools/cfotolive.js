/*
 plugin cfotolive 
 by RennZSync 
 bisa di simpan sebagai fotolive
 */
 
import {
  downloadContentFromMessage,
  prepareWAMessageMedia,
  generateWAMessageFromContent
} from 'baileys'
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

const MAX_VIDEO_MB = 30

const run = (cmd, args) => new Promise((resolve, reject) => {
  const p = spawn(cmd, args)
  let out = '', err = ''
  p.stdout.on('data', d => (out += d))
  p.stderr.on('data', d => (err += d))
  p.on('error', reject)
  p.on('close', code => (code === 0 ? resolve(out) : reject(new Error(err.slice(-300)))))
})

const getDuration = async (file, fallback = 0) => {
  try {
    const out = await run('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', file
    ])
    const d = parseFloat(out)
    return isNaN(d) ? fallback : d
  } catch {
    return fallback
  }
}

const VF =
  "scale='if(gt(iw,ih),-2,min(480,iw))':'if(gt(iw,ih),min(480,ih),-2)':flags=lanczos," +
  'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1'

let handler = async (m, { conn, usedPrefix, command }) => {
  const react = (text) =>
    conn.sendMessage(m.chat, { react: { text, key: m.key } }).catch(() => {})

  const q = m.quoted ? m.quoted : m
  const msg = q.msg || q
  const mime = msg.mimetype || q.mediaType || ''
  if (!/video/i.test(mime)) {
    throw `Reply video dengan *${usedPrefix + command}*`
  }

  await react('⏳')

  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const tmp = os.tmpdir()
  const inFile = path.join(tmp, `${id}_in.mp4`)
  const outVideo = path.join(tmp, `${id}_out.mp4`)
  const outImage = path.join(tmp, `${id}_thumb.jpg`)

  try {
    const stream = await downloadContentFromMessage(msg, 'video')
    const chunks = []
    for await (const c of stream) chunks.push(c)
    fs.writeFileSync(inFile, Buffer.concat(chunks))

    await run('ffmpeg', [
      '-y', '-i', inFile,
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', VF,
      '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
      '-preset', 'veryfast', '-crf', '23', '-r', '30',
      '-c:a', 'aac', '-b:a', '64k',
      '-movflags', '+faststart',
      outVideo
    ])

    const videoBuffer = fs.readFileSync(outVideo)
    if (videoBuffer.length > MAX_VIDEO_MB * 1024 * 1024) {
      throw new Error(`Hasil video ${(videoBuffer.length / 1048576).toFixed(1)} MB, terlalu besar (maks ${MAX_VIDEO_MB} MB)`)
    }

    let imageBuffer
    try {
      await run('ffmpeg', ['-y', '-i', outVideo, '-frames:v', '1', '-q:v', '3', outImage])
      imageBuffer = fs.readFileSync(outImage)
    } catch {
      if (msg.jpegThumbnail) imageBuffer = Buffer.from(msg.jpegThumbnail)
      else throw new Error('Gagal mengambil frame dari video')
    }

    const seconds = Math.ceil(await getDuration(outVideo, msg.seconds || 0))

    const image = await prepareWAMessageMedia(
      { image: imageBuffer },
      { upload: conn.waUploadToServer }
    )
    const video = await prepareWAMessageMedia(
      { video: videoBuffer },
      { upload: conn.waUploadToServer }
    )

    const imgMsg = generateWAMessageFromContent(
      m.chat,
      {
        imageMessage: {
          ...image.imageMessage,
          contextInfo: {
            pairedMediaType: 5,
            statusSourceType: 0
          }
        }
      },
      { userJid: conn.user.id, quoted: m }
    )

    await conn.relayMessage(m.chat, imgMsg.message, {
      messageId: imgMsg.key.id
    })

    await conn.relayMessage(
      m.chat,
      {
        videoMessage: {
          ...video.videoMessage,
          seconds,
          contextInfo: {
            pairedMediaType: 6,
            statusSourceType: 0
          }
        },
        messageContextInfo: {
          messageAssociation: {
            associationType: 12,
            parentMessageKey: imgMsg.key
          }
        }
      },
      {}
    )

    await react('✅')
  } catch (e) {
    console.error(e)
    await react('❌')
    await m.reply('Gagal membuat live photo: ' + (e.message || e))
  } finally {
    for (const f of [inFile, outVideo, outImage]) {
      try { fs.unlinkSync(f) } catch {}
    }
  }
}

handler.help = ['cfotolive']
handler.tags = ['tools']
handler.command = /^(cfotolive|clivephoto)$/i

export default handler
