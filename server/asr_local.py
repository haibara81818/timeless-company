# -*- coding: utf-8 -*-
"""
拾光伴 · 本地语音识别服务（SenseVoice + sherpa-onnx）

- 只在本机跑，不联网
- 接收 base64 WAV（16k 单声道），返回文字
- 端口 8789，供网页/桌面版直接调用

启动：python asr_local.py
模型：asr_models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/
"""

import base64
import io
import json
import os
import sys
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import sherpa_onnx

BASE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_NAME = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17"
MODEL_DIR = os.environ.get("ASR_MODEL_DIR") or os.path.join(BASE, "asr_models", DEFAULT_NAME)
MODEL = os.path.join(MODEL_DIR, "model.int8.onnx")
TOKENS = os.path.join(MODEL_DIR, "tokens.txt")
PORT = 8789

if not os.path.exists(MODEL):
    print(f"[x] 模型不存在：{MODEL}")
    sys.exit(1)

print("[*] 加载 SenseVoice ...")
recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(
    model=MODEL,
    tokens=TOKENS,
    num_threads=2,
    use_itn=True,
    language="zh",
    debug=False,
)
print(f"[ok] 就绪：http://127.0.0.1:{PORT}/asr")


def decode_wav(data: bytes):
    with wave.open(io.BytesIO(data), "rb") as w:
        rate = w.getframerate()
        channels = w.getnchannels()
        width = w.getsampwidth()
        frames = w.readframes(w.getnframes())

    if width != 2:
        raise ValueError("只支持 16bit WAV")

    samples = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    if channels == 2:
        samples = samples.reshape(-1, 2).mean(axis=1)

    if rate != 16000:
        # 线性重采样到 16k
        ratio = rate / 16000.0
        n = int(len(samples) / ratio)
        idx = np.arange(n) * ratio
        i0 = np.floor(idx).astype(int)
        i1 = np.minimum(i0 + 1, len(samples) - 1)
        frac = idx - i0
        samples = samples[i0] * (1 - frac) + samples[i1] * frac

    return samples


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        body = json.dumps({"ok": True, "service": "sensevoice"}).encode()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length) or b"{}")
            audio_b64 = payload.get("audio", "")
            if not audio_b64:
                raise ValueError("audio required")

            wav = base64.b64decode(audio_b64)
            samples = decode_wav(wav)
            if len(samples) < 1600:
                raise ValueError("audio too short")

            stream = recognizer.create_stream()
            stream.accept_waveform(16000, samples)
            recognizer.decode_stream(stream)
            text = (stream.result.text or "").strip()

            body = json.dumps({"text": text}, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            print(f"[asr] {text}")
        except Exception as exc:
            body = json.dumps({"error": str(exc)}).encode()
            self.send_response(400)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
