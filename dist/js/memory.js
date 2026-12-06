/* 拾光伴 · 长期记忆
 *
 * 三层：
 *   1. 事实（facts）：可结构化的长期信息，例如“腿疼”“爱吃折耳根”
 *   2. 事件（events）：某天做过的具体小事，用来说“上次……”
 *   3. 检索（recall）：每次生成前挑出最相关的几条，注入提示词
 *
 * 存储：localStorage（原型阶段）。生产环境应放服务端加密库，
 * 并按“最小必要”原则只取当前任务需要的事实。
 */

const Memory = (() => {
  const KEY = "shiguangban.memory.v1";
  let data = { facts: [], events: [] };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) data = JSON.parse(raw);
    } catch {
      data = { facts: [], events: [] };
    }
    if (!Array.isArray(data.facts)) data.facts = [];
    if (!Array.isArray(data.events)) data.events = [];
    return data;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* 隐私模式等场景忽略 */
    }
  }

  function now() {
    return new Date().toISOString();
  }

  /** 写入一条事实；同 key 视为更新，保留来源历史 */
  function remember({ key, value, kind = "other", source = "", confidence = 0.9, story = "", who = "" }) {
    const existing = data.facts.find((f) => f.key === key && f.status !== "resolved");
    if (existing) {
      existing.value = value;
      existing.lastSeen = now();
      existing.confidence = Math.max(existing.confidence, confidence);
      if (story) existing.story = story;
      if (who) existing.who = who;
      if (source && !existing.sources.includes(source)) existing.sources.push(source);
      save();
      return existing;
    }
    const fact = {
      id: "f_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      key,
      value,
      kind,
      sources: source ? [source] : [],
      story: story || "",
      who: who || "",
      createdAt: now(),
      lastSeen: now(),
      confidence,
      status: "active"
    };
    data.facts.unshift(fact);
    save();
    return fact;
  }

  function resolve(key, note = "") {
    const f = data.facts.find((x) => x.key === key && x.status === "active");
    if (f) {
      f.status = "resolved";
      f.resolvedAt = now();
      f.note = note;
      save();
    }
  }

  function forget(id) {
    data.facts = data.facts.filter((f) => f.id !== id);
    save();
  }

  /** 记一条人生锚点（故事），用于“情境化提问” */
  function rememberAnchor(story, who = "她本人", source = "") {
    return remember({
      key: "anchor." + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      value: story.slice(0, 18),
      kind: "anchor",
      source: source || story,
      story,
      who
    });
  }

  function anchors() {
    return data.facts.filter((f) => f.kind === "anchor" && f.status === "active");
  }

  function logEvent(text, task = "") {
    data.events.unshift({ id: "e_" + Date.now(), text, task, at: now() });
    if (data.events.length > 50) data.events.pop();
    save();
  }

  /** 生成前检索：活跃事实 + 最近事件，控制在 10 条以内 */
  function recall(limit = 8) {
    const facts = data.facts
      .filter((f) => f.status === "active")
      .sort((a, b) => (a.lastSeen < b.lastSeen ? 1 : -1))
      .slice(0, limit)
      .map((f) => ({
        kind: f.kind,
        text: f.story || f.value,
        from: f.sources[f.sources.length - 1] || "",
        seen: f.lastSeen.slice(0, 10)
      }));
    const events = data.events.slice(0, 3).map((e) => ({ text: e.text, at: e.at.slice(0, 10) }));
    return { facts, events };
  }

  /** 从一句话里抽取事实（规则版，离线可用） */
  function extract(sentence) {
    const out = [];
    const s = sentence.trim();
    if (!s) return out;

    if (/腿|膝盖|腰|肩|脖子|疼|酸|麻/.test(s)) {
      const part = (s.match(/腿|膝盖|腰|肩|脖子/) || ["身体"])[0];
      const feels = (s.match(/疼|酸|麻/) || ["不舒服"])[0];
      out.push({ key: "health.pain", value: `${part}${feels}`, kind: "health", source: s });
    }
    if (/睡不好|失眠|睡不着|醒得早/.test(s)) {
      out.push({ key: "health.sleep", value: "最近睡不好", kind: "health", source: s });
    }
    if (/血压|高压|低压/.test(s)) {
      out.push({ key: "health.bp", value: "血压需要留意", kind: "health", source: s });
    }
    if (/想吃|馋|想吃点|爱吃/.test(s)) {
      const food = (s.match(/想吃(点)?([^，。！？\s]{1,6})/) || [])[2];
      out.push({
        key: "pref.food",
        value: food ? `想吃${food}` : "想吃点顺口的",
        kind: "preference",
        source: s
      });
    }
    if (/小敏|女儿|儿子|孙子|外孙/.test(s)) {
      const who = (s.match(/小敏|女儿|儿子|孙子|外孙/) || ["家人"])[0];
      out.push({ key: "relation." + who, value: `常惦记${who}`, kind: "relation", source: s });
    }
    if (/听戏|锁麟囊|京剧|越剧|黄梅/.test(s)) {
      out.push({ key: "pref.opera", value: "爱听戏", kind: "preference", source: s });
    }
    return out;
  }

  function all() {
    return data;
  }

  /** 导出整份记忆，用于同步/备份 */
  function snapshot() {
    return { facts: data.facts, events: data.events, savedAt: new Date().toISOString() };
  }

  /** 用远端快照覆盖本地 */
  function restore(snap) {
    if (!snap || !Array.isArray(snap.facts)) return false;
    data = { facts: snap.facts, events: Array.isArray(snap.events) ? snap.events : [] };
    save();
    return true;
  }

  return { load, save, remember, rememberAnchor, anchors, resolve, forget, logEvent, recall, extract, all, snapshot, restore };
})();
