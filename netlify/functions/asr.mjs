/**
 * Netlify Function: POST /api/asr
 *
 * 讯飞「语音听写（流式）」的代理：
 *   浏览器录音 → base64 WAV → 这里转成 WebSocket 请求 → 返回文字
 *
 * 环境变量：
 *   XFYUN_APP_ID
 *   XFYUN_API_KEY
 *   XFYUN_API_SECRET
 *
 * 为什么放服务端：签名需要 APISecret，绝不能进浏览器。
 */

const HOST = "iat-api.xfyun.cn";
const PATH = "/v2/iat";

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

async function authUrl(appId, apiKey, apiSecret) {
  const date = new Date().toUTCString();
  const origin = `host: ${HOST}\ndate: ${date}\nGET ${PATH} HTTP/1.1`;
  const signature = await hmacSha256(apiSecret, origin);
  const authOrigin = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = btoa(authOrigin);
  return `wss://${HOST}${PATH}?authorization=${encodeURIComponent(authorization)}&date=${encodeURIComponent(date)}&host=${HOST}`;
}

function frame(status, audioBase64, appId, format = "audio/L16;rate=16000") {
  return JSON.stringify({
    common: { app_id: appId },
    business: { language: "zh_cn", domain: "iat", accent: "mandarin", vad_eos: 5000 },
    data: { status, format, encoding: "raw", audio: audioBase64 }
  });
}

async function recognize(appId, apiKey, apiSecret, audioB64, format = "audio/L16;rate=16000", keepHeader = false) {
  const url = await authUrl(appId, apiKey, apiSecret);

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let text = "";
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error("timeout"));
    }, 15000);

    ws.onopen = () => {
      // 每帧 40ms（1280 字节）分片发送
      let bytes = Uint8Array.from(atob(audioB64), (c) => c.charCodeAt(0));
      // 前端传的是 WAV，去掉 44 字节头，只发 PCM
      const isWav = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
      if (isWav && !keepHeader) bytes = bytes.subarray(44);
      const chunkSize = 1280;
      let offset = 0;
      let first = true;

      const send = () => {
        if (offset >= bytes.length) {
          ws.send(frame(2, "", appId, format));
          return;
        }
        const chunk = bytes.subarray(offset, offset + chunkSize);
        const b64 = btoa(String.fromCharCode(...chunk));
        ws.send(frame(first ? 0 : 1, b64, appId, format));
        first = false;
        offset += chunkSize;
        setTimeout(send, 40);
      };
      send();
    };

    ws.onmessage = (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.code && data.code !== 0) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        return reject(new Error("xfyun_" + data.code));
      }
      const result = data.data && data.data.result;
      if (result && result.ws) {
        for (const w of result.ws) {
          for (const cw of w.cw || []) text += cw.w || "";
        }
      }
      if (data.data && data.data.status === 2) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        resolve(text.trim());
      }
    };

    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error("ws_error"));
    };
  });
}

export default async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors() });
  }
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const appId = process.env.XFYUN_APP_ID;
  const apiKey = process.env.XFYUN_API_KEY;
  const apiSecret = process.env.XFYUN_API_SECRET;
  if (!appId || !apiKey || !apiSecret) {
    return json(503, { error: "asr_not_configured" });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const audio = body.audio;
  if (!audio || typeof audio !== "string") return json(400, { error: "audio_required" });

  try {
    let text = await recognize(appId, apiKey, apiSecret, audio);

    // 识别为空时，用完整 WAV（带文件头）再试一次
    if (!text) {
      const raw = Buffer.from(audio, "base64");
      const isWav = raw[0] === 0x52 && raw[1] === 0x49 && raw[2] === 0x46 && raw[3] === 0x46;
      if (isWav) {
        text = await recognize(appId, apiKey, apiSecret, audio, "audio/wav", true);
      }
    }

    return json(200, { text });
  } catch (err) {
    return json(502, { error: "asr_failed", detail: err.message });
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

export const config = { path: "/api/asr" };
