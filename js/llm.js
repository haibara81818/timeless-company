/* 拾光伴 · 大模型连接层
 *
 * 三种连接方式：
 *   1. 站点代理 /api/chat（推荐，Key 在服务端）
 *   2. 浏览器直连（DeepSeek / 自定义 OpenAI 兼容）
 *   3. 本地 Ollama（http://127.0.0.1:11434）
 *
 * 配置存在 localStorage，只在本机；换设备需要重新填。
 * 任何失败都返回 null，界面回退模板语气。
 */

const LLM = (() => {
  const KEY = "shiguangban.llm.v1";
  let state = "idle"; // idle | ready | down
  let lastError = "";
  const listeners = [];

  const PRESETS = {
    deepseek: {
      label: "DeepSeek（云端）",
      base: "https://api.deepseek.com/chat/completions",
      model: "deepseek-chat",
      needKey: true
    },
    ollama: {
      label: "本地 Ollama",
      base: "http://127.0.0.1:11434/v1/chat/completions",
      model: "qwen2.5:1.5b-instruct",
      needKey: false
    },
    custom: {
      label: "自定义（OpenAI 兼容）",
      base: "",
      model: "",
      needKey: true
    },
    proxy: {
      label: "站点自带代理",
      base: "/api/chat",
      model: "",
      needKey: false
    }
  };

  // 桌面版默认走线上代理：Key 在服务器，评委不用填
  const REMOTE_PROXY = "https://shiguangban.netlify.app/api/chat";
  const IS_DESKTOP = typeof window !== "undefined" && !!window.desktop;

  function load() {
    let saved = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) saved = JSON.parse(raw);
    } catch {}

    // 桌面版：旧配置若指向本地代理，自动纠正为线上代理
    const forceRemote =
      IS_DESKTOP && (!saved || !saved.base || saved.base.indexOf("/api/chat") === 0);
    if (forceRemote) {
      return { provider: "proxy", base: REMOTE_PROXY, model: "", key: "" };
    }
    if (saved) return saved;
    // 默认：同源有 /api/chat 就用代理
    const isHttp = location.protocol.indexOf("http") === 0;
    if (IS_DESKTOP) {
      return { provider: "proxy", base: REMOTE_PROXY, model: "", key: "" };
    }
    return {
      provider: isHttp ? "proxy" : "",
      base: isHttp ? "/api/chat" : "",
      model: "",
      key: ""
    };
  }

  let cfg = load();

  function settings() {
    return { ...cfg, presets: PRESETS };
  }

  function save(next) {
    cfg = { ...cfg, ...next };
    try {
      localStorage.setItem(KEY, JSON.stringify(cfg));
    } catch {}
    setState("idle");
  }

  function clear() {
    cfg = { provider: "", base: "", model: "", key: "" };
    try { localStorage.removeItem(KEY); } catch {}
    setState("idle");
  }

  function onState(fn) {
    listeners.push(fn);
    fn(state);
  }

  function setState(next) {
    state = next;
    listeners.forEach((fn) => fn(next));
  }

  async function request({ base, model, key, messages, temperature, maxTokens, timeout }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout || 15000);
    try {
      const headers = { "Content-Type": "application/json" };
      if (key) headers.Authorization = "Bearer " + key;

      // 站点代理只认 messages
      const isProxy = base.indexOf("/api/chat") === 0 || base.indexOf("/api/chat") === 1;
      const body = isProxy
        ? { messages, temperature: temperature ?? 0.85, max_tokens: maxTokens ?? 80 }
        : {
            model,
            messages,
            temperature: temperature ?? 0.85,
            max_tokens: maxTokens ?? 80,
            stream: false
          };

      const res = await fetch(base, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const text =
        data.reply ||
        data.content ||
        (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ||
        "";
      if (!text.trim()) throw new Error("空回复");
      return text.trim().replace(/^["“]|["”]$/g, "");
    } catch (err) {
      if (err.name === "AbortError") lastError = "请求超时";
      else if (err instanceof TypeError) lastError = "连不上接口（本地文件打开、断网，或地址写错）";
      else lastError = err.message;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function chat(messages, opts = {}) {
    if (!cfg.base) {
      setState("down");
      return null;
    }
    try {
      const text = await request({
        base: cfg.base,
        model: cfg.model,
        key: cfg.key,
        messages,
        temperature: opts.temperature,
        maxTokens: opts.maxTokens,
        timeout: 15000
      });
      setState("ready");
      return text;
    } catch (err) {
      setState("down");
      return null;
    }
  }

  async function test(next) {
    try {
      const text = await request({
        base: next.base,
        model: next.model,
        key: next.key,
        messages: [{ role: "user", content: "只回复两个字：你好" }],
        maxTokens: 20,
        timeout: 15000
      });
      setState("ready");
      return { ok: true, text };
    } catch (err) {
      return { ok: false, error: lastError || err.message };
    }
  }

  return {
    chat, test, save, clear, settings, onState, PRESETS,
    get state() { return state; }
  };
})();
