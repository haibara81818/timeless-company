/**
 * 拾光伴 · 本地演示服务器
 *
 * 作用：
 *   1. 静态托管 dist/
 *   2. POST /api/chat 转发到 DeepSeek（Key 只放在环境变量里）
 *
 * 运行：
 *   PowerShell:
 *     $env:DEEPSEEK_API_KEY="sk-..."
 *     node server/proxy.mjs
 *   然后打开 http://127.0.0.1:8787
 *
 * 没有 Key 时：
 *     $env:MOCK="1"; node server/proxy.mjs
 *   会返回模拟句子，用来验证前端链路（真实上线请勿开 MOCK）。
 */

import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "dist");
const PORT = Number(process.env.PORT || 8787);
const MOCK = process.env.MOCK === "1";
const KEY = process.env.DEEPSEEK_API_KEY || "";
const MODEL = process.env.DEEPSEEK_MODEL || "deepseek-chat";
const UPSTREAM = process.env.DEEPSEEK_BASE || "https://api.deepseek.com/chat/completions";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon"
};

const MOCK_LINES = [
  "奶奶，桂花开了，我闻到啦，咱下楼站会儿？",
  "您上次说想吃折耳根，巷口那家有，走去八分钟。",
  "外头风小了，阳台上坐坐也成，我陪您。",
  "今天太阳好，被子晒晒，晚上睡得香。"
];

function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  });
  res.end(body);
}

async function handleChat(req, res) {
  let raw = "";
  for await (const chunk of req) raw += chunk;

  let payload;
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    return json(res, 400, { error: "invalid_json" });
  }

  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  if (!messages.length) return json(res, 400, { error: "messages_required" });

  if (MOCK) {
    const line = MOCK_LINES[Math.floor(Math.random() * MOCK_LINES.length)];
    return json(res, 200, { reply: line, mock: true });
  }

  if (!KEY) return json(res, 503, { error: "missing_api_key" });

  try {
    const upstream = await fetch(UPSTREAM, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + KEY
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: payload.temperature ?? 0.85,
        max_tokens: payload.max_tokens ?? 80,
        stream: false
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!upstream.ok) {
      const detail = await upstream.text();
      console.error("[deepseek]", upstream.status, detail.slice(0, 200));
      return json(res, 502, { error: "upstream_error", status: upstream.status });
    }

    const data = await upstream.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) return json(res, 502, { error: "empty_completion" });
    return json(res, 200, { reply });
  } catch (err) {
    console.error("[deepseek] failed:", err.message);
    return json(res, 504, { error: "timeout_or_network" });
  }
}

async function serveStatic(req, res) {
  const url = new URL(req.url, "http://localhost");
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";

  const filePath = path.join(ROOT, pathname);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end("forbidden");
  }

  try {
    const data = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream"
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    });
    return res.end();
  }
  if (req.method === "GET" && req.url.startsWith("/api/health")) {
    return json(res, 200, { ok: true, hasKey: !!(KEY || MOCK), model: MODEL });
  }
  if (req.method === "POST" && req.url.startsWith("/api/chat")) return handleChat(req, res);
  return serveStatic(req, res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`拾光伴 demo: http://127.0.0.1:${PORT}`);
  console.log(MOCK ? "模式: MOCK（模拟句子，不发真实请求）" : KEY ? `模式: DeepSeek ${MODEL}` : "模式: 未配置 Key，前端会回退到模板");
});
