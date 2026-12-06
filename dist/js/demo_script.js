/* 拾光伴 · 演示脚本（正式版）
 * 点「播放演示」后留在调度台，用剧本实时演示整条故事线。
 *   - 隐藏调试面板，只显示原本设计的卡片
 *   - 每句看山的话都发给中转，树莓派会真的念出来
 *   - 节奏放慢，方便现场讲解
 */

(function () {
  "use strict";

  const API = window.SHIGUANG_API || "http://127.0.0.1:5008";
  const $ = (id) => document.getElementById(id);

  // 全局节奏倍率：1 = 原来的速度，越大越慢
  const SLOW = Number(window.SHIGUANG_DEMO_SPEED || 1.7);
  let timers = [];

  function api(path, method, body) {
    const opt = { method: method || "POST", headers: { "Content-Type": "application/json" } };
    if (body) opt.body = JSON.stringify(body);
    return fetch(API + path, opt).then((r) => r.json()).catch(() => null);
  }

  function clearTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
  }

  function wait(ms) {
    return new Promise((resolve) => {
      timers.push(setTimeout(resolve, ms * SLOW));
    });
  }

  function eng() {
    return (typeof engine !== "undefined" && engine) ? engine : null;
  }

  function repaint() {
    try {
      if (typeof refreshScore === "function") refreshScore();
      if (typeof refreshLadder === "function") refreshLadder();
      if (typeof refreshLog === "function") refreshLog();
    } catch (e) { /* 忽略 */ }
  }

  function setState(patch) {
    const e = eng();
    if (!e || !e.state) return;
    Object.assign(e.state, patch);
    repaint();
  }

  function setSlider(key, value) {
    const input = $("sg-in-" + key);
    const label = $("sg-v-" + key);
    if (input) input.value = value;
    if (label) label.textContent = value;
    api("/inputs", "POST", { [key]: value });
  }

  async function line(who, text, speakIt) {
    // 看山说话：先发去播报，等它念完再写事件流，保证画面跟声音同步
    if (speakIt !== false && who === "看山") {
      await api("/speak", "POST", { text: text });
      const ms = Math.max(1500, text.length * 230 + 900);
      await wait(ms);
    }
    const e = eng();
    if (e && e.state) {
      e.pushLog(who + "：" + text, who === "看山" ? "speak" : "info");
      repaint();
    }
  }

  function hideDebugPanels(hide) {
    ["sg-console", "sg-extra"].forEach((id) => {
      const n = $(id);
      if (n) n.style.display = hide ? "none" : "";
    });
  }

  const LADDER = [
    { level: 4, line: "奶奶，楼下槐花开了，去摘点？" },
    { level: 3, line: "那咱上阳台闻闻？就站一会儿。" },
    { level: 2, line: "那我给您泡杯茶，您坐着，我放段《锁麟囊》。" },
    { level: 1, line: "要不我把上次那段《锁麟囊》再放一遍？就一小段。" },
    { level: 0, line: "那我就在这儿，您歇着。" }
  ];

  const REFUSALS = [
    "懒得动，不想下楼。",
    "站着也累，不去了。",
    "戏也不想听，没那个心思。",
    "算了吧，别忙了。",
    "嗯……我歇会儿。"
  ];

  async function runDemo() {
    window.ShigguangDemoActive = true;
    clearTimers();

    api("/control", "POST", { running: false });

    setState({
      level: 4,
      screenMinutes: 42,
      sedentaryMinutes: 45,
      familyDays: 3,
      outings: 2,
      muteRecover: 1.0,
      mood: { level: "平常", dev: 0 },
      log: []
    });
    setSlider("screenMinutes", 42);
    setSlider("sedentaryMinutes", 45);
    setSlider("familyDays", 3);
    setSlider("outings", 2);
    await line("看山", "（奶奶已经连续刷了 42 分钟手机）", false);
    await wait(3000);

    for (let i = 0; i < LADDER.length; i += 1) {
      setState({ level: LADDER[i].level });
      await line("看山", LADDER[i].line, true);
      await wait(5200);
      await line("长辈", REFUSALS[i], false);
      await wait(2600);
    }

    await wait(1500);

    await line("长辈", "别说了，烦得很。", false);
    await wait(2000);
    await line("看山", "好，我不说了。您清静会儿。", true);
    setState({ muteRecover: 0.0, screenMinutes: 0, sedentaryMinutes: 0 });
    setSlider("screenMinutes", 0);
    setSlider("sedentaryMinutes", 0);
    await wait(3500);

    const curve = [
      { screen: 8, sed: 10, rec: 0.13 },
      { screen: 16, sed: 20, rec: 0.27 },
      { screen: 26, sed: 32, rec: 0.47 },
      { screen: 36, sed: 44, rec: 0.67 },
      { screen: 46, sed: 56, rec: 0.87 },
      { screen: 55, sed: 66, rec: 1.0 }
    ];

    for (let i = 0; i < curve.length; i += 1) {
      const c = curve[i];
      setState({ screenMinutes: c.screen, sedentaryMinutes: c.sed, muteRecover: c.rec });
      setSlider("screenMinutes", c.screen);
      setSlider("sedentaryMinutes", c.sed);
      await wait(2600);
    }

    await wait(2000);

    let hot = "特斯拉的辅助驾驶在国内开放了，卖六万四。";
    try {
      const st = await fetch(API + "/status").then((r) => r.json());
      const topics = (st && st.topics) || [];
      if (topics.length > 1) {
        hot = topics[1].title + "。" + (topics[1].summary || "");
      } else if (topics.length === 1) {
        hot = topics[0].title + "。" + (topics[0].summary || "");
      }
    } catch (e) { /* 用默认 */ }

    setState({ level: 3, mood: { level: "平常", dev: 0 } });
    await line("看山", "奶奶，我在网上看到一条，" + hot + "您说这事儿新鲜不？", true);
    await wait(7000);

    await line("长辈", "我们那时候哪见过这些，我那会儿在绣花厂上班。", false);
    await wait(1500);
    await line("看山", "绣花厂啊，那手上功夫得细吧？您绣过什么花样？", true);
    await wait(6500);

    await line("长辈", "牡丹，被面上一朵一朵的。", false);
    await wait(1500);
    await line("看山", "牡丹可不好绣，花瓣得一层压一层。您那时候一天能绣一朵不？", true);
    await wait(6500);

    await line("长辈", "说到这个，我有点饿了。", false);
    await wait(1500);
    await line("看山", "正好，楼下那家川菜馆，老板是自贡人，跟您说一样的话。要不我陪您下去吃碗燃面？", true);
    await wait(8000);

    await line("长辈", "那走吧。", false);
    await wait(1200);
    await line("看山", "好，我给您把外套拿过来。慢慢走，不着急。", true);
    setState({ mood: { level: "精神不错", dev: 0 } });
    await wait(5000);

    await line("看山", "（演示结束）", false);

    await wait(3000);
    window.ShigguangDemoActive = false;
  }

  function bind() {
    const btn = $("btnDemo");
    if (!btn || btn.dataset.sgBound) return;
    btn.dataset.sgBound = "1";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      runDemo();
    }, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }

  window.ShigguangDemo = {
    run: runDemo,
    stop: function () {
      clearTimers();
      window.ShigguangDemoActive = false;
    }
  };
})();
