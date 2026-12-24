import axios from "axios";
import CryptoJS from "crypto-js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function isHttpUrl(value) {
  return typeof value === "string" && /^https?:\/\//.test(value);
}

function shortError(err) {
  const status = err?.response?.status;
  const message = err?.response?.data?.message || err?.message || String(err);
  return status ? `HTTP ${status} ${message}`.slice(0, 160) : String(message).slice(0, 160);
}

class YouTubeSearch {
  constructor() {
    this.client = axios.create({ timeout: 30000 });
  }

  async search(query) {
    const { data: html } = await this.client.get("https://www.youtube.com/results", {
      headers: {
        "accept": "*/*",
        "accept-language": "en-US,en;q=0.9",
        "user-agent": UA
      },
      params: { search_query: query }
    });

    const match = typeof html === "string" && (html.match(/var ytInitialData = (\{[\s\S]*?\});/)
      || html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*var/));
    if (!match) throw new Error("Gagal parse YouTube data");
    return this._parseResults(JSON.parse(match[1]));
  }

  _parseResults(json) {
    const contents = json.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents;
    if (!contents) return [];
    return contents
      .filter(c => c.videoRenderer?.videoId)
      .map(c => {
        const d = c.videoRenderer;
        return {
          id: d.videoId,
          url: `https://www.youtube.com/watch?v=${d.videoId}`,
          title: d.title?.runs?.[0]?.text || "",
          author: d.ownerText?.runs?.[0]?.text || "",
          views: d.viewCountText?.simpleText || "",
          duration: d.lengthText?.accessibility?.accessibilityData?.label || "",
          thumbnail: d.thumbnail?.thumbnails?.pop()?.url || "",
          published: d.publishedTimeText?.simpleText || ""
        };
      });
  }
}

class SavetubeDownloader {
  constructor() {
    this.cryptoKey = "C5D58EF67A7584E4A29F6C35BBC4EB12";
    this.cdns = ["cdn403.savetube.vip", "cdn405.savetube.vip", "cdn406.savetube.vip", "cdn401.savetube.vip", "cdn402.savetube.vip", "cdn404.savetube.vip", "cdn407.savetube.vip", "cdn408.savetube.vip", "cdn409.savetube.vip", "cdn410.savetube.vip"];
  }

  async _cdnList() {
    try {
      const { data } = await axios.get("https://media.savetube.vip/api/random-cdn", { timeout: 8000 });
      if (typeof data?.cdn === "string" && data.cdn) return [data.cdn, ...this.cdns.filter(c => c !== data.cdn)];
    } catch {}
    return this.cdns;
  }

  _decrypt(base64) {
    if (typeof base64 !== "string" || !base64) throw new Error("savetube tidak mengembalikan data info");
    const raw = Buffer.from(base64, "base64");
    if (raw.length <= 16) throw new Error("data info savetube tidak valid");
    const iv = raw.slice(0, 16);
    const encrypted = raw.slice(16);
    const key = CryptoJS.enc.Hex.parse(this.cryptoKey);
    const decrypted = CryptoJS.AES.decrypt(
      { ciphertext: CryptoJS.lib.WordArray.create(encrypted) },
      key,
      { iv: CryptoJS.lib.WordArray.create(iv), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
    );
    const text = decrypted.toString(CryptoJS.enc.Utf8);
    if (!text) throw new Error("dekripsi info savetube kosong");
    return JSON.parse(text);
  }

  async download(videoUrl, quality = "128") {
    const errors = [];
    for (const cdn of (await this._cdnList()).slice(0, 5)) {
      try {
        const { data } = await axios.post(`https://${cdn}/v2/info`, { url: videoUrl }, { timeout: 20000 });
        if (!data?.status) throw new Error(data?.message || "Gagal ambil info video");
        const info = this._decrypt(data.data);
        if (!info?.key) throw new Error("info savetube tidak ada key download");
        const { data: dl } = await axios.post(`https://${cdn}/download`, {
          downloadType: "audio",
          quality,
          key: info.key
        }, { timeout: 60000 });
        const downloadUrl = dl?.data?.downloadUrl;
        if (!isHttpUrl(downloadUrl)) throw new Error(dl?.message || "savetube tidak mengembalikan link unduhan");
        return {
          title: info.title || "",
          thumbnail: info.thumbnail || "",
          duration: info.durationLabel || "",
          downloadUrl,
          format: "mp3",
          mime: "audio/mpeg",
          codec: "mp3",
          bitrateKbps: Number(quality) || 128
        };
      } catch (err) {
        errors.push(`${cdn}: ${shortError(err)}`);
        if (/not available|private|removed|unavailable/i.test(errors[errors.length - 1])) break;
      }
    }
    throw new Error(errors.join(" | ") || "savetube gagal");
  }
}

class InnertubeDownloader {
  async download(videoUrl) {
    const videoId = videoUrl.match(/[?&]v=([\w-]{6,})/)?.[1] || videoUrl.match(/youtu\.be\/([\w-]{6,})/)?.[1];
    if (!videoId) throw new Error("videoId tidak ketemu dari URL");
    const ua = "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip";
    const { data } = await axios.post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      context: { client: { clientName: "ANDROID_VR", clientVersion: "1.60.19", deviceMake: "Oculus", deviceModel: "Quest 3", osName: "Android", osVersion: "12L", hl: "en", gl: "US" } },
      videoId
    }, { timeout: 30000, headers: { "content-type": "application/json", "user-agent": ua } });
    const status = data?.playabilityStatus?.status;
    if (status && status !== "OK") throw new Error(data.playabilityStatus.reason || `video tidak bisa diputar (${status})`);
    const audios = (data?.streamingData?.adaptiveFormats || []).filter(f => f.mimeType?.startsWith("audio/") && isHttpUrl(f.url));
    if (!audios.length) throw new Error("Innertube tidak mengembalikan format audio");
    // Sesuaikan codec sama lagunya: opus webm (48 kHz, sampai ~160 kbps) di
    // atas aac m4a pada bitrate setara, tapi aac 128 tetap menang atas opus
    // kecil. Skor = bitrate x faktor efisiensi codec.
    const scored = audios.map(f => {
      const codec = /opus/i.test(f.mimeType) ? "opus" : /mp4a|aac/i.test(f.mimeType) ? "aac" : "audio";
      const factor = codec === "opus" ? 1.3 : codec === "aac" ? 1 : 0.8;
      return { f, codec, score: (f.averageBitrate || f.bitrate || 0) * factor };
    }).sort((a, b) => b.score - a.score);
    const { f: pick, codec } = scored[0];
    const mime = pick.mimeType.split(";")[0];
    // URL googlevideo bisa 403 di IP tertentu; buktikan bisa diunduh dulu,
    // kalau tidak biar fallback savetube yang jalan, bukan radiocall gagal.
    const check = await axios.get(pick.url, {
      timeout: 20000,
      responseType: "arraybuffer",
      headers: { "user-agent": ua, range: "bytes=0-4095" },
      validateStatus: status => status === 200 || status === 206
    }).catch(err => { throw new Error(`Innertube URL tidak bisa diunduh (${shortError(err)})`); });
    if (!check.data?.byteLength) throw new Error("Innertube URL mengembalikan file kosong");
    return {
      title: data?.videoDetails?.title || "",
      thumbnail: data?.videoDetails?.thumbnail?.thumbnails?.pop()?.url || "",
      duration: data?.videoDetails?.lengthSeconds || "",
      downloadUrl: pick.url,
      format: codec === "aac" ? "m4a" : codec === "opus" ? "webm" : "audio",
      mime,
      codec,
      bitrateKbps: Math.round((pick.averageBitrate || pick.bitrate || 0) / 1000),
      sampleRate: Number(pick.audioSampleRate) || 0,
      channels: Number(pick.audioChannels) || 0,
      headers: { "user-agent": ua }
    };
  }
}

class Ytmp3IngDownloader {
  async download(videoUrl) {
    const res = await axios.get("https://ytmp3.ing/", { timeout: 30000, headers: { "user-agent": UA } });
    const cookie = res.headers["set-cookie"]?.join("; ") || "";
    const csrf = typeof res.data === "string" && (res.data.match(/name="csrf[^"]*"[^>]*value="([^"]+)"/i)?.[1]
      || res.data.match(/csrf[^"]*"\s*[:=]\s*"([^"]+)"/i)?.[1]);
    if (!csrf) throw new Error("Gagal dapat CSRF token ytmp3.ing");

    const boundary = "----WebKitFormBoundaryAzbry";
    const body = `${boundary}\r\nContent-Disposition: form-data; name="url"\r\n\r\n${videoUrl}\r\n${boundary}--\r\n`;

    const response = await axios.post("https://ytmp3.ing/audio", body, {
      timeout: 60000,
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
        "x-csrftoken": csrf,
        "user-agent": UA,
        cookie
      }
    });

    const encryptedUrl = response.data?.url;
    if (typeof encryptedUrl !== "string" || !encryptedUrl) {
      const detail = response.data?.message || response.data?.error || (typeof response.data === "string" ? response.data.slice(0, 120) : "");
      throw new Error(`ytmp3.ing tidak mengembalikan url${detail ? `: ${detail}` : ""}`);
    }
    const downloadUrl = Buffer.from(encryptedUrl, "base64").toString("utf-8");
    if (!isHttpUrl(downloadUrl)) throw new Error("url hasil dekripsi ytmp3.ing tidak valid");

    return {
      title: response.data.filename || "Unknown",
      downloadUrl,
      format: "mp3",
      mime: "audio/mpeg",
      codec: "mp3",
      bitrateKbps: 128
    };
  }
}

export async function ytmp3(query, { quality = "128" } = {}) {
  const searcher = new YouTubeSearch();
  const results = await searcher.search(query);
  if (!results.length) throw new Error("Tidak ada hasil pencarian");

  const failures = [];
  for (const video of results.slice(0, 3)) {
    // Innertube duluan: format asli YouTube (opus/aac) tanpa re-encode mp3
    // 128 kbps dari savetube/ytmp3ing, keduanya jadi fallback saja.
    const backends = [
      { name: "innertube", fn: () => new InnertubeDownloader().download(video.url) },
      { name: "savetube", fn: () => new SavetubeDownloader().download(video.url, quality) },
      { name: "ytmp3ing", fn: () => new Ytmp3IngDownloader().download(video.url) }
    ];
    for (const backend of backends) {
      try {
        const result = await backend.fn();
        if (!isHttpUrl(result?.downloadUrl)) throw new Error("link unduhan kosong");
        return {
          status: true,
          created_by: "RennZSync",
          backend: backend.name,
          video,
          download: result
        };
      } catch (err) {
        failures.push(`${backend.name}: ${shortError(err)}`);
        console.error(`[FALLBACK] ${backend.name} gagal (${video.title || video.id}): ${err.message}`);
      }
    }
  }

  throw new Error(`Semua backend gagal. ${failures.join(" ; ")}`);
}

if (process.argv[1] && process.argv[1].endsWith("play.js")) {
  const query = process.argv.slice(2).join(" ");
  if (!query) {
    console.log("Usage: node play.js <query>");
    process.exit(0);
  }

  try {
    console.log(`[SEARCH] Mencari: "${query}"...`);
    const result = await ytmp3(query);
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error("[ERROR]", err.message);
  }
}

export default ytmp3;
