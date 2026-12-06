/* 拾光伴 · 策略引擎
 * 输入：刷屏时长、时间、健康数据、互动历史
 * 输出：提议分、该不该开口、当前退让到第几级
 */

const THRESHOLD = 0.50;

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

class Engine {
  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      day: 1,
      minutes: 20 * 60 + 30,      // 20:30
      screenMinutes: 42,
      sedentaryMinutes: 45,      // 连续久坐时长（分钟）
      muteRecover: 1.0,          // 闭嘴后 0→1 的恢复系数
      steps: 1800,
      sleepHours: 6.5,
      systolic: 128,
      familyDays: 3,              // 多久没和子女通话
      outings: 2,                 // 本周出门次数
      proposalsToday: 1,
      rejectionsToday: 0,
      level: 4,
      mood: { level: "平常", dev: 0 },   // 来自语音感知
      accepted: null,
      silence: false,
      memory: [...ELDER.memory],
      log: [],
      cards: []
    };
    this.pushLog("检测到连续刷屏 42 分钟，进入观察窗口", "quiet");
    this.pushLog("等待下一次提议时机", "calc");
  }

  clock() {
    const raw = Number.isFinite(this.state.minutes) ? this.state.minutes : 0;
    const m = ((raw % (24 * 60)) + 24 * 60) % (24 * 60);
    const h = String(Math.floor(m / 60)).padStart(2, "0");
    const mm = String(m % 60).padStart(2, "0");
    return `${h}:${mm}`;
  }

  factors() {
    const s = this.state;
    const hour = (s.minutes % (24 * 60)) / 60;

    // 从 0 起线性，60 分钟到顶（滑杆全程有效）
    const boredom = clamp01(s.screenMinutes / 60);
    const emotional = clamp01(0.35 + s.familyDays * 0.12);

    // 当前情绪：越低落，越需要有人陪；但同时越不想动
    const moodMap = { "情绪低": 0.95, "有点累": 0.70, "平常": 0.30, "精神不错": 0.10 };
    const mood = clamp01(moodMap[s.mood.level] ?? 0.30);

    let feasibility = 1;
    if (s.memory.some(m => m.text.includes("腿"))) feasibility -= 0.15;
    if (hour >= 21 || hour < 7) feasibility -= 0.20;
    if (s.systolic >= 140) feasibility -= 0.25;
    if (s.mood.level === "情绪低") feasibility -= 0.15;
    else if (s.mood.level === "有点累") feasibility -= 0.08;
    feasibility = clamp01(feasibility);

    const novelty = clamp01(1 - s.outings * 0.18);
    // 健康收益：步数越少越该动；久坐越久也越该起来活动
    const stepNeed = clamp01((3000 - s.steps) / 3000);
    const sitNeed = clamp01((s.sedentaryMinutes ?? 45) / 120);
    const healthGain = clamp01(stepNeed * 0.6 + sitNeed * 0.4);
    const interruptCost = clamp01(s.proposalsToday * 0.12 + s.rejectionsToday * 0.08);

    const parts = {
      boredom:    { label: "无聊度",   value: boredom,    weight: 0.28 },
      emotional:  { label: "情感权重", value: emotional,  weight: 0.22 },
      feasibility:{ label: "可行性",   value: feasibility,weight: 0.18 },
      novelty:    { label: "新鲜度",   value: novelty,    weight: 0.12 },
      healthGain: { label: "健康收益", value: healthGain, weight: 0.15 },
      mood:       { label: "当前情绪", value: mood,      weight: 0.10 },
      interruptCost:{ label: "打扰成本", value: interruptCost, weight: -0.30 }
    };

    let total = 0;
    for (const k in parts) total += parts[k].value * parts[k].weight;

    const recover = clamp01(s.muteRecover ?? 1);
    return { parts, total: Math.max(0, Math.min(1, total)) * recover, recover };
  }

  shouldSpeak() {
    if (this.state.silence) return false;
    return this.factors().total >= THRESHOLD;
  }

  currentTask() {
    return TASKS.find(t => t.level === this.state.level) || TASKS[TASKS.length - 1];
  }

  propose() {
    const { parts, total } = this.factors();
    const task = this.currentTask();
    this.state.accepted = null;
    this.pushLog(`计算提议分 ${(total * 100).toFixed(0)}，阈值 ${THRESHOLD * 100}`, "calc");
    if (total < THRESHOLD) {
      this.pushLog("分数没过线，今天不开口", "quiet");
      return { speak: false, parts, total, task: null };
    }
    this.pushLog(`开口，第 ${task.level} 级：${task.title}`, "speak");
    return { speak: true, parts, total, task };
  }

  reject() {
    const s = this.state;
    s.rejectionsToday += 1;
    s.proposalsToday += 1;
    s.screenMinutes += 6;
    const before = s.level;
    s.level = Math.max(0, s.level - 1);
    this.pushLog(`被拒绝，退一级：L${before} → L${s.level}`, "reject");
    this.pushLog(`继续开口，第 ${s.level} 级：${this.currentTask().title}`, "speak");
    const silence = s.level === 0;
    if (silence) s.silence = false;   // 仍然把 L0 说完，只是不再提新的事
    return { speak: true, task: this.currentTask(), silence, parts: this.factors() };
  }

  accept() {
    const task = this.currentTask();
    this.state.accepted = task;
    this.state.screenMinutes = Math.max(0, this.state.screenMinutes - 30);
    if (task.place) {
      this.state.steps += 600;
      this.state.outings += 1;
    }
    this.state.familyDays = 0;
    this.state.memory.push({ text: task.finish, when: "刚刚" });
    this.pushLog(`接受并完成：${task.title}`, "accept");
    return task;
  }

  nextDay() {
    const s = this.state;
    s.day += 1;
    s.minutes = 15 * 60;           // 次日 15:00
    s.screenMinutes = 8;
    s.steps = 180;
    s.proposalsToday = 0;
    s.rejectionsToday = 0;
    s.level = 3;                   // 第二天从更低一级开始
    s.silence = false;
    s.accepted = null;
    this.pushLog("新的一天，从 L3 开始", "calc");
  }

  pushLog(text, kind = "info") {
    this.state.log.unshift({ text, kind, time: this.clock() });
    if (this.state.log.length > 40) this.state.log.pop();
  }

  weekly() {
    const s = this.state;
    return {
      steps: 12000 + s.steps,
      stepsDelta: 3000,
      outings: s.outings,
      talk: 4 + s.outings,
      bp: s.systolic,
      mood: "平稳"
    };
  }
}



