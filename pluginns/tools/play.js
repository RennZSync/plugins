import {
    ytmp3
} from '../../lib/scraper/play.js'
import fs from 'fs'
import {
    execFile
} from 'child_process'
import {
    promisify
} from 'util'

const run = promisify(execFile)

let handler = async (m, {
    conn,
    text,
    usedPrefix,
    command
}) => {
    if (!text) return m.reply(`Masukan judul lagu!\n\nContoh: ${usedPrefix + command} Semenjana soegi bornean`)

    await m.react('🕒')

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const inputPath = `./tmp/play-${stamp}.mp3`
    const outputPath = `./tmp/play-${stamp}.ogg`

    try {
        const {
            video,
            download
        } = await ytmp3(text)

        await m.react('🎵')

        const [mp3, artwork] = await Promise.all([
            Toolkit.fetchBuffer(download.downloadUrl),
            Toolkit.fetchBuffer(video.thumbnail)
        ])

        fs.mkdirSync('./tmp', {
            recursive: true
        })
        fs.writeFileSync(inputPath, mp3)
        await run('ffmpeg', [
            '-y', '-i', inputPath, '-vn',
            '-c:a', 'libopus', '-b:a', '64k',
            '-ar', '48000', '-ac', '1',
            outputPath
        ])

        await conn.sendMessage(m.chat, {
            song: {
                audio: fs.readFileSync(outputPath),
                artwork,
                title: video.title,
                author: video.author,
                mimetype: 'audio/ogg; codecs=opus',
                ptt: true
            }
        }, {
            quoted: global.fkontakAd || m
        })

        await m.react('✅')
    } catch (e) {
        await m.react('❌')
        return m.reply('Gagal mengambil lagu: ' + e.message)
    } finally {
        for (const file of [inputPath, outputPath]) {
            try {
                if (fs.existsSync(file)) fs.unlinkSync(file)
            } catch {}
        }
    }
}

handler.help = ['play <judul lagu>']
handler.tags = ['download']
handler.command = /^(play|musik)$/i
handler.limit = true
handler.register = false

export default handler
