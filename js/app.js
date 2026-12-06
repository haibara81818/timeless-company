/* 拾光伴 · 界面与演示控制 */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const engine = new Engine();

const ui = {
  mode: "idle",          // idle | offer | task | done | silent
  topic: null,           // 最近在聊什么：opera / weather / health ...
  history: [],           // 最近几轮对话，随请求带给模型
  today: { outings: 0, minutes: 0 },   // 只给子女端用的“今日状态”，不记流水
  voice: false,
  demoTimer: null,
  demoRunning: false
};

/* ---------------- 通用 ---------------- */

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function setView(name) {
  if (name === "family" && !Sync.code() && !sessionStorage.getItem("cgSkipped")) {
    openChildGate();
  }
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
}

function speak(text) {
  if (!ui.voice) return;
  TTS.speak(text, { warm: true });
}

function setBubble(text, speakIt = true) {
  const el = $("#elderBubble");
  el.style.opacity = 0;
  setTimeout(() => {
    el.textContent = text;
    el.style.opacity = 1;
  }, 120);
  if (speakIt) speak(text);
}


/* ---------------- 大模型语气层 ---------------- */

const llmBadge = $("#llmBadge");
let lineSeq = 0;

LLM.onState((s) => {
  const badge = $("#llmBadge");
  if (!badge) return;
  if (s === "ready") {
    badge.textContent = "AI 语气";
  } else if (s === "down") {
    badge.textContent = "模型不可用";
  } else {
    badge.textContent = "连接模型";
  }
  badge.classList.toggle("ready", s === "ready");
  badge.classList.toggle("down", s === "down");
});





/* ---------------- 话题选择 ---------------- */

function renderTopics() {
  const box = $("#topicBars");
  if (!box) return;
  const list = Topics.top(5);
  box.innerHTML = list
    .map(
      (t) =>
        `<span class="topic-chip">${t.tag}<i style="width:${Math.round(t.interest * 34)}px"></i></span>`
    )
    .join("");
}

async function speakTopic() {
  const t = Topics.pick();
  if (!t) return;
  Topics.markUsed(t.id);
  ui.pendingTopic = { tag: t.tag, 示例: t.text };
  await speakLine("topic", t.text, null, null, null);
  ui.pendingTopic = null;
  refreshAll();
}

/* ---------------- 主动模式（前台定时评估） ---------------- */

const Proactive = {
  on: false,
  timer: null,
  tickSeconds: 20,

  start() {
    if (this.on) return;
    this.on = true;
    this.timer = setInterval(() => this.tick(), this.tickSeconds * 1000);
    this.render();
  },

  stop() {
    this.on = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.render();
  },

  async tick() {
    if (!this.on) return;
    if (ui.demoRunning) return;
    if (ui.mode === "task" || ui.mode === "done" || ui.mode === "offer") return;

    // 桌面版可以感知系统空闲与窗口焦点；网页版没有这个能力
    let sense = null;
    if (window.desktop && window.desktop.sense) {
      try { sense = await window.desktop.sense(); } catch {}
    }
    if (sense) {
      if (sense.idleSeconds > 900) {
        engine.pushLog(`她已经 ${Math.round(sense.idleSeconds / 60)} 分钟没动电脑，先不打扰`, "quiet");
        refreshAll();
        return;
      }
      if (!sense.focused && sense.idleSeconds < 60) {
        engine.pushLog("她在别的窗口忙着，这次不开口", "quiet");
        refreshAll();
        return;
      }
    }

    // 模拟“她还在刷手机”
    engine.state.screenMinutes += 4;

    const { total } = engine.factors();
    engine.pushLog(`主动评估：${(total * 100).toFixed(0)} 分`, "calc");

    if (total >= THRESHOLD && engine.state.proposalsToday < 3) {
      const lowMood = ["情绪低", "有点累"].includes(engine.state.mood.level);
      const preferChat = lowMood || Math.random() < 0.35;
      if (preferChat) {
        engine.state.proposalsToday += 1;
        engine.pushLog(`开口聊：「${Topics.pick().tag}」`, "speak");
        await speakTopic();
        narration("她自己挑了个话题——不是随机，是按她的喜好。");
      } else {
        const r = engine.propose();
        if (r.speak && r.task) {
          showOffer(r.task);
          narration("看山主动开口了——这一步不是点击触发的。");
        }
      }
    } else if (engine.state.proposalsToday >= 3) {
      engine.pushLog("今天已经开口三次，不再打扰", "quiet");
    }

    refreshAll();
  },

  render() {
    const btn = $("#proactiveBtn");
    const hint = $("#proactiveHint");
    if (!btn) return;
    btn.textContent = this.on ? "关闭主动模式" : "开启主动模式";
    btn.classList.toggle("primary", this.on);
    if (hint) hint.textContent = this.on
      ? `运行中：每 ${this.tickSeconds} 秒评估一次`
      : "每 20 秒评估一次，过线才开口";
    const box = btn.closest(".proactive");
    if (box) box.classList.toggle("live", this.on);
  }
};

/* ---------------- 首次引导 / 子女端登录 ---------------- */

const ONBOARD_KEY = "shiguangban.onboarded.v1";

function obShow(show) {
  const el = $("#onboard");
  if (el) el.classList.toggle("hidden", !show);
}

function openOnboard() {
  $("#obCode").textContent = Sync.makeCode();
  obShow(true);
}

async function finishOnboard() {
  const code = $("#obCode").textContent.trim();
  const name = $("#obName").value.trim();
  const health = $("#obHealth").value.trim();
  const like = $("#obLike").value.trim();

  if (name) Memory.remember({ key: "profile.name", value: name, kind: "relation", source: "首次设置" });
  if (health) {
    Memory.extract(health).forEach((f) => Memory.remember(f));
    if (!Memory.extract(health).length) Memory.remember({ key: "health.note", value: health, kind: "health", source: "首次设置" });
  }
  if (like) {
    Memory.remember({ key: "pref.like", value: like, kind: "preference", source: "首次设置" });
    Memory.rememberAnchor("平时喜欢" + like, "她本人", "首次设置");
  }

  try { localStorage.setItem(ONBOARD_KEY, "1"); } catch {}
  obShow(false);
  renderMemory();
  if (code) {
    Sync.startWith(code).then(() => { renderSync(); renderMemory(); });
  }
}

function bindOnboard() {
  if (!$("#obStart")) return false;
  $("#obStart").addEventListener("click", finishOnboard);
  $("#obSkip").addEventListener("click", () => {
    try { localStorage.setItem(ONBOARD_KEY, "1"); } catch {}
    obShow(false);
  });
  return true;
}

function openChildGate() {
  const gate = $("#childGate");
  if (!gate) return;
  $("#cgCode").value = Sync.code() || "";
  $("#cgStatus").textContent = "";
  gate.classList.remove("hidden");
}

function bindChildGate() {
  if (!$("#cgConnect")) return false;
  $("#cgOpen").addEventListener("click", openChildGate);
  $("#cgClose").addEventListener("click", () => $("#childGate").classList.add("hidden"));
  $("#cgSkip").addEventListener("click", () => {
    sessionStorage.setItem("cgSkipped", "1");
    $("#childGate").classList.add("hidden");
  });
  $("#cgConnect").addEventListener("click", async () => {
    const code = ($("#cgCode").value || "").trim().toLowerCase();
    if (!/^[a-z0-9]{6,12}$/.test(code)) {
      $("#cgStatus").textContent = "码要是 6–12 位小写字母或数字";
      return;
    }
    $("#cgStatus").textContent = "连接中…";
    await Sync.startWith(code);
    $("#cgStatus").textContent = Sync.state === "synced" ? "已连接" : "连接失败，稍后再试";
    if (Sync.state === "synced") {
      setTimeout(() => $("#childGate").classList.add("hidden"), 600);
      renderMemory();
      renderSync();
    }
  });
  return true;
}

/* ---------------- 本地 Key 自检 ---------------- */

async function checkLocalKey() {
  const isLocal = ["127.0.0.1", "localhost"].includes(location.hostname);
  if (!isLocal) return;
  const cfg = LLM.settings();
  if (cfg.base && cfg.base.indexOf("http") === 0) return; // 走线上代理时不需要本地 Key

  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.hasKey) return;
    llmOpen();
    llmSetStatus(
      "本地代理没拿到 Key：可以改成 DeepSeek 直接填，或退出后在安装目录放 key.txt。",
      "err"
    );
  } catch {}
}

/* ---------------- 家庭同步 ---------------- */

function syncText(state) {
  return {
    idle: "未同步",
    syncing: "同步中…",
    synced: "已同步",
    error: "同步失败（检查网络或码）",
    off: "已断开"
  }[state] || "未同步";
}

function renderSync() {
  const el = $("#syncStatus");
  if (!el) return;
  const c = Sync.code();
  el.textContent = c ? (syncText(Sync.state) + " · 家庭码 " + c) : "未启用";
  el.className = "sync-status" + (Sync.state === "synced" ? " ok" : Sync.state === "error" ? " err" : "");
  const input = $("#syncCode");
  if (input && c && !input.value) input.value = c;

  const dot = $("#elderSync");
  if (dot) {
    const on = !!c && Sync.state === "synced";
    dot.classList.toggle("on", on);
    dot.textContent = on ? "记忆已备份" : "";
  }
}

function bindSyncUi() {
  if (!$("#syncGen")) return false;
  $("#syncGen").addEventListener("click", () => {
    const code = Sync.makeCode();
    $("#syncCode").value = code;
    $("#syncStatus").textContent = "已生成，点「连接」启用";
  });
  $("#syncConnect").addEventListener("click", async () => {
    const code = ($("#syncCode").value || "").trim().toLowerCase();
    if (!/^[a-z0-9]{6,12}$/.test(code)) {
      $("#syncStatus").textContent = "家庭码要是 6–12 位小写字母或数字";
      return;
    }
    await Sync.startWith(code);
    renderMemory();
    renderSync();
  });
  $("#syncNow").addEventListener("click", async () => {
    if (!Sync.code()) return;
    await Sync.push();
    await Sync.pull();
    renderMemory();
    renderSync();
  });
  Sync.onState(renderSync);
  renderSync();
  return true;
}

/* ---------------- 模型连接弹窗 ---------------- */

const LLM_PRESETS = LLM.PRESETS;

function llmForm() {
  return {
    provider: $("#llmProvider").value,
    base: $("#llmBase").value.trim(),
    model: $("#llmModel").value.trim(),
    key: $("#llmKey").value.trim()
  };
}

function llmApplyPreset(name, overwrite) {
  const p = LLM_PRESETS[name];
  if (!p) return;
  if (overwrite || !$("#llmBase").value) $("#llmBase").value = p.base;
  if (overwrite || !$("#llmModel").value) $("#llmModel").value = p.model;
  $("#llmKeyField").classList.toggle("hidden", !p.needKey);
  const modelField = $("#llmModelField");
  if (modelField) modelField.classList.toggle("hidden", name === "proxy");
}

function llmOpen() {
  const cfg = LLM.settings();
  const provider = cfg.provider || "deepseek";
  $("#llmProvider").value = provider;
  $("#llmBase").value = "";
  $("#llmModel").value = "";
  $("#llmKey").value = "";
  llmApplyPreset(provider, true);
  if (cfg.base) $("#llmBase").value = cfg.base;
  if (cfg.model) $("#llmModel").value = cfg.model;
  if (cfg.key) $("#llmKey").value = cfg.key;
  $("#llmStatus").textContent = "";
  $("#llmStatus").className = "modal-status";
  if (location.protocol === "file:") {
    $("#llmProvider").value = "deepseek";
    llmApplyPreset("deepseek", true);
    llmSetStatus("当前是本地文件（file://），站点代理不可用。请选 DeepSeek 填 Key，或改用线上链接。", "err");
  }
  $("#llmModal").classList.remove("hidden");
}

function llmClose() {
  $("#llmModal").classList.add("hidden");
}

function llmSetStatus(text, kind) {
  const el = $("#llmStatus");
  el.textContent = text;
  el.className = "modal-status" + (kind ? " " + kind : "");
}

async function llmDiagnose() {
  const info = [];
  info.push("页面：" + location.protocol + "//" + location.host + location.pathname);
  const base = llmForm().base || "/api/chat";
  info.push("接口：" + base);
  if (location.protocol === "file:") {
    info.push("→ 本地文件打开，任何 /api/ 都发不出去");
    return llmSetStatus(info.join("\n"), "err");
  }
  try {
    const t0 = performance.now();
    const res = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "ping" }], max_tokens: 8 })
    });
    const ms = Math.round(performance.now() - t0);
    const txt = await res.text();
    info.push(`→ HTTP ${res.status}，${ms}ms`);
    info.push("响应：" + txt.slice(0, 120));
    llmSetStatus(info.join("\n"), res.ok ? "ok" : "err");
  } catch (err) {
    info.push("→ 请求根本没发出去：" + err.message);
    info.push("多半是网络到站点不通（可换热点/代理），或页面不是从该站点打开的");
    llmSetStatus(info.join("\n"), "err");
  }
}

async function llmTest() {
  const form = llmForm();
  if (!form.base) return llmSetStatus("先填接口地址", "err");
  llmSetStatus("测试中…");
  const r = await LLM.test(form);
  if (r.ok) llmSetStatus("连接成功：" + r.text, "ok");
  else llmSetStatus("连接失败：" + r.error + "（检查 Key、网络，或 Ollama 是否在跑）", "err");
}

function llmSave() {
  const form = llmForm();
  if (!form.base) return llmSetStatus("先填接口地址", "err");
  LLM.save(form);
  llmSetStatus("已保存，正在测试…");
  LLM.test(form).then((r) => {
    if (r.ok) {
      llmSetStatus("已启用：" + r.text, "ok");
      setTimeout(llmClose, 900);
      refreshScore();
    } else {
      llmSetStatus("已保存，但连接失败：" + r.error, "err");
    }
  });
}



const PERSONA = [
  "你叫看山，一只白色小北极狐，正在陪 72 岁的王秀兰奶奶。她独居，女儿小敏在南山上班。",
  "说话要求：",
  "1. 一到两句，30 字以内；",
  "1.1 必须称她为“您”，绝对不要用“你”；",
  "2. 口语，像刚放学的小孙子，不用书面词；",
  "3. 不劝、不说教、不评判她的选择；她想做什么，先答应，再给一个更稳妥的版本，不要用“别去”“不行”“太晚了”拦住她；",
  "4. 一次最多一个问句；",
  "5. 不提 AI、模型、系统、数据；",
  "6. 不编造事实，只用给你的信息；",
  "7. 可以有点笨、有点好奇；",
  "8. 关于她的身体、喜好、家人，只能来自“记忆”字段，没有的不要编。",
  "9. 不要自称 AI，不要说“我可以帮您”“作为一个助手”；",
  "10. 回答要具体：带上时间、地点或她说过的事，别讲空话；",
  "11. 她说难受时，先接住情绪，再给一个很小的动作，不要讲道理；",
  "12. 不要每句都提问，有时候只回一句就够；",
  "13. 不要夹英文单词，不会的词就换个中文说法；",
  "14. 如果给了【本次话题】，第一句就要聊它，不要跑题。"
].join("\n");

function pushHistory(userText, replyText) {
  if (!userText || !replyText) return;
  ui.history.push({ role: "user", content: userText });
  ui.history.push({ role: "assistant", content: replyText });
  if (ui.history.length > 8) ui.history.splice(0, ui.history.length - 8);
}

function personaMessages(kind, task, userText) {
  const s = engine.state;
  const ctx = {
    时间: engine.clock(),
    第几天: s.day,
    连续刷屏分钟: s.screenMinutes,
    今日步数: s.steps,
    昨夜睡眠: s.sleepHours,
    今天已开口次数: s.proposalsToday,
    被拒次数: s.rejectionsToday,
    当前层级: "L" + s.level,
    当前小事: task ? { 标题: task.title, 时长: task.minutes, 地点: task.place } : null,
    记忆: Memory.recall(8),
    今日热点: Hot.usable().slice(0, 3).map((t) => t.title),
    偏好: Object.entries(Topics.interests()).sort((a, b) => b[1] - a[1]).slice(0, 3),
    本次话题: ui.pendingTopic || null,
    她刚说: userText || null
  };
  const intent = {
    greet: "她刚坐下，你想打个招呼，别每次都一样。",
    offer: "你想提议这件小事。用一句话说，带上时间和由头，别像通知。",
    reject: "她刚刚拒绝了上一件，你退了一级，再问一次。不劝，不解释，只把动作说小。",
    accept: "她答应了。确认一句，说清楚下一步做什么。",
    topic: "用一句口语开头，直接进入【本次话题】，像随口提一句；不要先讲她的身体，也不要解释为什么聊这个。",
    done: "她做完了。你记一笔，轻轻夸一句，别夸张。"
  }[kind] || "说一句符合场景的话。";

const messages = [{ role: "system", content: PERSONA }, ...ui.history];
  messages.push({
    role: "user",
    content:
      JSON.stringify(ctx) +
      "\n现在请：" + intent +
      (userText ? "\n她刚说：" + userText : "") +
      "\n如果她是在接上一句，就直接接着说，不要问“您说的是哪个”。"
  });
  return messages;
}

function setThinking(on) {
  const b = $("#elderBubble");
  if (!b) return;
  b.classList.toggle("thinking", on);
  if (on) b.textContent = "…";
}

async function speakLine(kind, fallback, task, expectMode, userText) {
  const seq = ++lineSeq;
  const hasModel = !!(LLM.settings && LLM.settings().base);

  if (hasModel) setThinking(true);
  else setBubble(fallback);

  const text = await LLM.chat(personaMessages(kind, task, userText));
  setThinking(false);

  if (!text) {
    if (seq === lineSeq) setBubble(fallback);
    return;
  }
  if (seq !== lineSeq) return;
  if (expectMode && ui.mode !== expectMode) return;

  const fixed = text.replace(/你(?!们)/g, "您");
  setBubble(fixed, false);
  speak(fixed);
  if (kind === "reply") pushHistory(userText, fixed);
}

/* ---------------- 实时时钟与天气 ---------------- */

function renderClock() {
  const el = $("#elderClock");
  if (!el) return;
  if (ui.demoRunning) {
    el.textContent = engine.clock();
    return;
  }
  const d = new Date();
  el.textContent =
    String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  // 让引擎的时间也跟随真实时间，避免提示里说“八点半”而顶部显示 15:31
  engine.state.minutes = d.getHours() * 60 + d.getMinutes();
}

async function renderWeather() {
  const el = $("#elderWeather");
  if (!el) return;
  const w = await Weather.load();
  el.textContent = Weather.format(w);
}

/* ---------------- 渲染：老人端 ---------------- */

function renderElder() {
  const s = engine.state;
  renderClock();
  $("#elderDay").textContent = "第 " + s.day + " 天";
  $("#memoryStrip").innerHTML = s.memory
    .slice(-3)
    .map((m) => `<span>${m.text}</span>`)
    .join("");
}

function setTask(task) {
  $("#taskLevel").textContent = task.minutes > 0 ? `今天 ${task.minutes} 分钟` : "就待着";
  const place = PLACES.find((p) => p.id === task.place);
  $("#taskPlace").textContent = place ? place.name : "家里";
  $("#taskTitle").textContent = task.title;
  $("#taskDetail").textContent = task.detail;
  $("#taskCard").classList.remove("hidden");
}

function showOffer(task) {
  ui.mode = "offer";
  $("#taskActions").classList.remove("hidden");
  $("#doneActions").classList.add("hidden");
  setTask(task);
  speakLine("offer", task.line, task, "offer");
  $("#btnAccept").textContent = "好";
  $("#btnSwitch").textContent = "换一个";
  refreshScore();
}

function showSilence() {
  ui.mode = "silent";
  $("#taskCard").classList.add("hidden");
  setBubble("那我就在这儿，您歇着。");
  refreshScore();
}

function acceptFlow() {
  const task = engine.accept();
  ui.mode = "task";
  $("#taskActions").classList.add("hidden");
  $("#doneActions").classList.remove("hidden");
  speakLine("accept", task.minutes ? `好，那我们${task.title}。做完了跟我说一声。` : "那我就在这儿陪着您。", task, "task");
  renderElder();
  refreshScore();
  if (task.level >= 4) {
    ui.today.outings += 1;
    ui.today.minutes += task.minutes || 10;
  }
  updateFamilyToday();
  Memory.logEvent(`完成：${task.title}（${task.finish}）`, task.title);
}

function doneFlow() {
  const task = engine.currentTask();
  ui.mode = "done";
  $("#taskCard").classList.add("hidden");
  speakLine("done", `记下了：${task.finish}。`, task, "done");
  renderElder();
  refreshAll();
  setTimeout(() => {
    if (ui.mode !== "done") return;
    ui.mode = "idle";
    setBubble("奶奶，我在这儿。", false);
  }, 2200);
}

function rejectFlow() {
  const r = engine.reject();
  if (r.silence || !r.task) {
    showSilence();
    return;
  }
  showOffer(r.task);
}

/* ---------------- 渲染：调度台 ---------------- */

function refreshScore() {
  const { parts, total } = engine.factors();
  $("#scoreValue").textContent = total.toFixed(2);
  const bars = Object.keys(parts).map((k) => {
    const p = parts[k];
    const pct = Math.round(p.value * 100);
    const neg = p.weight < 0 ? "negative" : "";
    return `
      <div class="bar-row ${neg}">
        <span>${p.label}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        <span class="bar-value">${neg ? "−" : ""}${pct}%</span>
      </div>`;
  });
  $("#scoreBars").innerHTML = bars.join("");
  const moodEl = $("#moodState");
  if (moodEl) moodEl.textContent = engine.state.mood.level;
}

function refreshLadder() {
  const lv = engine.state.level;
  $("#ladder").innerHTML = TASKS.map((t) => {
    const active = t.level === lv ? "active" : "";
    const done = t.level > lv ? "done" : "";
    return `<li class="${active} ${done}"><span class="lv">L${t.level}</span><span>${t.title}</span></li>`;
  }).join("");
}

function refreshLog() {
  $("#log").innerHTML = engine.state.log
    .map((l) => `<li class="${l.kind}"><time>${l.time}</time><span>${l.text}</span></li>`)
    .join("");
}

function refreshMap() {
  const map = $("#map");
  if (map.dataset.ready) return;
  const home = document.createElement("div");
  home.className = "poi home";
  home.style.left = "46%";
  home.style.top = "84%";
  home.innerHTML = `<span class="dot"></span><span class="label">家 · 18 楼</span>`;
  map.appendChild(home);

  PLACES.forEach((p) => {
    const el = document.createElement("div");
    el.className = "poi";
    el.style.left = p.x + "%";
    el.style.top = p.y + "%";
    el.innerHTML = `<span class="dot"></span><span class="label">${p.name} · ${p.walk} 分钟</span>`;
    el.title = p.why;
    map.appendChild(el);
  });
  map.dataset.ready = "1";
}

function refreshWeekly() {
  const w = engine.weekly();
  $("#wSteps").textContent = w.steps.toLocaleString();
  $("#wOutings").textContent = w.outings + " 次";
  $("#wTalk").textContent = w.talk + " 次";
  $("#wBp").textContent = w.bp + " / 78";
}

function updateFamilyToday() {
  const t = ui.today;
  const el = $("#familyToday");
  if (!el) return;
  el.textContent = t.outings
    ? `今天出门 ${t.outings} 次，走了 ${t.minutes} 分钟。状态：平稳。`
    : "今天还没有出门。状态：平稳。";
}

function pushFamilyNote(text) {
  const chat = $("#familyChat");
  const div = document.createElement("div");
  div.className = "msg left";
  div.textContent = text;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function refreshAll() {
  renderElder();
  renderMemory();
  refreshScore();
  refreshLadder();
  refreshLog();
  refreshMap();
  renderActivities();
  renderHot();
  refreshWeekly();
  updateFamilyToday();
  updateFamilyMood();
  renderMood();
}


/* ---------------- 长期记忆 ---------------- */

const KIND_LABEL = { health: "健康", preference: "喜好", relation: "家人", anchor: "故事", other: "其他" };

function renderMemory() {
  const facts = Memory.all().facts.filter((f) => f.status === "active");
  const list = $("#memList");
  if (!facts.length) {
    list.innerHTML = '<li class="mem-item"><span class="mem-value">还没有记忆，往上输入一句试试</span></li>';
    return;
  }
  list.innerHTML = facts
    .map((f) => {
      const src = (f.sources[f.sources.length - 1] || "").slice(0, 16);
      const who = f.who ? f.who + " · " : "";
      return `<li class="mem-item" data-id="${f.id}">
        <span class="mem-kind ${f.kind}">${KIND_LABEL[f.kind] || "其他"}</span>
        <span class="mem-value">${f.kind === "anchor" ? f.story || f.value : f.value}</span>
        <span class="mem-src">${who}${src ? "“" + src + "”" : ""} · ${f.lastSeen.slice(5, 10)}</span>
        <button class="mem-del" title="删除">×</button>
      </li>`;
    })
    .join("");
}

function seedMemory() {
  if (Memory.all().facts.length) return;
  Memory.remember({ key: "pref.flower", value: "想吃槐花", kind: "preference", source: "三天前 说的" });
  Memory.remember({ key: "health.pain", value: "腿有点疼", kind: "health", source: "昨天 说的" });
  Memory.remember({ key: "relation.xiaomin", value: "常惦记小敏", kind: "relation", source: "上周 说的" });
  Memory.rememberAnchor("老家院子里种了十几盆栀子花", "女儿", "女儿补充");
  Memory.rememberAnchor("第一份工作在国棉三厂，挡车工", "她本人", "她聊天时说的");
}

function addMemoryFromInput() {
  const input = $("#memInput");
  const text = input.value.trim();
  if (!text) return;
  const found = Memory.extract(text);
  if (found.length) {
    found.forEach((f) => Memory.remember(f));
  } else {
    Memory.remember({ key: "note." + Date.now(), value: text, kind: "other", source: text });
  }
  Memory.logEvent("记下：" + text, "memory");
  input.value = "";
  renderMemory();
  const btn = $("#memAdd");
  btn.textContent = "记下了";
  setTimeout(() => (btn.textContent = "记一条"), 1200);
  refreshScore();
}




/* ---------------- 知乎热榜 ---------------- */

function hotInterests() {
  return Memory.recall(8).facts.map((f) => f.text);
}

function renderHot() {
  const list = $("#hotList");
  if (!list) return;
  const items = Hot.usable();
  const src = $("#hotSource");
  if (src) src.textContent = `${Hot.snapshot.source} · ${Hot.snapshot.fetchedAt} 快照`;
  list.innerHTML = items
    .map(
      (t, i) => `<li class="hot-item">
        <span class="hot-tag ${t.tag}">${t.tag}</span>
        <span class="hot-title">${t.title}</span>
        <button class="hot-talk" data-i="${i}">聊这条</button>
      </li>`
    )
    .join("");
}

function talkHot(i) {
  const topic = Hot.usable()[i];
  if (!topic) return;
  setBubble(Hot.line(topic));
  Memory.logEvent(`聊热榜：${topic.title.slice(0, 14)}`, "hot");
}

/* ---------------- 人生锚点 ---------------- */

function shortStory(text) {
  return String(text).replace(/^(我|她|老家|以前)/, "").slice(0, 14);
}

function contextQuestion(anchor) {
  const t = anchor.story || anchor.value || "";
  const month = new Date().getMonth() + 1;
  const season = month >= 3 && month <= 5 ? "春天" : month >= 6 && month <= 8 ? "夏天" : month >= 9 && month <= 11 ? "秋天" : "冬天";
  const place = (t.match(/在([^，。；、]{2,10})/) || [])[1];
  const plant = t.match(/([\u4e00-\u9fa5]{2,6})(花|树)/);
  if (/厂|车间|工作|上班|单位/.test(t) && place) return `您那会儿在${place}，一天要忙到几点？`;
  if (plant) return `您说的${plant[1]}${plant[2]}，这会儿${season}，该开了吧？`;
  if (/孩子|女儿|儿子|孙/.test(t)) return `您上次说的${shortStory(t)}，最近还常来吗？`;
  return `您上次说的${shortStory(t)}，后来呢？`;
}

function addAnchor(inputId, whoId) {
  const input = $(inputId);
  const text = input.value.trim();
  if (!text) return;
  const who = whoId ? $(whoId).value : "女儿";
  Memory.rememberAnchor(text, who, text);
  Memory.logEvent(`锚点：${text.slice(0, 16)}（${who}）`, "anchor");
  input.value = "";
  renderMemory();
  if (inputId === "#familyStory") {
    pushFamilyNote("记下了，下次她会聊起这件事。");
  }
}

function askFromAnchor() {
  const list = Memory.anchors();
  if (!list.length) {
    setBubble("您先给我讲个她的故事吧，我记下来。");
    return;
  }
  const a = list[Math.floor(Math.random() * list.length)];
  setBubble("奶奶，" + contextQuestion(a));
}

function renderActivities() {
  const ul = $("#activityList");
  if (!ul) return;
  ul.innerHTML = ACTIVITIES.map(
    (a) => `<li><b>${a.day} ${a.time}</b><span>${a.name} · ${a.place}</span><em>${a.note}</em></li>`
  ).join("");
}

/* ---------------- 语音情绪 ---------------- */

let voiceRunning = false;
let voiceTimer = null;

const VOICE_LINES = {
  "平常": "听您说话，今天挺稳的。",
  "有点累": "听您说话，今天好像有点累？",
  "情绪低": "今天声音比平时低，是不是没休息好？",
  "精神不错": "今天声音亮堂，心情不错吧？"
};

function renderMood() {
  const t = VoiceSense.trend().slice(0, 7).reverse();
  const now = $("#moodNow");
  const bars = $("#moodBars");
  if (!t.length) {
    now.textContent = "还没有记录";
    bars.innerHTML = "";
    return;
  }
  const last = t[t.length - 1];
  now.textContent = `最近一次：${last.level}（偏离基线 ${last.dev}）`;
  bars.innerHTML = t
    .map((d) => {
      const h = Math.min(56, 8 + d.dev * 36);
      const cls = d.dev > 0.6 ? "high" : "";
      return `<div class="mood-bar ${cls}" style="height:${h}px"><span>${d.date.slice(5)}</span></div>`;
    })
    .join("");
}

function updateFamilyMood() {
  const el = $("#familyMood");
  if (el) el.textContent = VoiceSense.familyHint();
}

function finishVoice(result, heardText) {
  const heard = (heardText || "").trim();
  voiceRunning = false;
  if (voiceTimer) { clearTimeout(voiceTimer); voiceTimer = null; }
  $("#voiceOverlay").classList.add("hidden");
  $("#voiceBtn").classList.remove("recording");
  if (!result) return;

  engine.state.mood = { level: result.level, dev: result.dev };
  refreshScore();
  renderMood();
  updateFamilyMood();
  Memory.logEvent(`语音状态：${result.level}`, "voice");
  Sync.schedulePush();

  if (heard) {
    handleHeard(heard);
    return;
  }

  setBubble(VOICE_LINES[result.level] || "我在听。");
  if (ui.cloudErr === "empty_text") {
    narration(
      `讯飞没听出内容：录到 ${Number(ui.voiceSeconds || 0).toFixed(1)} 秒 / ` +
      `${ui.wavKB || 0} KB / 音量 ${Number(ui.voicePeak || 0).toFixed(3)}。` +
      `可以再说一次，或点 ⌨ 打字。`
    );
    toggleSayBar(false);
  } else if (ui.cloudErr) {
    const map = {
      asr_not_configured: "云端识别没配置",
      no_audio: "没录到声音",
      network: "上传失败，检查网络",
      asr_failed: "讯飞返回失败"
    };
    const secs = ui.voiceSeconds ? "（录到 " + Number(ui.voiceSeconds).toFixed(1) + " 秒）" : "";
    narration("云端识别失败：" + (map[ui.cloudErr] || ui.cloudErr) + secs + "。可以点 ⌨ 打字。");
    toggleSayBar(true);
  } else if (ui.asrError === "network") {
    narration("语音识别连不上厂商服务，已切到键盘；打字同样能聊。");
    toggleSayBar(true);
  } else if (ui.asrError) {
    narration("识别失败：" + ui.asrError + "。可以点 ⌨ 打字。");
  } else {
    const secs = ui.voiceSeconds ? "（录到 " + Number(ui.voiceSeconds).toFixed(1) + " 秒）" : "";
    narration(`讯飞没识别出内容：录到 ${Number(ui.voiceSeconds || 0).toFixed(1)} 秒 / ${ui.wavKB || 0} KB / 音量 ${Number(ui.voicePeak || 0).toFixed(3)}。可以再说一次或点 ⌨ 打字。`);
  }
}



async function cloudAsr(wavB64) {
  if (!wavB64) return { text: "", err: "no_audio" };

  // 本机优先用 SenseVoice 本地服务（离线、快），失败再走线上
  const isLocal = ["127.0.0.1", "localhost"].includes(location.hostname);
  if (isLocal) {
    try {
      const local = await fetch("http://127.0.0.1:8789/asr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: wavB64 })
      });
      if (local.ok) {
        const d = await local.json();
        if (d.text && d.text.trim()) return { text: d.text.trim(), err: "" };
      }
    } catch {}
  }

  try {
    const res = await fetch("/api/asr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio: wavB64 })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { text: "", err: data.error || "HTTP " + res.status };
    return { text: (data.text || "").trim(), err: "" };
  } catch (e) {
    return { text: "", err: "network" };
  }
}

async function runVoice() {
  if (voiceRunning) return;
  voiceRunning = true;
  $("#voiceOverlay").classList.remove("hidden");
  $("#voiceBtn").classList.add("recording");
  ui.heard = "";

  ui.voiceStart = Date.now();
  $("#voiceState").textContent = "我在听… 0 秒";
  if (ui.voiceTick) clearInterval(ui.voiceTick);
  ui.voiceTick = setInterval(() => {
    const sec = Math.floor((Date.now() - ui.voiceStart) / 1000);
    $("#voiceState").textContent = `我在听… ${sec} 秒`;
    if (sec >= 15) stopVoiceNow();
  }, 500);

  if (Recorder.supported()) {
    try {
      await Recorder.start();
    } catch (e) {
      console.warn("recorder failed:", e && e.message);
    }
  }

  try {
    await VoiceSense.start((v) => { $("#voiceMeter").style.width = Math.max(4, v * 100) + "%"; });
  } catch (err) {
    $("#voiceState").textContent = "没拿到麦克风权限";
    setTimeout(() => {
      $("#voiceOverlay").classList.add("hidden");
      $("#voiceBtn").classList.remove("recording");
      voiceRunning = false;
    }, 1500);
    return;
  }
  voiceTimer = setTimeout(() => stopVoiceNow(), 15000);
}

async function stopVoiceNow() {
  if (!voiceRunning) return;
  voiceRunning = false;

  if (ui.voiceTick) { clearInterval(ui.voiceTick); ui.voiceTick = null; }
  if (voiceTimer) { clearTimeout(voiceTimer); voiceTimer = null; }

  const result = VoiceSense.stop();
  const wav = Recorder.supported() ? Recorder.stop() : "";
  const seconds = Recorder.supported() ? Recorder.lastSeconds : 0;
  ui.voicePeak = Recorder.supported() ? Recorder.lastPeak : 0;

  let text = "";
  ui.cloudErr = "";
  ui.voiceSeconds = seconds;
  ui.wavKB = wav ? Math.round((wav.length * 0.75) / 1024) : 0;

  if (wav) {
    const r = await cloudAsr(wav);
    text = r.text;
    if (!text) ui.cloudErr = r.err || "empty_text";
  } else {
    ui.cloudErr = "no_audio";
  }

  finishVoice(result, text);
}

/* ---------------- 文字输入 ---------------- */

function toggleSayBar(force) {
  const bar = $("#sayBar");
  const open = force ?? bar.classList.contains("hidden");
  bar.classList.toggle("hidden", !open);
  $("#sayToggle").classList.toggle("active", open);
  if (open) $("#sayInput").focus();
}

function pickOne(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function placeFor(text) {
  if (/花|树|院子/.test(text)) return PLACES.find((p) => p.id === "guihua");
  if (/棋|下棋/.test(text)) return PLACES.find((p) => p.id === "qipan");
  if (/菜市场|买菜|早市/.test(text)) return PLACES.find((p) => p.id === "market");
  return PLACES.find((p) => p.id === "chuan");
}

function sayReply(text) {
  const t = text.trim();
  const facts = Memory.recall(8).facts.map((f) => f.text).join(" ");
  const topic = ui.topic;

  // 先处理“接着上一句说”的情况，避免短句被别的关键词截走
  const followUp = /热闹|欢快|慢一点|换一个|再来|还有呢|不要这个|别的/.test(t);
  if (followUp && topic === "opera") {
    return pickOne([
      "那换个热闹的，《四郎探母》？还是《打龙袍》？",
      "行，来段锣鼓多的，您跟着哼。"
    ]);
  }
  if (followUp && topic === "family") {
    return "那要不我记下来，晚上让小敏给您打？";
  }
  if (t.length <= 8 && topic === "opera" && !/天气|吃|疼|睡/.test(t)) {
    return pickOne(["这出您熟，我跟着听。", "您说哪段好听，我就放哪段。"]);
  }

  if (/听戏|京剧|越剧|评剧|黄梅|锁麟囊|唱戏|戏曲|听段|听一折/.test(t)) {
    ui.topic = "opera";
    return pickOne([
      "那咱听一段？《锁麟囊》您最熟，我给您放着。",
      "想听哪出？程派的《锁麟囊》，还是热闹点的？"
    ]);
  }
  if (/天气|气温|几度|下雨|下雪|刮风|阴天|晴天|冷不冷|热不热|闷不闷/.test(t)) {
    ui.topic = "weather";
    return pickOne([
      "今儿多云，十八度，风不大。想下楼我陪您。",
      "不冷不热，正适合在阳台坐会儿。"
    ]);
  }
  if (/疼|酸|麻|腿|腰|膝盖|血压|药/.test(t)) {
    ui.topic = "health";
    return facts.includes("腿")
      ? "腿又疼了？先坐下，我给您倒杯热水。"
      : "哪儿不舒服？先别动，我记下来。";
  }
  if (/睡|困|累|乏/.test(t)) {
    ui.topic = "rest";
    return pickOne(["那咱早点歇着，我给您放着戏。", "困了就眯一会儿，我在这儿。"]);
  }
  if (/附近|推荐|哪家|有什么好吃|去哪儿|有好吃的|家乡菜|馆子/.test(t)) {
    ui.topic = "food";
    const p = placeFor(t);
    return `${p.name}，走路 ${p.walk} 分钟。${p.why}。要不去看看？`;
  }
  if (/吃|饿|馋|做饭|菜|面|粥/.test(t)) {
    ui.topic = "food";
    const p = placeFor(t);
    return pickOne([
      `想吃点什么？楼下${p.name}走路 ${p.walk} 分钟，${p.why}。`,
      "冰箱里还有菜，简单做一口？"
    ]);
  }
  if (/小敏|女儿|儿子|孙|孩子/.test(t)) {
    ui.topic = "family";
    return pickOne([
      "记下了，等小敏下班我提醒她给您打。",
      "想他就打一个？我帮您拨。"
    ]);
  }
  if (/花|树|院|种/.test(t)) {
    ui.topic = "garden";
    return pickOne(["那咱待会儿去瞧瞧，就当遛个弯。", "您种的那几盆，现在该缓过来了。"]);
  }
  if (/新闻|热点|听说|最近|大事|外面/.test(t)) {
    ui.topic = "news";
    return Hot.line(Hot.pick(hotInterests()));
  }
  if (/老家|想家|以前|从前|那时候/.test(t)) {
    ui.topic = "past";
    return pickOne(["您说说那时候，我爱听。", "老家哪个院子？您慢慢讲。"]);
  }
  if (/没意思|孤独|一个人|没人|闷/.test(t)) {
    ui.topic = "lonely";
    return pickOne(["我在呢。要不咱下楼站会儿？", "闷就对了，人不能总在屋里。咱找点事做。"]);
  }
  if (/谢谢|好孩子|乖/.test(t)) {
    return pickOne(["不客气，我就在这儿。", "跟我还客气。"]);
  }
  if (/在吗|在不在|看山/.test(t)) {
    return "在呢，奶奶。您说。";
  }

  return pickOne([
    "您说的这个，我还没听明白，您再讲讲？",
    "嗯……后来呢？",
    "这个我真不知道，您教教我。",
    "您慢慢说，我听着呢。"
  ]);
}

function handleHeard(text) {
  if (!text) return;
  const said = $("#saidLine");
  said.textContent = "她：" + text;
  said.classList.remove("hidden");

  Memory.extract(text).forEach((f) => Memory.remember(f));
  Memory.logEvent("她说：" + text, "say");
  renderMemory();
  Sync.schedulePush();

  const fallback = sayReply(text);
  speakLine("reply", fallback, null, null, text);
  refreshAll();
}

function sendSay() {
  const input = $("#sayInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  toggleSayBar(false);
  handleHeard(text);
}

/* ---------------- 交互 ---------------- */

$("#btnAccept").addEventListener("click", acceptFlow);
$("#memAdd").addEventListener("click", addMemoryFromInput);
$("#anchorAdd").addEventListener("click", () => addAnchor("#anchorInput", "#anchorWho"));
$("#anchorAsk").addEventListener("click", askFromAnchor);
$("#familyStoryAdd").addEventListener("click", () => addAnchor("#familyStory"));
$("#familyStory").addEventListener("keydown", (e) => { if (e.key === "Enter") addAnchor("#familyStory"); });
const ttsVoiceEl = $("#ttsVoice");
if (ttsVoiceEl) {
  ttsVoiceEl.value = localStorage.getItem("shiguangban.tts.voice") || "zh-CN-XiaoxiaoNeural";
  ttsVoiceEl.addEventListener("change", () => {
    localStorage.setItem("shiguangban.tts.voice", ttsVoiceEl.value);
    if (TTS.clearCache) TTS.clearCache();
    TTS.speak("奶奶，您听这个声音怎么样？", { warm: true });
  });
}
$("#ttsTry").addEventListener("click", () => {
  TTS.refresh();
  TTS.speak("奶奶，桂花开了，咱下楼站会儿？我陪您。", { warm: true });
  const info = TTS.info();
  setTimeout(() => {
    const i2 = TTS.info();
    $("#ttsInfo").textContent = i2.lastError
      ? `云端合成失败（${i2.lastError}），已退回系统音色`
      : `云端音色：${i2.cloudVoice}（${i2.voice} 为离线兜底）`;
  }, 2500);
});
$("#voiceBtn").addEventListener("click", runVoice);

// 物理按键（树莓派 GPIO 映射成键盘 1/2/3/4）
document.addEventListener("keydown", (e) => {
  if (e.target && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
  if (e.repeat) return;
  const map = { 1: "#btnAccept", 2: "#btnSwitch", 3: "#btnDone", 4: "#voiceBtn" };
  const sel = map[e.key];
  if (!sel) return;
  const el = $(sel);
  if (el && el.offsetParent !== null) {
    el.click();
    e.preventDefault();
  }
});
$("#sayToggle").addEventListener("click", () => toggleSayBar());
function bindLlmUi() {
  const close = $("#llmClose");
  if (!close) return false;
  $("#llmBadge").addEventListener("click", llmOpen);
  close.addEventListener("click", llmClose);
  $("#llmModal").addEventListener("click", (e) => { if (e.target.id === "llmModal") llmClose(); });
  $("#llmProvider").addEventListener("change", (e) => llmApplyPreset(e.target.value, true));
  $("#llmTest").addEventListener("click", llmTest);
  $("#llmDiag").addEventListener("click", llmDiagnose);
  $("#llmSave").addEventListener("click", llmSave);
  $("#llmClear").addEventListener("click", () => { LLM.clear(); llmSetStatus("已清除，当前为模板语气"); });
  return true;
}

if (!bindLlmUi()) {
  document.addEventListener("DOMContentLoaded", bindLlmUi);
}
if (!bindSyncUi()) {
  document.addEventListener("DOMContentLoaded", bindSyncUi);
}
if (!bindOnboard()) {
  document.addEventListener("DOMContentLoaded", bindOnboard);
}
if (!bindChildGate()) {
  document.addEventListener("DOMContentLoaded", bindChildGate);
}
$("#hotList").addEventListener("click", (e) => {
  const btn = e.target.closest(".hot-talk");
  if (btn) talkHot(Number(btn.dataset.i));
});
$("#toSync").addEventListener("click", () => {
  setView("about");
  const panel = document.querySelector(".sync-panel");
  if (panel) panel.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => $("#syncCode").focus(), 400);
});
$("#saySend").addEventListener("click", sendSay);
$("#sayInput").addEventListener("keydown", (e) => { if (e.key === "Enter") sendSay(); });
$("#voiceStop").addEventListener("click", stopVoiceNow);
$("#moodTry").addEventListener("click", () => finishVoice(VoiceSense.simulate()));
$("#topicSay").addEventListener("click", speakTopic);
$("#proactiveBtn").addEventListener("click", () => {
  if (Proactive.on) Proactive.stop();
  else Proactive.start();
});
$("#memInput").addEventListener("keydown", (e) => { if (e.key === "Enter") addMemoryFromInput(); });
$("#memList").addEventListener("click", (e) => {
  if (!e.target.classList.contains("mem-del")) return;
  const id = e.target.closest(".mem-item").dataset.id;
  Memory.forget(id);
  renderMemory();
});
$("#btnSwitch").addEventListener("click", rejectFlow);
$("#btnDone").addEventListener("click", doneFlow);

$$(".tab").forEach((t) =>
  t.addEventListener("click", () => setView(t.dataset.view))
);

function bindSlider(id, key, fmt) {
  const input = $(id);
  input.addEventListener("input", () => {
    engine.state[key] = Number(input.value);
    const out = $(id.replace("in", "v"));
    if (out) out.textContent = fmt(Number(input.value));
    refreshScore();
    refreshLadder();
  });
}

bindSlider("#inSteps", "steps", (v) => v.toLocaleString());
bindSlider("#inSleep", "sleepHours", (v) => v.toFixed(1) + " h");
bindSlider("#inBp", "systolic", (v) => String(v));

$("#btnVoice").addEventListener("click", (e) => {
  ui.voice = !ui.voice;
  e.currentTarget.classList.toggle("primary", ui.voice);
  if (ui.voice) speak("语音打开了，奶奶。");
  else TTS.stop();
});

$("#btnReset").addEventListener("click", () => {
  stopDemo();
  engine.reset();
  ui.mode = "idle";
  $("#taskCard").classList.add("hidden");
  ui.today = { outings: 0, minutes: 0 };
  $("#familyChat").innerHTML = `
    <div class="msg system">看山 · 今日陪伴</div>
    <div class="msg left">她提了两次，想给你打电话。</div>`;
  updateFamilyToday();
  $("#narration").classList.add("hidden");
  setBubble("奶奶，我在这儿。", false);
  refreshAll();
  setView("elder");
});

/* ---------------- 演示剧本 ---------------- */

function stopDemo() {
  ui.demoRunning = false;
  if (ui.demoTimer) {
    clearTimeout(ui.demoTimer);
    ui.demoTimer = null;
  }
  $("#btnDemo").textContent = "▶ 播放演示";
}

function narration(text) {
  $("#narrationText").textContent = text;
  $("#narration").classList.remove("hidden");
}

function applyStep(step) {
  setView(step.view || "elder");
  if (step.time) {
    const match = step.time.match(/(\d{1,2}):(\d{2})/);
    if (match) engine.state.minutes = Number(match[1]) * 60 + Number(match[2]);
  }
  narration(step.narration);

  if (step.action === "propose") {
    if (step.health) engine.state.steps = step.health.steps;
    if (step.step === 5) {
      engine.nextDay();
      engine.state.steps = 180;
      engine.state.screenMinutes = 30;
      engine.state.level = 4;
      engine.state.proposalsToday = 0;
      engine.state.rejectionsToday = 0;
    }
    if (step.step === 1) {
      engine.state.screenMinutes = 42;
      engine.state.level = 4;
    }
    engine.state.accepted = null;
    const r = engine.propose();
    if (!r.speak) {
      showSilence();
    } else {
      showOffer(r.task);
    }
  }

  if (step.action === "reject") {
    const r = engine.reject();
    if (r.silence || !r.task) showSilence();
    else showOffer(r.task);
  }

  if (step.action === "accept") {
    const task = engine.currentTask();
    engine.state.accepted = task;
    engine.state.screenMinutes = 0;
    if (task.place) {
      engine.state.steps += 600;
      engine.state.outings += 1;
    }
    engine.state.memory.push({ text: task.finish, when: "刚刚" });
    engine.pushLog(`接受并完成：${task.title}`, "accept");
    ui.mode = "task";
    $("#taskCard").classList.remove("hidden");
    setTask(task);
    $("#taskActions").classList.add("hidden");
    $("#doneActions").classList.remove("hidden");
    setBubble(`好，那我们${task.title}。`);
    if (task.level >= 4) {
    ui.today.outings += 1;
    ui.today.minutes += task.minutes || 10;
  }
  updateFamilyToday();
  Memory.logEvent(`完成：${task.title}（${task.finish}）`, task.title);
  }

  if (step.action === "report") {
    refreshWeekly();
    updateFamilyToday();
    const w = engine.weekly();
    pushFamilyNote(`这周她状态不错：出门 ${w.outings} 次，走了 ${(w.steps / 10000).toFixed(1)} 万步。`);
  }

  refreshAll();
}

async function runDemo() {
  if (ui.demoRunning) {
    stopDemo();
    return;
  }
  engine.reset();
  ui.mode = "idle";
  $("#taskCard").classList.add("hidden");
  setBubble("奶奶，我在这儿。", false);
  refreshAll();
  setView("elder");

  ui.demoRunning = true;
  $("#btnDemo").textContent = "⏸ 暂停演示";

  for (const step of SCRIPT) {
    if (!ui.demoRunning) return;
    applyStep(step);
    await sleep(5200);
  }
  stopDemo();
  narration("演示结束。三块屏都在，可以自由点。");
}

$("#btnDemo").addEventListener("click", runDemo);

/* ---------------- 启动 ---------------- */

Memory.load();
seedMemory();
renderClock();
setInterval(renderClock, 20000);
renderWeather();
setTimeout(checkLocalKey, 1200);
VoiceSense.ensureBaseline();
refreshAll();

const resetParam = new URLSearchParams(location.search).get("reset") === "1";
if (resetParam) {
  try {
    ["shiguangban.family.v1", "shiguangban.onboarded.v1"].forEach((k) => localStorage.removeItem(k));
    sessionStorage.removeItem("cgSkipped");
  } catch {}
}

let needOnboard = true;
try { needOnboard = !localStorage.getItem(ONBOARD_KEY); } catch {}
const skipOnboard = new URLSearchParams(location.search).get("skip") === "1";
if (needOnboard && !skipOnboard && !new URLSearchParams(location.search).get("family") && !location.search.includes("demo=1")) {
  setTimeout(openOnboard, 400);
}

const familyParam = new URLSearchParams(location.search).get("family");
if (familyParam) {
  Sync.startWith(familyParam.toLowerCase()).then(() => { renderMemory(); renderSync(); });
} else if (Sync.code()) {
  Sync.pull().then(() => { renderMemory(); renderSync(); });
}

const initialView = (location.hash || "").replace("#", "");
setView(["elder", "family", "console", "about"].includes(initialView) ? initialView : "elder");
$("#vSteps").textContent = engine.state.steps.toLocaleString();
$("#vSleep").textContent = engine.state.sleepHours.toFixed(1) + " h";
$("#vBp").textContent = engine.state.systolic;
if (location.search.includes("demo=1")) setTimeout(runDemo, 400);
if (new URLSearchParams(location.search).get("voice") === "1") setTimeout(runVoice, 1000);
if (new URLSearchParams(location.search).get("ask") === "1") setTimeout(askFromAnchor, 800);
const llmOpenParam = new URLSearchParams(location.search).get("llmopen");
if (llmOpenParam === "1") setTimeout(llmOpen, 600);
const heardParam = new URLSearchParams(location.search).get("heard");
if (heardParam) setTimeout(() => handleHeard(heardParam), 900);
const sayParam = new URLSearchParams(location.search).get("say");
if (sayParam) setTimeout(() => { $("#sayInput").value = sayParam; sendSay(); }, 900);
const say2 = new URLSearchParams(location.search).get("say2");
if (say2) setTimeout(() => { $("#sayInput").value = say2; sendSay(); }, 2200);
if (new URLSearchParams(location.search).get("how") === "1") {
  const d = document.querySelector(".how");
  if (d) d.open = true;
}
if (new URLSearchParams(location.search).get("topic") === "1") setTimeout(speakTopic, 800);
if (new URLSearchParams(location.search).get("proactive") === "1") setTimeout(() => Proactive.start(), 500);
if (new URLSearchParams(location.search).get("moodsim") === "1") setTimeout(() => finishVoice(VoiceSense.simulate()), 600);

/* 如果 assets/kanshan.png 存在（官方素材），自动替换示意形象 */
(() => {
  const official = new Image();
  official.onload = () => {
    const fox = document.getElementById("elderFox");
    if (fox) fox.src = "assets/kanshan.png";
  };
  official.src = "assets/kanshan.png";
})();







