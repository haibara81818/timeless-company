"""拾光伴 · 数据中转（在 Windows 上跑）

三端共用一个小服务：
    网页（老人注册 / 子女查看 / 调度台）  ←→  本服务  ←→  树莓派上的拾光伴

接口（都是 JSON，允许跨域）：
    GET  /status            一次性拿全部（网页轮询用）
    GET  /profile           老人档案
    POST /profile           保存老人档案
    GET  /control           {"running": bool}
    POST /control           调度台"开始运行/停止"
    POST /state             树莓派上报当前状态
    POST /inputs            调度台调整状态输入（步数/睡眠/血压/通话天数/出门次数/情绪）
    GET  /ping

用法：
    py pi_bridge.py           # 默认 0.0.0.0:5008
    py pi_bridge.py 5009
"""

import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5008
HERE = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(HERE, "bridge_state.json")

LOCK = threading.Lock()

DEFAULT_PROFILE = {
    "name": "王秀兰",
    "gender": "女",
    "age": 72,
    "hometown": "四川自贡",
    "family": "女儿小敏，在南山上班",
    "likes": ["听戏", "腌菜", "桂花"],
    "memories": [
        {"text": "想吃槐花", "when": "三天前"},
        {"text": "腿有点疼", "when": "昨天"},
        {"text": "想给小敏打电话", "when": "上周"},
    ],
}

DEFAULT_STATE = {
    "awake": False,
    "level": 4,
    "score": 0.0,
    "mood": "平常",
    "last_heard": "",
    "last_reply": "",
    "card": "",
    "at": 0,
}

DEFAULT_INPUTS = {
    "steps": 1800,
    "sleepHours": 6.5,
    "systolic": 128,
    "familyDays": 3,
    "outings": 2,
    "mood": "平常",
}

DATA = {
    "topics": [],
    "moodHistory": [],
    "speakQueue": [],
    "cleanup": 0,
    "profile": dict(DEFAULT_PROFILE),
    "control": {"running": False},
    "state": dict(DEFAULT_STATE),
    "inputs": dict(DEFAULT_INPUTS),
}


def load():
    if os.path.isfile(DATA_FILE):
        try:
            with open(DATA_FILE, "r", encoding="utf-8") as f:
                saved = json.load(f)
            for key in DATA:
                if key not in saved:
                    continue
                # 列表整体替换，字典做合并
                if isinstance(DATA[key], dict):
                    DATA[key].update(saved[key])
                else:
                    # list / int / str 都整体替换
                    DATA[key] = saved[key]
            print(f"已读取 {DATA_FILE}")
        except (OSError, ValueError) as e:
            print(f"读取失败，用默认值: {e}")


def save():
    try:
        with open(DATA_FILE, "w", encoding="utf-8") as f:
            json.dump(DATA, f, ensure_ascii=False, indent=2)
    except OSError as e:
        print(f"保存失败: {e}")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _send(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except ValueError:
            return {}

    def do_OPTIONS(self):
        self._send(200, {"ok": True})

    def do_GET(self):
        path = self.path.split("?")[0]
        with LOCK:
            if path == "/speak":
                items = DATA["speakQueue"]
                DATA["speakQueue"] = []
                return self._send(200, {"items": items})
            if path == "/ping":
                return self._send(200, {"ok": True, "time": time.time()})
            if path == "/status":
                return self._send(200, {
                    "ok": True,
                    "profile": DATA["profile"],
                    "control": DATA["control"],
                    "state": DATA["state"],
                    "inputs": DATA["inputs"],
                    "topics": DATA["topics"],
                    "moodHistory": DATA["moodHistory"],
                    "cleanup": DATA.get("cleanup", 0),
                })
            if path == "/profile":
                return self._send(200, DATA["profile"])
            if path == "/control":
                return self._send(200, DATA["control"])
            if path == "/state":
                return self._send(200, DATA["state"])
        self._send(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        path = self.path.split("?")[0]
        body = self._body()
        with LOCK:
            if path == "/profile":
                DATA["profile"].update(body)
                save()
                print(f"[档案] {DATA['profile'].get('name')} "
                      f"爱好 {len(DATA['profile'].get('likes') or [])} 项 "
                      f"回忆 {len(DATA['profile'].get('memories') or [])} 条")
                return self._send(200, {"ok": True, "profile": DATA["profile"]})

            if path == "/control":
                running = bool(body.get("running"))
                DATA["control"]["running"] = running
                save()
                print(f"[控制] 拾光伴 {'开始运行' if running else '停止'}")
                return self._send(200, {"ok": True, "control": DATA["control"]})

            if path == "/state":
                DATA["state"].update(body)
                DATA["state"]["at"] = time.time()
                history = body.get("moodHistory")
                if history:
                    DATA["moodHistory"] = history[-20:]
                save()
                heard = (DATA["state"].get("last_heard") or "")[:20]
                print(f"[状态] L{DATA['state'].get('level')} "
                      f"分 {DATA['state'].get('score'):.2f} 听到 {heard!r}")
                return self._send(200, {"ok": True})

            if path == "/pause_all":
                DATA["control"]["running"] = False
                DATA["speakQueue"] = []
                DATA["cleanup"] = int(DATA.get("cleanup") or 0) + 1
                save()
                print("[一键暂停] 已通知树莓派清场")
                return self._send(200, {"ok": True, "cleanup": DATA["cleanup"]})

            if path == "/speak":
                text = (body.get("text") or "").strip()
                if text:
                    DATA["speakQueue"].append(text)
                    print(f"[播报] 排队: {text[:24]}")
                return self._send(200, {"ok": True, "queued": len(DATA["speakQueue"])})

            if path == "/topics":
                items = body.get("items") or []
                DATA["topics"] = items[:12]
                save()
                print(f"[热榜] 收到 {len(DATA['topics'])} 条")
                return self._send(200, {"ok": True, "count": len(DATA["topics"])})

            if path == "/inputs":
                DATA["inputs"].update(body)
                save()
                print(f"[输入] {DATA['inputs']}")
                return self._send(200, {"ok": True, "inputs": DATA["inputs"]})

        self._send(404, {"ok": False, "error": "not found"})


def main():
    load()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"拾光伴中转已启动: http://127.0.0.1:{PORT}")
    print(f"树莓派应配置: SHIGUANG_BRIDGE=http://<本机IP>:{PORT}")
    print("Ctrl+C 停止")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n停止")
    finally:
        with LOCK:
            save()
        server.server_close()


if __name__ == "__main__":
    main()
