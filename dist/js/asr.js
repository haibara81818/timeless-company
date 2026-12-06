/* 拾光伴 · 语音识别
 *
 * 用浏览器自带的 Web Speech API（Chrome / Edge / Safari 16+）。
 * 不联网到第三方服务，也不需要 Key；识别由浏览器厂商的语音服务完成。
 *
 * 不支持时返回 false，前端退回“只分析韵律、不转文字”。
 */

const ASR = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let onErrorCb = null;
  let finalText = "";
  let interim = "";

  function supported() {
    return !!SR;
  }

  function start(onUpdate, onError) {
    if (!SR) return false;
    finalText = "";
    interim = "";

    rec = new SR();
    rec.lang = "zh-CN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (onUpdate) onUpdate(finalText, interim);
    };

    onErrorCb = onError || null;
    rec.onerror = (event) => {
      if (onErrorCb) onErrorCb(event.error || "unknown");
    };
    rec.onend = () => {};

    try {
      rec.start();
      return true;
    } catch {
      return false;
    }
  }

  function stop() {
    if (rec) {
      try { rec.stop(); } catch {}
    }
    return (finalText || interim || "").trim();
  }

  /** 停止并等待最终结果（最多 2.5 秒） */
  function stopAndWait(timeout = 2500) {
    if (!rec) return Promise.resolve("");
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve((finalText || interim || "").trim());
      };
      rec.onend = finish;
      rec.onerror = finish;
      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          if (r.isFinal) finalText += r[0].transcript;
          else interim = r[0].transcript;
        }
      };
      try { rec.stop(); } catch { finish(); }
      setTimeout(finish, timeout);
    });
  }

  return { supported, start, stop, stopAndWait };
})();
