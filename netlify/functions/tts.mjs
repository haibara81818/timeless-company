/**
 * Netlify Function: POST /api/tts
 *
 * 讯飞语音合成（WebSocket），返回 base64 MP3。
 * 复用 /api/asr 的 APPID / APIKey / APISecret。
 *
 * 环境变量：
 *   XFYUN_APP_ID / XFYUN_API_KEY / XFYUN_API_SECRET
 *   XFYUN_TTS_VOICE（可选，默认 xiaoyan）
 */

import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const HOST = "tts-api.xfyun.cn";
const PATH = "/v2/tts";

async function hmacSha256(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

async function authUrl(apiKey, apiSecret) {
  const date = new Date().toUTCString();
  const origin = `host: ${HOST}\ndate: ${date}\nGET ${PATH} HTTP/1.1`;
  const signature = await hmacSha256(apiSecret, origin);
  const authOrigin = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = btoa(authOrigin);
  return `wss://${HOST}${PATH}?authorization=${encodeURIComponent(authorization)}&date=${encodeURIComponent(date)}&host=${HOST}`;
}

/* ---------- 首选：Edge 在线合成（晓晓等，接近真人） ---------- */

async function edgeSynth(text, voice) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(text);
  const chunks = [];

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("edge_timeout")), 12000);
    audioStream.on("data", (c) => chunks.push(c));
    audioStream.on("end", () => { clearTimeout(timer); resolve(); });
    audioStream.on("error", (e) => { clearTimeout(timer); reject(e); });
  });

  const buf = Buffer.concat(chunks);
  if (!buf.length) throw new Error("edge_empty");
  return buf.toString("base64");
}

/* ---------- 兜底：讯飞合成 ---------- */

async function synth(appId, apiKey, apiSecret, text, vcn) {
  const url = await authUrl(apiKey, apiSecret);

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const chunks = [];
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error("timeout"));
    }, 15000);

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          common: { app_id: appId },
          business: {
            aue: "lame",
            sfl: 1,
            vcn,
            speed: 50,
            volume: 60,
            pitch: 50,
            tte: "UTF8"
          },
          data: {
            status: 2,
            text: btoa(String.fromCharCode(...new TextEncoder().encode(text)))
          }
        })
      );
    };

    ws.onmessage = (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.code !== 0) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        return reject(new Error("xfyun_" + msg.code + ":" + (msg.message || "")));
      }
      if (msg.data && msg.data.audio) chunks.push(msg.data.audio);
      if (msg.data && msg.data.status === 2) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        // 每个分片是独立的 base64，必须先解码再拼接
        const merged = Buffer.concat(chunks.map((c) => Buffer.from(c, "base64")));
        resolve(merged.toString("base64"));
      }
    };

    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error("ws_error"));
    };
  });
}

export default async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors() });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const appId = process.env.XFYUN_APP_ID;
  const apiKey = process.env.XFYUN_API_KEY;
  const apiSecret = process.env.XFYUN_API_SECRET;

  let body;
  try { body = await req.json(); } catch { return json(400, { error: "invalid_json" }); }
  const text = (body.text || "").toString().slice(0, 300);
  if (!text) return json(400, { error: "text_required" });

  const voice = body.voice || process.env.TTS_VOICE || "zh-CN-XiaoxiaoNeural";

  // 1) Edge 在线合成
  if (voice.indexOf("zh-CN-") === 0) {
    try {
      const audio = await edgeSynth(text, voice);
      return json(200, { audio, voice, engine: "edge" });
    } catch (err) {
      // 落到讯飞兜底
    }
  }

  // 2) 讯飞兜底（需要配置）
  if (!appId || !apiKey || !apiSecret) {
    return json(502, { error: "tts_failed", detail: "edge_failed_no_fallback" });
  }

  const vcn = voice.indexOf("zh-CN-") === 0 ? "xiaoyan" : voice;
  try {
    const audio = await synth(appId, apiKey, apiSecret, text, vcn || "xiaoyan");
    if (!audio) return json(502, { error: "empty_audio" });
    return json(200, { audio, voice: vcn || "xiaoyan", engine: "xfyun" });
  } catch (err) {
    return json(502, { error: "tts_failed", detail: err.message });
  }
};

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
}

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors() }
  });
}

export const config = { path: "/api/tts" };
