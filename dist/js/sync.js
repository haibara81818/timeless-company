/* 拾光伴 · 家庭同步
 *
 * 本地优先：记忆先写本机，联网时再同步到云端。
 * 家庭码是唯一凭证，8 位，丢了找不回。
 */

const Sync = (() => {
  const KEY = "shiguangban.family.v1";
  let state = "idle"; // idle | syncing | synced | error | off
  const listeners = [];
  let timer = null;

  function conf() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
      return {};
    }
  }

  function saveConf(next) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...conf(), ...next }));
    } catch {}
  }

  function code() {
    return conf().code || "";
  }

  function makeCode() {
    const chars = "abcdefghjkmnpqrstuvwxyz23456789";
    let out = "";
    for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function setState(next) {
    state = next;
    listeners.forEach((fn) => fn(next));
  }

  function onState(fn) {
    listeners.push(fn);
    fn(state);
  }

  async function pull() {
    const c = code();
    if (!c) return null;
    setState("syncing");
    try {
      const res = await fetch(`/api/family?code=${encodeURIComponent(c)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!data.data) {
        setState("idle");
        return null;
      }
      const local = Memory.snapshot();
      const remoteAt = data.updatedAt || data.data.savedAt || "";
      const localAt = local.savedAt || "";
      if (remoteAt > localAt) {
        Memory.restore(data.data);
        saveConf({ lastSyncAt: remoteAt });
        setState("synced");
        return "pulled";
      }
      setState("synced");
      return "local-newer";
    } catch (err) {
      setState("error");
      return null;
    }
  }

  async function push() {
    const c = code();
    if (!c) return null;
    setState("syncing");
    try {
      const res = await fetch("/api/family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: c, data: Memory.snapshot() })
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      saveConf({ lastSyncAt: data.updatedAt || "" });
      setState("synced");
      return data.updatedAt;
    } catch (err) {
      setState("error");
      return null;
    }
  }

  /** 改动后延迟推送，避免每次输入都发请求 */
  function schedulePush() {
    if (!code()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      push();
    }, 2500);
  }

  async function startWith(c) {
    saveConf({ code: c });
    await pull();
    await push();
  }

  function stop() {
    saveConf({ code: "" });
    setState("off");
  }

  return { code, makeCode, setState, onState, pull, push, schedulePush, startWith, stop, get state() { return state; } };
})();
