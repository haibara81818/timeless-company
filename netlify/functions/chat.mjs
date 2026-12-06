/**
 * Netlify Function: POST /api/chat
 * 环境变量：DEEPSEEK_API_KEY（必填）、DEEPSEEK_MODEL（可选，默认 deepseek-chat）
 * Key 只存在服务器，不会进入浏览器。
 */

const UPSTREAM = "https://api.deepseek.com/chat/completions";

export default async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS"
      }
    });
  }
  if (req.method !== "POST") {
    return json(405, { error: "method_not_allowed" });
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }

  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  if (!messages.length) return json(400, { error: "messages_required" });

  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) return json(503, { error: "missing_api_key" });

  try {
    const upstream = await fetch(UPSTREAM, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
        messages,
        temperature: payload.temperature ?? 0.85,
        max_tokens: payload.max_tokens ?? 80,
        stream: false
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!upstream.ok) {
      return json(502, { error: "upstream_error", status: upstream.status });
    }

    const data = await upstream.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) return json(502, { error: "empty_completion" });

    return json(200, { reply });
  } catch (err) {
    return json(504, { error: "timeout_or_network" });
  }
};

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*"
    }
  });
}

export const config = { path: "/api/chat" };
