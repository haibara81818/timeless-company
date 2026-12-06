/* 拾光伴 · 录音（16k 单声道 WAV）
 *
 * 浏览器自带的语音识别在部分网络下不可用，这里改为：
 *   录音 → 转成 16k 单声道 WAV → base64 → 交给服务端识别
 *
 * 只上传这一次的音频，不落盘；识别完即丢弃。
 */

const Recorder = (() => {
  let ctx = null;
  let stream = null;
  let source = null;
  let processor = null;
  let chunks = [];
  let lastSeconds = 0;
  let lastPeak = 0;
  let recording = false;

  function supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.AudioContext);
  }

  async function start() {
    if (!supported()) return false;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
    });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {}); // 不等待，避免卡住流程
    }
    source = ctx.createMediaStreamSource(stream);
    processor = ctx.createScriptProcessor(4096, 1, 1);
    chunks = [];

    processor.onaudioprocess = (e) => {
      if (!recording) return;
      chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    };

    source.connect(processor);
    processor.connect(ctx.destination);
    recording = true;
    return true;
  }

  function resample(input, fromRate, toRate) {
    if (fromRate === toRate) return input;
    const ratio = fromRate / toRate;
    const length = Math.round(input.length / ratio);
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const pos = i * ratio;
      const i0 = Math.floor(pos);
      const i1 = Math.min(i0 + 1, input.length - 1);
      const frac = pos - i0;
      out[i] = input[i0] * (1 - frac) + input[i1] * frac;
    }
    return out;
  }

  function encodeWav(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, samples.length * 2, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buffer);
  }

  function base64(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  /** 停止并返回 base64 wav；没有声音时返回空串 */
  function stop() {
    recording = false;
    try {
      if (processor) processor.disconnect();
      if (source) source.disconnect();
      if (stream) stream.getTracks().forEach((t) => t.stop());
    } catch {}

    const rate = ctx ? ctx.sampleRate : 44100;
    try { if (ctx) ctx.close(); } catch {}
    ctx = null;

    if (!chunks.length) return "";

    let total = 0;
    chunks.forEach((c) => (total += c.length));
    let merged = new Float32Array(total);
    let pos = 0;
    chunks.forEach((c) => { merged.set(c, pos); pos += c.length; });

    lastSeconds = merged.length / rate;

    // 峰值归一化：老人说话轻，先把音量抬到可用范围
    let peak = 0;
    for (let i = 0; i < merged.length; i++) {
      const v = Math.abs(merged[i]);
      if (v > peak) peak = v;
    }
    lastPeak = peak;
    if (peak > 0.002) {
      const gain = Math.min(6, 0.8 / peak);
      for (let i = 0; i < merged.length; i++) merged[i] *= gain;
    }

    // 去掉首尾静音，避免讯飞把静音当成“说完了”
    const threshold = 0.012;
    let first = 0;
    let last = merged.length - 1;
    while (first < merged.length && Math.abs(merged[first]) < threshold) first++;
    while (last > first && Math.abs(merged[last]) < threshold) last--;
    if (last > first) {
      const pad = Math.floor(rate * 0.1);
      const start = Math.max(0, first - pad);
      const end = Math.min(merged.length, last + pad);
      merged = merged.slice(start, end);
    }

    const samples = resample(merged, rate, 16000);
    if (samples.length < 1600) return ""; // 少于 0.1 秒，当作没说话

    return base64(encodeWav(samples, 16000));
  }

  return {
    supported, start, stop,
    get lastSeconds() { return lastSeconds; },
    get lastPeak() { return lastPeak; }
  };
})();
