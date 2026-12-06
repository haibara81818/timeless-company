/* 拾光伴 · 语音情绪感知（本地）
 *
 * 不录音、不上传：只取 50ms 一帧的声学特征，算完即丢。
 * 方法：个体基线 + 偏离度（z-score），输出四档状态，不做“情绪分类”。
 *
 * 对外：
 *   VoiceSense.start()   开始采集（返回 Promise）
 *   VoiceSense.stop()    结束并返回结果
 *   VoiceSense.reset()   清空基线
 */

const VoiceSense = (() => {
  const KEY = "shiguangban.voice.v1";
  const SIM = new URLSearchParams(location.search).get("mic") === "sim";

  let ctx = null, stream = null, analyser = null, timer = null;
  let frames = [];
  let startedAt = 0;
  let running = false;
  let onLevel = null;

  const DEFAULT_BASELINE = {
    pitch: 185, pitchStd: 28, rate: 3.1, pause: 0.34, energy: 0.05
  };

  function store() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  }

  function save(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  }

  function baseline() {
    const s = store();
    return s.baseline || null;
  }

  function ensureBaseline() {
    const s = store();
    if (!s.baseline) {
      s.baseline = { ...DEFAULT_BASELINE, seeded: true, at: new Date().toISOString() };
      s.trend = s.trend || [];
      save(s);
    }
    return s.baseline;
  }

  /* ---------- 特征 ---------- */

  // 自相关基频（80–400 Hz），够用且不依赖模型
  function pitchOf(buf, fs) {
    const n = buf.length;
    let rms = 0;
    for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / n);
    if (rms < 0.008) return 0;

    const minLag = Math.floor(fs / 400);
    const maxLag = Math.floor(fs / 80);
    let best = -1, bestLag = -1;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < n - lag; i += 2) sum += buf[i] * buf[i + lag];
      if (sum > best) { best = sum; bestLag = lag; }
    }
    if (bestLag < 0) return 0;
    return fs / bestLag;
  }

  function analyzeFrame(buf, fs) {
    let rms = 0, zc = 0;
    for (let i = 1; i < buf.length; i++) {
      rms += buf[i] * buf[i];
      if ((buf[i - 1] >= 0) !== (buf[i] >= 0)) zc++;
    }
    rms = Math.sqrt(rms / buf.length);
    return { rms, zcr: zc / buf.length, pitch: pitchOf(buf, fs), voiced: rms > 0.012 };
  }

  /* ---------- 采集 ---------- */

  async function start(levelCb) {
    if (running) return;
    onLevel = levelCb;
    frames = [];
    startedAt = performance.now();
    running = true;

    if (SIM) return; // 模拟模式不碰麦克风

    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true }
    });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(analyser);

    const buf = new Float32Array(analyser.fftSize);
    timer = setInterval(() => {
      if (!running) return;
      analyser.getFloatTimeDomainData(buf);
      const f = analyzeFrame(buf, ctx.sampleRate);
      frames.push(f);
      if (onLevel) onLevel(Math.min(1, f.rms * 12));
    }, 50);
  }

  function stop() {
    running = false;
    if (timer) { clearInterval(timer); timer = null; }
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    if (ctx) { ctx.close(); ctx = null; }
    const duration = (performance.now() - startedAt) / 1000;
    return summarize(duration);
  }

  function summarize(duration) {
    if (SIM) {
      const base = baseline() || DEFAULT_BASELINE;
      // 模拟“比平时慢、停顿多”的一天
      return finish(duration, {
        pitch: base.pitch * 0.88,
        pitchStd: base.pitchStd * 0.8,
        rate: base.rate * 0.72,
        pause: base.pause * 1.35,
        energy: base.energy * 0.8
      }, duration);
    }

    if (!frames.length) return null;
    const voiced = frames.filter(f => f.voiced);
    const pitches = voiced.map(f => f.pitch).filter(p => p > 60 && p < 420);
    const meanPitch = pitches.length ? pitches.reduce((a, b) => a + b, 0) / pitches.length : 0;
    const std = pitches.length
      ? Math.sqrt(pitches.reduce((a, b) => a + (b - meanPitch) ** 2, 0) / pitches.length)
      : 0;

    // 语速代理：有声段起点数 / 秒
    let onsets = 0;
    for (let i = 1; i < frames.length; i++) {
      if (!frames[i - 1].voiced && frames[i].voiced) onsets++;
    }
    const rate = onsets / Math.max(1, duration);
    const pause = 1 - voiced.length / frames.length;
    const energy = frames.reduce((a, b) => a + b.rms, 0) / frames.length;

    return finish(duration, { pitch: meanPitch, pitchStd: std, rate, pause, energy }, duration);
  }

  function finish(duration, feat, seconds) {
    const base = baseline() || DEFAULT_BASELINE;
    const z = (v, m, s) => (s > 0 ? (v - m) / s : 0);

    // 偏离方向：音高变低、语速变慢、停顿变多 = 偏低落/疲惫
    const zp = z(feat.pitch, base.pitch, base.pitchStd * 1.6);
    const zr = z(feat.rate, base.rate, base.rate * 0.35);
    const zq = z(feat.pause, base.pause, 0.12);

    // 音高变低、语速变慢、停顿变多 -> 偏“累/低”
    const slowScore = Math.max(0, -(zp * 0.4 + zr * 0.35) + zq * 0.25);
    const upScore = Math.max(0, (zp * 0.4 + zr * 0.35) - zq * 0.25);

    let level = "平常";
    if (slowScore > 1.15) level = "情绪低";
    else if (slowScore > 0.6) level = "有点累";
    else if (upScore > 0.8) level = "精神不错";

    const result = {
      level,
      dev: Number(slowScore.toFixed(2)),
      duration: Number(seconds.toFixed(1)),
      features: {
        pitch: Math.round(feat.pitch),
        rate: Number(feat.rate.toFixed(2)),
        pause: Number(feat.pause.toFixed(2))
      },
      simulated: SIM
    };

    logTrend(result);
    return result;
  }

  function logTrend(result) {
    const s = store();
    s.trend = s.trend || [];
    const today = new Date().toISOString().slice(0, 10);
    const last = s.trend.find(t => t.date === today);
    if (last) {
      last.level = result.level;
      last.dev = Math.max(last.dev, result.dev);
      last.n = (last.n || 1) + 1;
    } else {
      s.trend.unshift({ date: today, level: result.level, dev: result.dev, n: 1 });
      s.trend = s.trend.slice(0, 14);
    }
    save(s);
  }

  function trend() {
    return store().trend || [];
  }

  function familyHint() {
    const t = trend().slice(0, 3);
    if (t.length < 3) return "这周记录还不多，等她多说几次";
    const avg = t.reduce((a, b) => a + b.dev, 0) / t.length;
    if (avg > 0.9) return "这周她的声音比平时低一些，可以打个电话问问";
    if (avg > 0.45) return "这周她说话比平时慢一点，状态一般";
    return "这周和平时差不多";
  }

  function reset() {
    const s = store();
    delete s.baseline;
    s.trend = [];
    save(s);
    ensureBaseline();
  }

  function isSim() { return SIM; }

  /** 不碰麦克风，直接生成一次“比平时慢”的模拟结果，用于演示 */
  function simulate() {
    const base = baseline() || DEFAULT_BASELINE;
    return finish(6, {
      pitch: base.pitch * 0.82,
      pitchStd: base.pitchStd * 0.8,
      rate: base.rate * 0.62,
      pause: base.pause * 1.5,
      energy: base.energy * 0.8
    }, 6);
  }

  return { start, stop, simulate, trend, familyHint, reset, ensureBaseline, baseline, isSim, DEFAULT_BASELINE };
})();
