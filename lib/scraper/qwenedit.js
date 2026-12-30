import https from 'https'
import uploadImage from '../core/uploadImage.js'
import axios from 'axios'
import { HttpsProxyAgent } from 'https-proxy-agent'

const BASE = 'https://prithivmlmods-qwen-image-edit-object-manipulator.hf.space'
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36'

const PROXY_LIST = [
  "45.38.107.97:6014:tlnyyapy:0vlayvll7gjp",
  "64.137.96.74:6641:tlnyyapy:0vlayvll7gjp",
  "198.23.243.226:6361:tlnyyapy:0vlayvll7gjp",
  "38.154.185.97:6370:tlnyyapy:0vlayvll7gjp",
  "84.247.60.125:6095:tlnyyapy:0vlayvll7gjp",
  "191.96.254.138:6185:tlnyyapy:0vlayvll7gjp",
  "198.46.161.42:5092:tlnyyapy:0vlayvll7gjp",
  "64.137.10.153:5803:tlnyyapy:0vlayvll7gjp",
  "104.164.49.38:7693:tlnyyapy:0vlayvll7gjp",
  "23.26.71.145:5628:tlnyyapy:0vlayvll7gjp",
  "45.38.107.97:6014:garbdlmq:cfdzfm5f5k1p",
  "64.137.96.74:6641:garbdlmq:cfdzfm5f5k1p",
  "198.23.243.226:6361:garbdlmq:cfdzfm5f5k1p",
  "38.154.185.97:6370:garbdlmq:cfdzfm5f5k1p",
  "84.247.60.125:6095:garbdlmq:cfdzfm5f5k1p",
  "191.96.254.138:6185:garbdlmq:cfdzfm5f5k1p",
  "198.46.161.42:5092:garbdlmq:cffm5f5k1p",
  "64.137.10.153:5803:garbdlmq:cfdzfm5f5k1p",
  "104.164.49.38:7693:garbdlmq:cfdzfm5f5k1p",
  "23.26.71.145:5628:garbdlmq:cfdzfm5f5k1p",
  "45.38.107.97:6014:fbfecafr:8xvxfyeqey9u",
  "64.137.96.74:6641:fbfecafr:8xvxfyeqey9u",
  "198.23.243.226:6361:fbfecafr:8xvxfyeqey9u",
  "38.154.185.97:6370:fbfecafr:8xvxfyeqey9u",
  "84.247.60.125:6095:fbfecafr:8xvxfyeqey9u",
  "191.96.254.138:6185:fbfecafr:8xvxfyeqey9u",
  "198.46.161.42:5092:fbfecafr:8xvxfyeqey9u",
  "64.137.10.153:5803:fbfecafr:8xvxfyeqey9u",
  "104.164.49.38:7693:fbfecafr:8xvxfyeqey9u",
  "23.26.71.145:5628:fbfecafr:8xvxfyeqey9u",
  "45.38.107.97:6014:nptkhpqp:h54farfbhtyz",
  "64.137.96.74:6641:nptkhpqp:h54farfbhtyz",
  "198.23.243.226:6361:nptkhpqp:h54farfbhtyz",
  "38.154.185.97:6370:nptkhpqp:h54farfbhtyz",
  "84.247.60.125:6095:nptkhpqp:h54farfbhtyz",
  "191.96.254.138:6185:nptkhpqp:h54farfbhtyz",
  "198.46.161.42:5092:nptkhpqp:h54farfbhtyz",
  "64.137.10.153:5803:nptkhpqp:h54farfbhtyz",
  "104.164.49.38:7693:nptkhpqp:h54farfbhtyz",
  "23.26.71.145:5628:nptkhpqp:h54farfbhtyz",
  "31.59.20.176:6754:giuhhvxn:d8fcfdf30xom",
  "45.38.107.97:6014:giuhhvxn:d8fcfdf30xom",
  "64.137.96.74:6641:giuhhvxn:d8fcfdf30xom",
  "198.23.243.226:6361:giuhhvxn:d8fcfdf30xom",
  "38.154.185.97:6370:giuhhvxn:d8fcfdf30xom",
  "84.247.60.125:6095:giuhhvxn:d8fcfdf30xom",
  "142.111.67.146:5611:giuhhvxn:d8fcfdf30xom",
  "191.96.254.138:6185:giuhhvxn:d8fcfdf30xom",
  "31.58.9.4:6077:giuhhvxn:d8fcfdf30xom",
  "198.46.161.42:5092:giuhhvxn:d8fcfdf30xom",
  "31.59.20.176:6754:yuvwfvvf:jzonez82ark8",
  "45.38.107.97:6014:yuvwfvvf:jzonez82ark8",
  "64.137.96.74:6641:yuvwfvvf:jzonez82ark8",
  "198.23.243.226:6361:yuvwfvvf:jzonez82ark8",
  "38.154.185.97:6370:yuvwfvvf:jzonez82ark8",
  "84.247.60.125:6095:yuvwfvvf:jzonez82ark8",
  "142.111.67.146:5611:yuvwfvvf:jzonez82ark8",
  "191.96.254.138:6185:yuvwfvvf:jzonez82ark8",
  "31.58.9.4:6077:yuvwfvvf:jzonez82ark8",
  "198.46.161.42:5092:yuvwfvvf:jzonez82ark8",
  "31.59.20.176:6754:rrwxlwav:w14oaultk4at",
  "45.38.107.97:6014:rrwxlwav:w14oaultk4at",
  "64.137.96.74:6641:rrwxlwav:w14oaultk4at",
  "198.23.243.226:6361:rrwxlwav:w14oaultk4at",
  "38.154.185.97:6370:rrwxlwav:w14oaultk4at",
  "84.247.60.125:6095:rrwxlwav:w14oaultk4at",
  "142.111.67.146:5611:rrwxlwav:w14oaultk4at",
  "191.96.254.138:6185:rrwxlwav:w14oaultk4at",
  "31.58.9.4:6077:rrwxlwav:w14oaultk4at",
  "198.46.161.42:5092:rrwxlwav:w14oaultk4at",
  "31.59.20.176:6754:tybgvdsm:xwid2rz8wufx",
  "45.38.107.97:6014:tybgvdsm:xwid2rz8wufx",
  "198.105.121.200:6462:tybgvdsm:xwid2rz8wufx",
  "64.137.96.74:6641:tybgvdsm:xwid2rz8wufx",
  "198.23.243.226:6361:tybgvdsm:xwid2rz8wufx",
  "38.154.185.97:6370:tybgvdsm:xwid2rz8wufx",
  "84.247.60.125:6095:tybgvdsm:xwid2rz8wufx",
  "142.111.67.146:5611:tybgvdsm:xwid2rz8wufx",
  "191.96.254.138:6185:tybgvdsm:xwid2rz8wufx",
  "31.58.9.4:6077:tybgvdsm:xwid2rz8wufx",
  "31.59.20.176:6754:jxfvhqty:dg3gf28f8cpb",
  "45.38.107.97:6014:jxfvhqty:dg3gf28f8cpb",
  "198.105.121.200:6462:jxfvhqty:dg3gf28f8cpb",
  "64.137.96.74:6641:jxfvhqty:dg3gf28f8cpb",
  "198.23.243.226:6361:jxfvhqty:dg3gf28f8cpb",
  "38.154.185.97:6370:jxfvhqty:dg3gf28f8cpb",
  "84.247.60.125:6095:jxfvhqty:dg3gf28f8cpb",
  "142.111.67.146:5611:jxfvhqty:dg3gf28f8cpb",
  "191.96.254.138:6185:jxfvhqty:dg3gf28f8cpb",
  "31.58.9.4:6077:jxfvhqty:dg3gf28f8cpb",
  "31.59.20.176:6754:cywhdxir:paigumd0jcms",
  "45.38.107.97:6014:cywhdxir:paigumd0jcms",
  "198.105.121.200:6462:cywhdxir:paigumd0jcms",
  "64.137.96.74:6641:cywhdxir:paigumd0jcms",
  "198.23.243.226:6361:cywhdxir:paigumd0jcms",
  "38.154.185.97:6370:cywhdxir:paigumd0jcms",
  "84.247.60.125:6095:cywhdxir:paigumd0jcms",
  "142.111.67.146:5611:cywhdxir:paigumd0jcms",
  "191.96.254.138:6185:cywhdxir:paigumd0jcms",
  "31.58.9.4:6077:cywhdxir:paigumd0jcms",
  "31.59.20.176:6754:xmwgbdct:vykuiwumh8gy",
  "45.38.107.97:6014:xmwgbdct:vykuiwumh8gy",
  "198.105.121.200:6462:xmwgbdct:vykuiwumh8gy",
  "64.137.96.74:6641:xmwgbdct:vykuiwumh8gy",
  "198.23.243.226:6361:xmwgbdct:vykuiwumh8gy",
  "38.154.185.97:6370:xmwgbdct:vykuiwumh8gy",
  "84.247.60.125:6095:xmwgbdct:vykuiwumh8gy",
  "142.111.67.146:5611:xmwgbdct:vykuiwumh8gy",
  "191.96.254.138:6185:xmwgbdct:vykuiwumh8gy",
  "31.58.9.4:6077:xmwgbdct:vykuiwumh8gy",
  "31.59.20.176:6754:omvmwdne:lw6t1g1sjb8v",
  "45.38.107.97:6014:omvmwdne:lw6t1g1sjb8v",
  "198.105.121.200:6462:omvmwdne:lw6t1g1sjb8v",
  "64.137.96.74:6641:omvmwdne:lw6t1g1sjb8v",
  "198.23.243.226:6361:omvmwdne:lw6t1g1sjb8v",
  "38.154.185.97:6370:omvmwdne:lw6t1g1sjb8v",
  "84.247.60.125:6095:omvmwdne:lw6t1g1sjb8v",
  "142.111.67.146:5611:omvmwdne:lw6t1g1sjb8v",
  "191.96.254.138:6185:omvmwdne:lw6t1g1sjb8v",
  "31.58.9.4:6077:omvmwdne:lw6t1g1sjb8v",
  "31.59.20.176:6754:jejrjjsp:aus10zmoganu",
  "45.38.107.97:6014:jejrjjsp:aus10zmoganu",
  "198.105.121.200:6462:jejrjjsp:aus10zmoganu",
  "64.137.96.74:6641:jejrjjsp:aus10zmoganu",
  "198.23.243.226:6361:jejrjjsp:aus10zmoganu",
  "38.154.185.97:6370:jejrjjsp:aus10zmoganu",
  "84.247.60.125:6095:jejrjjsp:aus10zmoganu",
  "142.111.67.146:5611:jejrjjsp:aus10zmoganu",
  "191.96.254.138:6185:jejrjjsp:aus10zmoganu",
  "31.58.9.4:6077:jejrjjsp:aus10zmoganu",
  "31.59.20.176:6754:wepsuhsj:54nmjx900sga",
  "45.38.107.97:6014:wepsuhsj:54nmjx900sga",
  "198.105.121.200:6462:wepsuhsj:54nmjx900sga",
  "64.137.96.74:6641:wepsuhsj:54nmjx900sga",
  "198.23.243.226:6361:wepsuhsj:54nmjx900sga",
  "38.154.185.97:6370:wepsuhsj:54nmjx900sga",
  "84.247.60.125:6095:wepsuhsj:54nmjx900sga",
  "142.111.67.146:5611:wepsuhsj:54nmjx900sga",
  "191.96.254.138:6185:wepsuhsj:54nmjx900sga",
  "31.58.9.4:6077:wepsuhsj:54nmjx900sga",
  "31.59.20.176:6754:juhpsipx:i2k650br2j70",
  "31.56.127.193:7684:juhpsipx:i2k650br2j70",
  "45.38.107.97:6014:juhpsipx:i2k650br2j70",
  "198.105.121.200:6462:juhpsipx:i2k650br2j70",
  "64.137.96.74:6641:juhpsipx:i2k650br2j70",
  "198.23.243.226:6361:juhpsipx:i2k650br2j70",
  "38.154.185.97:6370:juhpsipx:i2k650br2j70",
  "84.247.60.125:6095:juhpsipx:i2k650br2j70",
  "142.111.67.146:5611:juhpsipx:i2k650br2j70",
  "191.96.254.138:6185:juhpsipx:i2k650br2j70",
  "31.59.20.176:6754:eibftnxj:d4rn2u01djse",
  "31.56.127.193:7684:eibftnxj:d4rn2u01djse",
  "45.38.107.97:6014:eibftnxj:d4rn2u01djse",
  "198.105.121.200:6462:eibftnxj:d4rn2u01djse",
  "64.137.96.74:6641:eibftnxj:d4rn2u01djse",
  "198.23.243.226:6361:eibftnxj:d4rn2u01djse",
  "38.154.185.97:6370:eibftnxj:d4rn2u01djse",
  "84.247.60.125:6095:eibftnxj:d4rn2u01djse",
  "142.111.67.146:5611:eibftnxj:d4rn2u01djse",
  "191.96.254.138:6185:eibftnxj:d4rn2u01djse",
  "31.59.20.176:6754:ahxrzady:5726xtgodvoi",
  "31.56.127.193:7684:ahxrzady:5726xtgodvoi",
  "45.38.107.97:6014:ahxrzady:5726xtgodvoi",
  "198.105.121.200:6462:ahxrzady:5726xtgodvoi",
  "64.137.96.74:6641:ahxrzady:5726xtgodvoi",
  "198.23.243.226:6361:ahxrzady:5726xtgodvoi",
  "38.154.185.97:6370:ahxrzady:5726xtgodvoi",
  "84.247.60.125:6095:ahxrzady:5726xtgodvoi",
  "142.111.67.146:5611:ahxrzady:5726xtgodvoi",
  "191.96.254.138:6185:ahxrzady:5726xtgodvoi",
  "31.59.20.176:6754:uqsvvrch:4rqobr3h21s8",
  "31.56.127.193:7684:uqsvvrch:4rqobr3h21s8",
  "45.38.107.97:6014:uqsvvrch:4rqobr3h21s8",
  "198.105.121.200:6462:uqsvvrch:4rqobr3h21s8",
  "64.137.96.74:6641:uqsvvrch:4rqobr3h21s8",
  "198.23.243.226:6361:uqsvvrch:4rqobr3h21s8",
  "38.154.185.97:6370:uqsvvrch:4rqobr3h21s8",
  "84.247.60.125:6095:uqsvvrch:4rqobr3h21s8",
  "142.111.67.146:5611:uqsvvrch:4rqobr3h21s8",
  "191.96.254.138:6185:uqsvvrch:4rqobr3h21s8",
  "31.59.20.176:6754:wdocdklj:q3orekw4epmk",
  "45.38.107.97:6014:wdocdklj:q3orekw4epmk",
  "198.105.121.200:6462:wdocdklj:q3orekw4epmk",
  "64.137.96.74:6641:wdocdklj:q3orekw4epmk",
  "198.23.243.226:6361:wdocdklj:q3orekw4epmk",
  "38.154.185.97:6370:wdocdklj:q3orekw4epmk",
  "84.247.60.125:6095:wdocdklj:q3orekw4epmk",
  "142.111.67.146:5611:wdocdklj:q3orekw4epmk",
  "191.96.254.138:6185:wdocdklj:q3orekw4epmk",
  "31.58.9.4:6077:wdocdklj:q3orekw4epmk",
  "31.59.20.176:6754:ipdlbxgz:hw6ipkv3wvdk",
  "45.38.107.97:6014:ipdlbxgz:hw6ipkv3wvdk",
  "198.105.121.200:6462:ipdlbxgz:hw6ipkv3wvdk",
  "64.137.96.74:6641:ipdlbxgz:hw6ipkv3wvdk",
  "198.23.243.226:6361:ipdlbxgz:hw6ipkv3wvdk",
  "38.154.185.97:6370:ipdlbxgz:hw6ipkv3wvdk",
  "84.247.60.125:6095:ipdlbxgz:hw6ipkv3wvdk",
  "142.111.67.146:5611:ipdlbxgz:hw6ipkv3wvdk",
  "191.96.254.138:6185:ipdlbxgz:hw6ipkv3wvdk",
  "31.58.9.4:6077:ipdlbxgz:hw6ipkv3wvdk"
]

const FORCE_PROXY = false
/*
 true = pake proxy
 false = pake token 
 ambil token di bawah
 https://huggingface.co/settings/tokens
 */
 
export const WM = {
  Creator: 'RennZSync & izzXd',
  Saluran: 'https://whatsapp.com/channel/0029VbDQpf48KMqrmeOk7f3P'
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

let proxies = []
let proxyIndex = 0
let proxyReady = false
let defaultLora = null
let agentCache = new Map()

const hfTokens = () => [
  ...(Array.isArray(global.hfTokens) ? global.hfTokens : []),
  ...String(process.env.HF_TOKEN || '').split(',')
].map((t) => String(t || '').trim()).filter(Boolean)

const tokenCooldown = new Map()
let activeToken = null

function pickToken() {
  const now = Date.now()
  return hfTokens().find((t) => (tokenCooldown.get(t) || 0) <= now) || null
}

function authHeaders() {
  return activeToken ? { Authorization: 'Bearer ' + activeToken } : {}
}

function parseQuotaWait(msg) {
  const m = String(msg || '').match(/(\d+):(\d{2}):(\d{2})/)
  return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : 0
}

function fmtWait(sec) {
  if (!sec) return 'beberapa jam lagi'
  const h = Math.floor(sec / 3600)
  const mn = Math.ceil((sec % 3600) / 60)
  return h ? h + ' jam ' + mn + ' menit' : mn + ' menit'
}

class QuotaError extends Error {
  constructor(msg) {
    super(msg)
    this.name = 'QuotaError'
  }
}

function mimeFromBuffer(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png'
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg'
  if (buf.slice(8, 12).toString() === 'WEBP') return 'image/webp'
  return 'image/png'
}

function decodeDataUrl(str) {
  const m = str.match(/^data:(image\/[\w.+-]+);base64,(.+)$/s)
  if (m) return { buffer: Buffer.from(m[2], 'base64'), mime: m[1] }
  const buffer = Buffer.from(str, 'base64')
  return { buffer, mime: mimeFromBuffer(buffer) }
}

async function fetchConfig() {
  const r = await axios.get(BASE + '/api/config', {
    headers: { 'User-Agent': UA },
    timeout: 15000
  })
  const loras = r.data && r.data.loras
  defaultLora = (loras && loras.length) ? loras[0] : 'Qwen-Image-Edit-2511-Object-Adder'
}

async function fetchProxies() {
  if (proxyReady && proxies.length) return
  const list = Array.isArray(global.proxyList) && global.proxyList.length
    ? global.proxyList
    : PROXY_LIST
  proxies = list.filter((p) => typeof p === 'string' && p.split(':').length === 4)
  proxyIndex = 0
  proxyReady = true
  agentCache.clear()
}

function rotateProxy() {
  if (proxies.length) proxyIndex = (proxyIndex + 1) % proxies.length
}

function currentProxy() {
  if (!proxies.length) return null
  const parts = proxies[proxyIndex].split(':')
  if (parts.length !== 4) return null
  return {
    host: parts[0],
    port: parseInt(parts[1], 10),
    auth: { username: parts[2], password: parts[3] },
    protocol: 'http'
  }
}

function proxyAgent() {
  if (!proxies.length) return null
  const parts = proxies[proxyIndex].split(':')
  if (parts.length !== 4) return null
  const key = proxyIndex
  if (agentCache.has(key)) return agentCache.get(key)
  const agentUrl = 'http://' + parts[2] + ':' + parts[3] + '@' + parts[0] + ':' + parts[1]
  try {
    const agent = new HttpsProxyAgent(agentUrl)
    agentCache.set(key, agent)
    return agent
  } catch {
    return null
  }
}

async function callEdit(b64, prompt, useProxy) {
  const payload = { data: [JSON.stringify([b64]), prompt, defaultLora, 0, true, 1.0, 8] }

  const cfg = {
    method: 'post',
    url: BASE + '/gradio_api/call/edit_image',
    data: payload,
    headers: {
      'User-Agent': UA,
      'Content-Type': 'application/json',
      Origin: BASE,
      Referer: BASE + '/',
      ...authHeaders()
    },
    timeout: 60000,
    proxy: false
  }

  if (useProxy) {
    const pc = currentProxy()
    if (pc) cfg.proxy = pc
  }

  const r = await axios(cfg)
  const eventId = (r.data && r.data.event_id) || r.data

  if (!eventId || typeof eventId !== 'string') {
    throw new Error('event_id invalid: ' + JSON.stringify(r.data).slice(0, 200))
  }

  return eventId
}

function pollResult(eventId, useProxy) {
  return new Promise((resolve, reject) => {
    if (!eventId || typeof eventId !== 'string') {
      return reject(new Error('eventId bukan string: ' + eventId))
    }

    const full = BASE + '/gradio_api/call/edit_image/' + encodeURIComponent(eventId)
    let urlObj
    try {
      urlObj = new URL(full)
    } catch {
      return reject(new Error('Invalid URL saat poll: ' + full))
    }

    const opts = {
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: 'GET',
      headers: {
        'User-Agent': UA,
        Accept: 'text/event-stream',
        Origin: BASE,
        Referer: BASE + '/',
        ...authHeaders()
      }
    }

    if (useProxy && proxies.length) {
      const agent = proxyAgent()
      if (agent) opts.agent = agent
    }

    const req = https.request(opts, (res) => {
      let buf = ''
      let lastEvent = ''

      res.on('data', (chunk) => {
        buf += chunk.toString()
        const lines = buf.split('\n')
        buf = lines.pop()

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i]

          if (line.indexOf('event: ') === 0) {
            lastEvent = line.slice(7).trim()
            continue
          }

          if (line.indexOf('data: ') !== 0) continue
          const raw = line.slice(6).trim()
          if (!raw) continue

          try {
            const j = JSON.parse(raw)
            const errMsg = (j && (j.error || j.message)) || ''

            if (String(errMsg).toLowerCase().indexOf('quota') !== -1) {
              return reject(new QuotaError(errMsg))
            }
            if (errMsg) return reject(new Error(errMsg))

            if (lastEvent === 'complete' || lastEvent === 'process_completed') {
              const out = Array.isArray(j) ? j[0] : (j && j.data && j.data[0])
              if (out && out.image) return resolve(out.image)
              if (out && out.url) return resolve({ url: out.url })
              if (typeof out === 'string' && out.length > 100) return resolve(out)
            }

            if (Array.isArray(j)) {
              const out = j[0]
              if (out && out.image) return resolve(out.image)
              if (out && out.url) return resolve({ url: out.url })
              if (typeof out === 'string' && out.length > 100) return resolve(out)
            }

            if (j && j.msg === 'process_completed') {
              const out = j.output && j.output.data && j.output.data[0]
              if (out && out.image) return resolve(out.image)
              if (out && out.url) return resolve({ url: out.url })
            }
          } catch {}
        }
      })

      res.on('end', () => reject(new Error('stream ended tanpa hasil')))
      res.on('error', (e) => {
        if (/hang|socket|ECONNRESET/i.test(e.message)) return reject(new QuotaError(e.message))
        reject(e)
      })
    })

    req.on('error', (e) => {
      if (/hang|socket|ECONNRESET/i.test(e.message)) return reject(new QuotaError(e.message))
      reject(e)
    })

    req.setTimeout(120000, () => {
      req.destroy()
      reject(new Error('poll timeout'))
    })

    req.end()
  })
}

async function qwenEditRaw(buf, prompt, useProxy) {
  const mime = mimeFromBuffer(buf)
  const b64 = 'data:' + mime + ';base64,' + buf.toString('base64')
  const eventId = await callEdit(b64, prompt, useProxy)
  return pollResult(eventId, useProxy)
}

async function downloadBuffer(url) {
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    throw new Error('download URL invalid: ' + url)
  }
  const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 30000, proxy: false })
  return Buffer.from(r.data)
}

async function uploadResult(buffer) {
  return uploadImage(buffer)
}

async function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input
  if (typeof input === 'string' && /^https?:\/\//i.test(input)) return downloadBuffer(input)
  throw new Error('Input gambar harus Buffer atau URL http/https')
}

export async function editImage({ image, prompt, maxAttempts = 8 }) {
  try {
    if (!prompt || !String(prompt).trim()) throw new Error('Prompt tidak boleh kosong')
    const buf = await toBuffer(image)

    if (!defaultLora) await fetchConfig()

    let result
    let usingProxy = FORCE_PROXY
    let lastErr = null

    if (usingProxy) await fetchProxies()

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      activeToken = pickToken()
      try {
        result = await qwenEditRaw(buf, prompt, usingProxy)
        break
      } catch (e) {
        lastErr = e
        if (e instanceof QuotaError) {
          const wait = parseQuotaWait(e.message)
          if (activeToken) tokenCooldown.set(activeToken, Date.now() + (wait || 3600) * 1000)
          console.error('[editimg] kuota habis' + (activeToken ? ' (token ' + activeToken.slice(0, 7) + '...)' : ' (anonim)') + ':', e.message)
          if (pickToken()) continue
          try { await fetchProxies() } catch { proxies = []; proxyReady = false }
          if (proxies.length && attempt < maxAttempts) {
            usingProxy = true
            if (attempt > 1) rotateProxy()
            continue
          }
          const hint = hfTokens().length ? '' : ' (Owner: isi global.hfTokens di config.js agar kuota lebih besar)'
          if (hint) console.error('[editimg]' + hint)
          throw new Error('Kuota GPU gratis Hugging Face untuk fitur ini sedang habis. Coba lagi dalam ' + fmtWait(wait) + '.')
        }
        if (attempt >= maxAttempts) throw e
        if (usingProxy) rotateProxy()
      }
    }

    if (!result) throw lastErr || new Error('Gagal mendapat hasil edit')

    let resultBuf
    let filename

    if (typeof result === 'string' && /^https?:\/\//.test(result)) {
      resultBuf = await downloadBuffer(result)
      filename = 'qwen_' + Date.now() + '.' + (EXT[mimeFromBuffer(resultBuf)] || 'png')
    } else if (typeof result === 'string') {
      const dec = decodeDataUrl(result)
      resultBuf = dec.buffer
      filename = 'qwen_' + Date.now() + '.' + (EXT[dec.mime] || 'png')
    } else if (result && result.url) {
      resultBuf = await downloadBuffer(result.url)
      filename = 'qwen_' + Date.now() + '.' + (EXT[mimeFromBuffer(resultBuf)] || 'png')
    } else {
      throw new Error('format output tidak dikenali: ' + JSON.stringify(result).slice(0, 150))
    }

    const link = await uploadResult(resultBuf)

    return {
      status: true,
      url: link,
      buffer: resultBuf,
      prompt,
      lora: defaultLora,
      Creator: WM.Creator,
      Saluran: WM.Saluran
    }
  } catch (e) {
    return {
      status: false,
      msg: e?.message || String(e),
      Creator: WM.Creator,
      Saluran: WM.Saluran
    }
  }
}

export default editImage
