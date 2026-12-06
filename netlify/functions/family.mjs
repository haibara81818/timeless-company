/**
 * Netlify Function: /api/family
 *
 * 用「家庭码」做钥匙，把一份 JSON 快照存到 Netlify Blobs。
 * 家庭码是唯一的凭证：丢了找不回，泄露了别人能看。
 *
 * GET  /api/family?code=xxxx  → { data, updatedAt }
 * POST /api/family            → { code, data } → { ok, updatedAt }
 */

import { getStore } from "@netlify/blobs";

const CODE_RE = /^[a-z0-9]{6,12}$/;

export default async (req) => {
  const url = new URL(req.url);
  const code = (url.searchParams.get("code") || "").toLowerCase().trim();

  if (req.method === "GET") {
    if (!CODE_RE.test(code)) return json(400, { error: "bad_code" });
    try {
      const store = getStore("families");
      const record = await store.get(code, { type: "json" });
      return json(200, { data: record?.data ?? null, updatedAt: record?.updatedAt ?? null });
    } catch (err) {
      return json(503, { error: "store_unavailable" });
    }
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await req.json();
    } catch {
      return json(400, { error: "invalid_json" });
    }
    const key = (body.code || "").toLowerCase().trim();
    if (!CODE_RE.test(key)) return json(400, { error: "bad_code" });
    if (!body.data || typeof body.data !== "object") return json(400, { error: "bad_data" });

    try {
      const store = getStore("families");
      const updatedAt = new Date().toISOString();
      await store.setJSON(key, { data: body.data, updatedAt });
      return json(200, { ok: true, updatedAt });
    } catch (err) {
      return json(503, { error: "store_unavailable" });
    }
  }

  return json(405, { error: "method_not_allowed" });
};

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}

export const config = { path: "/api/family" };
