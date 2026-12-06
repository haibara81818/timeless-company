/**
 * 拾光伴 桌面版（Electron）
 *
 * 做的事：
 *   1. 在本机起一个静态 + 代理服务（复用 server/proxy.mjs）
 *   2. 打开窗口加载 http://127.0.0.1:8787/?proactive=1
 *   3. 关闭窗口时缩到托盘，后台继续跑（backgroundThrottling = false）
 *
 * 运行：cd desktop && npm start
 */

const { app, BrowserWindow, Tray, Menu, nativeImage, shell, powerMonitor, ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const PORT = 8787;
const BASE = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "..");
const ROOT = BASE;
let win = null;
let tray = null;
let server = null;

function readKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY.trim();
  // 打包后 asar 是只读的，优先读 exe 同目录的 key.txt
  const candidates = [
    path.join(path.dirname(process.execPath), "key.txt"),
    path.join(__dirname, "key.txt")
  ];
  for (const file of candidates) {
    try {
      const key = fs.readFileSync(file, "utf8").trim();
      if (key) return key;
    } catch {}
  }
  return "";
}

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(ROOT, "server", "proxy.mjs")], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(PORT),
        ELECTRON_RUN_AS_NODE: "1",
        DEEPSEEK_API_KEY: readKey()
      },
      stdio: ["ignore", "pipe", "pipe"]
    });

    let ready = false;
    const onData = (buf) => {
      const text = buf.toString();
      if (!ready && /127\.0\.0\.1/.test(text)) {
        ready = true;
        resolve();
      }
    };
    server.stdout.on("data", onData);
    server.stderr.on("data", (b) => console.error("[server]", b.toString()));
    server.on("exit", (code) => {
      if (!ready) reject(new Error("server exited: " + code));
    });

    setTimeout(() => {
      if (!ready) resolve(); // 兜底：端口可能已在跑
    }, 3000);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 860,
    title: "拾光伴",
    backgroundColor: "#F5F0E8",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      backgroundThrottling: false // 最小化后定时器仍然准点
    }
  });

  win.loadURL(`http://127.0.0.1:${PORT}/?proactive=1`);

  win.on("close", (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function createTray() {
  const iconPath = path.join(ROOT, "dist", "assets", "icon-192.png");
  let icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) icon = nativeImage.createEmpty();

  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("拾光伴 · 后台运行中");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "显示看山", click: () => { win.show(); win.focus(); } },
      { label: "在浏览器打开", click: () => shell.openExternal(`http://127.0.0.1:${PORT}/`) },
      { type: "separator" },
      {
        label: "退出",
        click: () => {
          app.isQuitting = true;
          app.quit();
        }
      }
    ])
  );

  tray.on("click", () => {
    if (win.isVisible()) win.hide();
    else { win.show(); win.focus(); }
  });
}

ipcMain.handle("sense", () => {
  let idle = 0;
  try { idle = powerMonitor.getSystemIdleTime(); } catch {}
  return {
    idleSeconds: idle,
    focused: !!(win && win.isFocused()),
    locked: false
  };
});

app.whenReady().then(async () => {
  try {
    await startServer();
  } catch (err) {
    console.error("启动本地服务失败：", err);
  }
  createWindow();
  createTray();
});

app.on("before-quit", () => {
  app.isQuitting = true;
  if (server) server.kill();
});

app.on("window-all-closed", (e) => {
  // 保持后台运行，不退出
});
