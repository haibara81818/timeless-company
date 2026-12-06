/* 拾光伴 · 语音播报
 *
 * 两层：
 *   1. 讯飞合成（/api/tts，音色更好，需联网）
 *   2. 浏览器 speechSynthesis（离线兜底）
 * 合成失败会自动落到第 2 层，不会没声音。
 */

const TTS = (() => {
  let voices = [];
  let picked = null;
  let seq = 0;
  let audioEl = null;
  const cache = new Map();
  let cloudOk = true;
  let lastError = "";

  const NATURAL = /Xiaoxiao|Xiaoyi|Yunxi|Huihui|Yaoyao|Tingting|Kangkang|Natural|Online|Neural/i;

  function refresh() {
    if (!("speechSynthesis" in window)) return;
    voices = window.speechSynthesis.getVoices() || [];
    const zh = voices.filter((v) => /^zh|Chinese|中文/i.test(v.lang + " " + v.name));
    const score = (v) => {
      let s = 0;
      if (NATURAL.test(v.name)) s += 6;
      if (/zh[-_]CN/i.test(v.lang)) s += 3;
      if (/female|女/i.test(v.name)) s += 1;
      if (/Huihui|Yaoyao|Xiaoxiao/i.test(v.name)) s += 2;
      return s;
    };
    picked = zh.sort((a, b) => score(b) - score(a))[0] || voices[0] || null;
  }

  if ("speechSynthesis" in window) {
    refresh();
    window.speechSynthesis.onvoiceschanged = refresh;
  }

  /* ---------- 浏览器合成（兜底） ---------- */

  function split(text) {
    const parts = text
      .replace(/\s+/g, " ")
      .split(/(?<=[，。！？；：])/)
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length ? parts : [text];
  }

  function pauseAfter(clause) {
    if (/[。！]$/.test(clause)) return 240;
    if (/[？]$/.test(clause)) return 200;
    return 120;
  }

  function browserSpeak(text) {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const token = ++seq;

    const clauses = split(text);
    let i = 0;
    const next = () => {
      if (token !== seq || i >= clauses.length) return;
      const clause = clauses[i];
      const u = new SpeechSynthesisUtterance(clause);
      if (picked) u.voice = picked;
      u.lang = "zh-CN";
      u.rate = 0.98;
      u.pitch = 1.08;
      u.onend = () => {
        if (token !== seq) return;
        setTimeout(() => { i += 1; next(); }, pauseAfter(clause));
      };
      window.speechSynthesis.speak(u);
    };
    next();
  }

  /* ---------- 云端合成 ---------- */

  function playBase64(b64) {
    return new Promise((resolve, reject) => {
      const el = new Audio("data:audio/mpeg;base64," + b64);
      audioEl = el;
      el.onended = () => resolve(true);
      el.onerror = () => reject(new Error("audio_error"));
      el.play().then(() => {}).catch(reject);
    });
  }

  async function cloudSpeak(text) {
    if (!cloudOk) return false;
    lastError = "";
    try {
      const voice = localStorage.getItem("shiguangban.tts.voice") || "zh-CN-XiaoxiaoNeural";
      const cacheKey = voice + "|" + text;
      let b64 = cache.get(cacheKey);
      if (!b64) {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, voice })
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        if (!data.audio) throw new Error("empty");
        b64 = data.audio;
        if (cache.size > 60) cache.clear();
        cache.set(cacheKey, b64);
      }
      await playBase64(b64);
      return true;
    } catch (e) {
      lastError = (e && e.message) || "unknown";
      return false;
    }
  }

  function stop() {
    seq += 1;
    if (audioEl) {
      try { audioEl.pause(); } catch {}
      audioEl = null;
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  function speak(text) {
    if (!text) return;
    stop();
    const body = String(text).trim();
    cloudSpeak(body).then((ok) => {
      if (!ok) browserSpeak(body);
    });
  }

  function info() {
    const cloudVoice = localStorage.getItem("shiguangban.tts.voice") || "zh-CN-XiaoxiaoNeural";
    return {
      voice: picked ? picked.name : "默认",
      count: voices.length,
      cloud: cloudOk,
      cloudVoice,
      lastError
    };
  }

  function clearCache() { cache.clear(); }

  return { speak, stop, info, refresh, clearCache };
})();
