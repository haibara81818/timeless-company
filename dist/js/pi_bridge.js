/* 拾光伴 · 三端桥接
 * 负责：老人注册档案 / 调度台开始运行 + 实时状态 / 子女端今日状况
 * 全部通过 Windows 上的 pi_bridge.py（默认 5008）与树莓派交换数据。
 */

(function () {
  "use strict";

  const API = window.SHIGUANG_API || "http://127.0.0.1:5008";
  let profile = null;
  let control = { running: false };
  let state = {};
  let inputs = {};
  let online = false;

  // ---------------- 工具 ----------------

  function el(tag, attrs, html) {
    const node = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (html !== undefined) node.innerHTML = html;
    return node;
  }

  async function api(path, method = "GET", body = null) {
    try {
      const opt = { method, headers: { "Content-Type": "application/json" } };
      if (body) opt.body = JSON.stringify(body);
      const r = await fetch(API + path, opt);
      if (!r.ok) throw new Error(r.status);
      online = true;
      return await r.json();
    } catch (e) {
      online = false;
      return null;
    }
  }

  // ---------------- 样式（只加一次） ----------------

  function injectStyle() {
    if (document.getElementById("sg-style")) return;
    const css = `
      .sg-gate { position:fixed; inset:0; z-index:9999; display:flex;
        align-items:center; justify-content:center;
        background:rgba(58,42,28,.55); backdrop-filter:blur(6px); }
      .sg-card { background:#fdf8f1; border-radius:20px; padding:28px 30px;
        width:min(560px,92vw); max-height:88vh; overflow:auto;
        box-shadow:0 24px 60px rgba(60,40,20,.28); color:#3d2a1a;
        font-family:inherit; }
      .sg-card h2 { margin:0 0 4px; font-size:22px; }
      .sg-card .sg-sub { color:#8a7358; font-size:13px; margin-bottom:18px; }
      .sg-row { margin-bottom:14px; }
      .sg-row label { display:block; font-size:13px; color:#7a6248;
        margin-bottom:6px; letter-spacing:.02em; }
      .sg-row input, .sg-row select, .sg-row textarea {
        width:100%; padding:10px 12px; border:1px solid #e2d3bd;
        border-radius:10px; background:#fffdf9; font-size:14px;
        font-family:inherit; color:#3d2a1a; box-sizing:border-box; }
      .sg-row textarea { min-height:78px; resize:vertical; line-height:1.6; }
      .sg-two { display:flex; gap:12px; }
      .sg-two > .sg-row { flex:1; }
      .sg-actions { display:flex; gap:10px; margin-top:20px; align-items:center; }
      .sg-btn { flex:1; padding:12px 18px; border:none; border-radius:12px;
        background:#c2683a; color:#fff; font-size:15px; cursor:pointer;
        font-family:inherit; }
      .sg-btn.ghost { background:#fff; color:#8a6a4a; border:1px solid #e2d3bd; flex:0 0 auto; }
      .sg-btn:disabled { opacity:.5; cursor:default; }
      .sg-tip { font-size:12px; color:#9a8569; }
      .sg-badge { display:inline-block; padding:2px 9px; border-radius:20px;
        font-size:12px; background:#efe4d4; color:#8a6a4a; }
      .sg-badge.ok { background:#e3f0e0; color:#3f7a3a; }
      .sg-badge.warn { background:#f7e6d8; color:#b06a35; }
      .sg-panel { margin:0 0 18px; padding:16px 18px; border-radius:16px;
        background:#fffdf9; border:1px solid #efe3d2; font-family:inherit; color:#3d2a1a; }
      .sg-panel h3 { margin:0 0 12px; font-size:15px; color:#7a6248; }
      .sg-live { display:grid; grid-template-columns:repeat(2,1fr); gap:10px; }
      .sg-live div { background:#faf3e9; border-radius:10px; padding:9px 12px; }
      .sg-live b { display:block; font-size:17px; margin-top:2px; }
      .sg-live span { font-size:12px; color:#9a8569; }
      .sg-log { margin-top:12px; font-size:13px; line-height:1.7; color:#5b4a37;
        max-height:120px; overflow:auto; }
      .sg-log .q { color:#9a8569; }
      .sg-log .a { color:#3d2a1a; }
    `;
    const style = el("style", { id: "sg-style" }, css);
    document.head.appendChild(style);
  }

  // ---------------- 注册 / 登录 ----------------

  function showGate() {
    if (document.getElementById("sg-gate")) return;

    const p = profile || {};
    const gate = el("div", { id: "sg-gate", class: "sg-gate" });
    const card = el("div", { class: "sg-card" });

    card.appendChild(el("h2", null, "拾光伴 · 老人登记"));
    card.appendChild(el("div", { class: "sg-sub" },
      "填一次就好，之后树莓派上的看山会照着这些信息说话。"));

    const nameRow = el("div", { class: "sg-row" });
    nameRow.appendChild(el("label", null, "姓名"));
    const nameInput = el("input", { id: "sg-name", placeholder: "王秀兰" });
    nameInput.value = p.name || "";
    nameRow.appendChild(nameInput);

    const two = el("div", { class: "sg-two" });
    const gRow = el("div", { class: "sg-row" });
    gRow.appendChild(el("label", null, "性别"));
    const genderSel = el("select", { id: "sg-gender" });
    ["女", "男"].forEach(g => {
      const o = el("option", { value: g }, g);
      if ((p.gender || "女") === g) o.selected = true;
      genderSel.appendChild(o);
    });
    gRow.appendChild(genderSel);

    const aRow = el("div", { class: "sg-row" });
    aRow.appendChild(el("label", null, "年龄"));
    const ageInput = el("input", { id: "sg-age", type: "number", min: "50", max: "100" });
    ageInput.value = p.age || 72;
    aRow.appendChild(ageInput);
    two.appendChild(gRow);
    two.appendChild(aRow);

    const homeRow = el("div", { class: "sg-row" });
    homeRow.appendChild(el("label", null, "家乡（可以聊家乡的事）"));
    const homeInput = el("input", { id: "sg-hometown", placeholder: "四川自贡" });
    homeInput.value = p.hometown || "";
    homeRow.appendChild(homeInput);

    const famRow = el("div", { class: "sg-row" });
    famRow.appendChild(el("label", null, "家人"));
    const famInput = el("input", { id: "sg-family", placeholder: "女儿小敏，在南山上班" });
    famInput.value = p.family || "";
    famRow.appendChild(famInput);

    const likeRow = el("div", { class: "sg-row" });
    likeRow.appendChild(el("label", null, "爱好（用顿号或逗号分隔）"));
    const likeInput = el("input", { id: "sg-likes", placeholder: "听戏、腌菜、桂花" });
    likeInput.value = (p.likes || []).join("、");
    likeRow.appendChild(likeInput);

    const memRow = el("div", { class: "sg-row" });
    memRow.appendChild(el("label", null, "想记住的回忆（一行一条）"));
    const memInput = el("textarea", { id: "sg-memories" });
    memInput.value = (p.memories || []).map(m => m.text).join("\n");
    memRow.appendChild(memInput);

    // 家庭码
    const codeRow = el("div", { class: "sg-row" });
    codeRow.appendChild(el("label", null, "家庭码（家人用这个码看近况）"));
    const codeInput = el("input", { id: "sg-code", placeholder: "点右边生成" });
    codeInput.value = p.familyCode || "";
    const genBtn = el("button", { class: "sg-btn ghost", id: "sg-gen" }, "生成");
    genBtn.onclick = () => {
      const chars = "abcdefghjkmnpqrstuvwxyz23456789";
      let code = "";
      for (let i = 0; i < 8; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
      codeInput.value = code;
    };
    const codeWrap = el("div", { class: "sg-two" });
    codeWrap.appendChild(codeInput);
    codeWrap.appendChild(genBtn);
    codeRow.appendChild(codeWrap);
    card.insertBefore(codeRow, card.lastChild);

    const actions = el("div", { class: "sg-actions" });
    const saveBtn = el("button", { class: "sg-btn", id: "sg-save" }, "保存并同步到树莓派");
    const skipBtn = el("button", { class: "sg-btn ghost", id: "sg-skip" }, "先看看");
    actions.appendChild(saveBtn);
    actions.appendChild(skipBtn);

    [nameRow, two, homeRow, famRow, likeRow, memRow].forEach(n => card.appendChild(n));
    card.appendChild(actions);

    const tip = el("div", { class: "sg-tip", id: "sg-tip" });
    tip.style.marginTop = "12px";
    tip.style.color = "#9a8569";
    tip.style.fontSize = "12px";
    tip.textContent = online ? "" : "⚠ 没连上中转服务（pi_bridge.py），保存会失败";
    card.appendChild(tip);

    gate.appendChild(card);
    document.body.appendChild(gate);

    skipBtn.onclick = () => gate.remove();

    saveBtn.onclick = async () => {
      const payload = {
        name: nameInput.value.trim() || "长辈",
        gender: genderSel.value,
        age: Number(ageInput.value) || 72,
        hometown: homeInput.value.trim(),
        family: famInput.value.trim(),
        likes: likeInput.value.split(/[、,，\s]+/).filter(Boolean),
        familyCode: (document.getElementById("sg-code").value || "").trim(),
        memories: memInput.value.split("\n").map(s => s.trim()).filter(Boolean)
          .map(text => ({ text, when: "最近" })),
      };
      saveBtn.disabled = true;
      saveBtn.textContent = "保存中…";
      const r = await api("/profile", "POST", payload);
      if (r && r.ok) {
        profile = r.profile;
        tip.textContent = "已同步，树莓派下次同步（3 秒内）就会用上这些信息";
        tip.style.color = "#3f7a3a";
        setTimeout(() => gate.remove(), 900);
      } else {
        tip.textContent = "保存失败，检查 pi_bridge.py 是否在运行";
        tip.style.color = "#b03a2e";
        saveBtn.disabled = false;
        saveBtn.textContent = "保存并同步到树莓派";
      }
    };
  }

  // ---------------- 调度台 ----------------


  /** 把静态「状态输入」面板合并进「更多状态输入」 */
  function mergeStatePanel(extra) {
    const panels = [...document.querySelectorAll(".panel")];
    const old = panels.find((p) => {
      const h = p.querySelector("h3");
      return h && h.textContent.trim() === "状态输入";
    });
    if (!old) return;

    const kids = [...old.children].filter((c) => c.tagName !== "H3");
    const sliders = kids.filter((c) => c.classList.contains("slider"));
    const rest = kids.filter((c) => !c.classList.contains("slider"));

    // 三个基础滑杆放到标题下面、额外滑杆前面
    const title = extra.querySelector("h3");
    [...sliders].reverse().forEach((c) =>
      extra.insertBefore(c, title ? title.nextSibling : extra.firstChild)
    );

    // 标题改成合并后的名字
    const h3 = extra.querySelector("h3");
    if (h3) h3.textContent = "状态输入";

    // 其余（主动模式、当前情绪、说明）先暂存，等额外滑杆加完再放
    extra.__rest = rest;
    old.remove();
  }

  function buildConsolePanel(view) {
    // 顶部工具条的按钮只建一次
    if (!document.getElementById("sg-run")) {
      const anchor = document.getElementById("btnDemo");
      if (anchor && anchor.parentNode) {
        const pauseBtn = el("button", { class: "btn ghost", id: "sg-pause" }, "⏸ 一键暂停");
        pauseBtn.style.marginRight = "8px";
        pauseBtn.onclick = async () => {
          pauseBtn.disabled = true;
          pauseBtn.textContent = "暂停中…";
          const r = await api("/pause_all", "POST", {});
          pauseBtn.disabled = false;
          pauseBtn.textContent = "⏸ 一键暂停";
          if (r && r.ok) { control.running = false; renderControl(); }
        };
        anchor.parentNode.insertBefore(pauseBtn, anchor);

        const runBtn = el("button", { class: "btn ghost", id: "sg-run" }, "▶ 开始运行");
        runBtn.style.marginRight = "8px";
        runBtn.onclick = async () => {
          runBtn.disabled = true;
          const r = await api("/control", "POST", { running: !control.running });
          runBtn.disabled = false;
          if (r && r.ok) { control = r.control; renderControl(); }
        };
        anchor.parentNode.insertBefore(runBtn, anchor);

        const badge = el("span", { class: "sg-badge", id: "sg-badge" }, "未连接");
        badge.style.marginRight = "10px";
        badge.style.verticalAlign = "middle";
        anchor.parentNode.insertBefore(badge, pauseBtn);
      }
    }

    if (!view || document.getElementById("sg-console")) return;

    // ---- 运行控制 ----
    const panel = el("div", { class: "sg-panel", id: "sg-console" });
    panel.appendChild(el("h3", null, "运行控制（数字来自树莓派实时上报）"));
    const live = el("div", { class: "sg-live" });
    live.innerHTML = `
      <div><span>提议分</span><b id="sg-score">—</b></div>
      <div><span>退让等级</span><b id="sg-level">—</b></div>
      <div><span>情绪</span><b id="sg-mood">—</b></div>
      <div><span>当前任务</span><b id="sg-card">—</b></div>
      <div><span>久坐时长</span><b id="sg-sed">—</b></div>
      <div><span>恢复系数</span><b id="sg-recover">—</b></div>`;
    panel.appendChild(live);
    const log = el("div", { class: "sg-log", id: "sg-log" });
    log.innerHTML = '<div class="q">等树莓派上报…</div>';
    panel.appendChild(log);
    view.insertBefore(panel, view.firstChild);

    // ---- 更多状态输入 ----
    const extra = el("div", { class: "sg-panel", id: "sg-extra" });
    extra.appendChild(el("h3", null, "更多状态输入"));
    const defs = [
      ["familyDays", "距上次和子女通话", "天", 0, 5, 1],
      ["outings", "本周出门次数", "次", 0, 5, 1],
      ["screenMinutes", "连续刷屏时长", "分钟", 0, 60, 2],
      ["sedentaryMinutes", "连续久坐时长", "分钟", 0, 120, 5],
    ];
    defs.forEach(([key, label, unit, min, max, step]) => {
      const wrap = el("label", { class: "slider" });
      const span = el("span", null, `${label} <b id="sg-v-${key}">${inputs[key] ?? "—"}</b> ${unit}`);
      const input = el("input", { type: "range", min, max, step, id: `sg-in-${key}` });
      input.value = inputs[key] ?? Math.round((min + max) / 2);
      input.oninput = () => {
        const lab = document.getElementById(`sg-v-${key}`);
        if (lab) lab.textContent = input.value;
      };
      input.onchange = () => {
        const value = Number(input.value);
        api("/inputs", "POST", { [key]: value });
        syncPageEngine(key, value);
      };
      wrap.appendChild(span);
      wrap.appendChild(input);
      extra.appendChild(wrap);
    });
    mergeStatePanel(extra);
    if (extra.__rest) {
      extra.__rest.forEach((c) => extra.appendChild(c));
      delete extra.__rest;
    }
    view.insertBefore(extra, panel.nextSibling);
  }

  function renderControl() {
    const btn = document.getElementById("sg-run");
    const badge = document.getElementById("sg-badge");
    if (!btn) return;
    btn.textContent = control.running ? "■ 停止运行" : "▶ 开始运行";
    btn.classList.toggle("primary", control.running);
    if (badge) {
      badge.className = "sg-badge " + (online ? (control.running ? "ok" : "warn") : "");
      badge.textContent = !online ? "中转离线"
        : control.running ? "树莓派运行中" : "已暂停";
    }
  }

  function renderState() {
    // 演示脚本运行时由它接管面板，轮询不要覆盖
    if (window.ShigguangDemoActive) return;
    const set = (id, v) => {
      const n = document.getElementById(id);
      if (n) n.textContent = v;
    };
    if (!state || state.at === undefined) return;
    set("sg-score", state.score != null ? state.score.toFixed(3) : "—");
    set("sg-level", state.level != null ? "L" + state.level : "—");
    set("sg-mood", state.mood || "—");
    set("sg-card", state.card || "—");
    set("sg-sed", state.sedentaryMinutes != null ? state.sedentaryMinutes + " 分钟" : "—");
    const rec = state.recover;
    set("sg-recover", rec != null
      ? (rec >= 0.99 ? "正常" : Math.round(rec * 100) + "%" + (rec < 0.05 ? "（已闭嘴）" : ""))
      : "—");

    const log = document.getElementById("sg-log");
    if (log && (state.last_heard || state.last_reply)) {
      log.innerHTML =
        `<div class="q">长辈：${state.last_heard || "—"}</div>` +
        `<div class="a">看山：${state.last_reply || "—"}</div>`;
    }

    renderMoodCard();

    fillFamilyNumbers();

    // 子女端
    const f = document.getElementById("sg-family-status");
    if (f) {
      const when = state.at ? new Date(state.at * 1000).toLocaleTimeString("zh-CN",
        { hour: "2-digit", minute: "2-digit" }) : "—";
      f.innerHTML = `
        <div class="sg-live">
          <div><span>最近互动</span><b>${when}</b></div>
          <div><span>情绪</span><b>${state.mood || "未知"}</b></div>
          <div><span>今天的提议</span><b>${state.card || "—"}</b></div>
          <div><span>状态</span><b>${state.awake ? "正在陪" : "休息中"}</b></div>
        </div>
        <div class="sg-log" style="margin-top:10px">
          <div class="q">长辈：${state.last_heard || "还没说话"}</div>
          <div class="a">看山：${state.last_reply || "—"}</div>
        </div>`;
    }
  }

  // ---------------- 子女端 ----------------

  function buildFamilyPanel(view) {
    if (!view || document.getElementById("sg-family")) return;
    const panel = el("div", { class: "sg-panel", id: "sg-family" });
    panel.appendChild(el("h3", null, "今天怎么样"));
    const body = el("div", { id: "sg-family-status" },
      '<div class="sg-log"><div class="q">还没收到树莓派的消息</div></div>');
    panel.appendChild(body);
    view.insertBefore(panel, view.firstChild);
  }

  // ---------------- 轮询 ----------------

  let topicsSent = false;

  async function pushTopics() {
    if (topicsSent) return;
    let snap = null;
    try {
      // hot.js 里的全局常量
      snap = (typeof HOT_SNAPSHOT !== "undefined") ? HOT_SNAPSHOT : window.HOT_SNAPSHOT;
    } catch (e) {
      snap = null;
    }
    if (!snap || !Array.isArray(snap.items) || !snap.items.length) return;

    const items = snap.items.slice(0, 12).map(it => ({
      tag: it.tag || "",
      title: it.title || "",
      summary: it.summary || "",
    })).filter(it => it.title);

    const r = await api("/topics", "POST", { items });
    if (r && r.ok) {
      topicsSent = true;
      console.log("[bridge] 热榜已上报", items.length, "条");
    }
  }


  // 网页自带的老引擎（js/app.js 里的 engine），滑杆也要驱动它，
  // 否则左下角那张"提议分"卡片永远不动。
  function syncPageEngine(key, value) {
    try {
      if (typeof engine === "undefined" || !engine || !engine.state) return;
      if (key === "familyDays") {
        engine.state.familyDays = value;
      } else if (key === "outings") {
        engine.state.outings = value;
      } else if (key === "screenMinutes") {
        engine.state.screenMinutes = value;
      } else if (key === "sedentaryMinutes") {
        engine.state.sedentaryMinutes = value;
      }
      if (typeof refreshScore === "function") refreshScore();
      if (typeof refreshLadder === "function") refreshLadder();
    } catch (e) {
      console.warn("[bridge] 同步网页引擎失败", e);
    }
  }


  // 情绪趋势卡片：#moodNow / #moodBars（原来是"试一次（模拟）"）
  function renderMoodCard() {
    const now = document.getElementById("moodNow");
    const bars = document.getElementById("moodBars");
    if (!now || !bars) return;

    const list = (state && state.moodHistory) || [];
    if (!list.length) return;      // 没有真实数据就保留原样

    const last = list[list.length - 1];
    const dev = last.dev != null ? last.dev : 0;
    now.textContent = `最近一次：${last.level}（偏离基线 ${dev.toFixed(2)}）`;

    bars.innerHTML = list.slice(-7).map((d) => {
      const h = Math.min(56, 8 + (d.dev || 0) * 36);
      const cls = (d.dev || 0) > 0.6 ? "high" : "";
      const day = (d.date || "").slice(5);
      return `<div class="mood-bar ${cls}" style="height:${h.toFixed(0)}px"><span>${day}</span></div>`;
    }).join("");

    // 模拟按钮改个说法，避免误会
    const btn = document.getElementById("moodTry");
    if (btn && !btn.dataset.relabeled) {
      btn.textContent = "数据来自树莓派语音";
      btn.dataset.relabeled = "1";
      btn.onclick = null;
      btn.style.opacity = "0.7";
    }
  }


  // 子女端「妈妈这一周」那一列，用真实数据填
  function fillFamilyNumbers() {
    const rows = document.querySelectorAll("#view-family .stat-row, #view-family .week-row");
    if (!rows.length) return;

    const values = [];
    if (inputs.steps != null) values.push([String(inputs.steps.toLocaleString()), "今日步行"]);
    if (inputs.outings != null) values.push([inputs.outings + " 次", "本周出门"]);
    if (state.level != null) values.push(["L" + state.level, "当前陪伴级"]);
    if (state.score != null) values.push([state.score.toFixed(2), "提议分"]);

    rows.forEach((row, i) => {
      const cells = row.querySelectorAll(".stat-value, .week-value, b");
      if (cells.length && values[i]) cells[0].textContent = values[i][0];
    });
  }

  async function refresh() {
    const s = await api("/status");
    if (!s) {
      renderControl();
      return;
    }
    profile = s.profile;
    control = s.control || { running: false };
    state = s.state || {};
    inputs = s.inputs || {};
    renderControl();
    renderState();
  }

  function tick() {
    injectStyle();
    const consoleView = document.getElementById("view-console");
    const familyView = document.getElementById("view-family");
    buildConsolePanel(consoleView);
    buildFamilyPanel(familyView);
    pushTopics();
    refresh();
  }

  // 首次进入：先拿档案，决定要不要弹注册
  async function boot() {
    injectStyle();
    const s = await api("/status");
    if (s) {
      profile = s.profile;
      control = s.control || { running: false };
      state = s.state || {};
      inputs = s.inputs || {};
    }
    const needRegister = !s || !s.profile || !s.profile.name;
    if (needRegister) showGate();

    document.addEventListener("DOMContentLoaded", tick);
    if (document.readyState !== "loading") tick();
    setInterval(refresh, 2000);
  }

  window.ShigguangBridge = { showGate, refresh, api };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
