#!/usr/bin/env bash
# 树莓派一键安装：依赖 + 服务 + 开机自启
# 用法：把整个项目放到 /home/pi/shiguangban，然后 bash pi/install.sh

set -e
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
USER_NAME="$(whoami)"

echo "项目目录: $APP_DIR"

echo "[1/5] 安装系统依赖"
sudo apt-get update
sudo apt-get install -y chromium-browser unclutter xdotool python3-gpiozero python3-pigpio

echo "[2/5] 检查 Node"
if ! command -v node >/dev/null 2>&1; then
  echo "请先安装 Node 18+：curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs"
  exit 1
fi
node -v

echo "[3/5] 安装项目依赖"
cd "$APP_DIR"
npm install --no-audit --no-fund || true

echo "[4/5] 写入 systemd 服务"
sudo tee /etc/systemd/system/shiguangban.service >/dev/null <<EOF
[Unit]
Description=Shiguangban local server
After=network-online.target

[Service]
Type=simple
User=$USER_NAME
WorkingDirectory=$APP_DIR
Environment=PORT=8787
# 如需本地模型/代理 Key，取消下面一行注释并填写
# Environment=DEEPSEEK_API_KEY=sk-xxx
ExecStart=$(command -v node) $APP_DIR/server/proxy.mjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

sudo tee /etc/systemd/system/shiguangban-kiosk.service >/dev/null <<EOF
[Unit]
Description=Shiguangban kiosk
After=graphical.target shiguangban.service
Requires=shiguangban.service

[Service]
Type=simple
User=$USER_NAME
Environment=DISPLAY=:0
Environment=XAUTHORITY=/home/$USER_NAME/.Xauthority
ExecStart=/bin/bash $APP_DIR/pi/kiosk.sh
Restart=always
RestartSec=3

[Install]
WantedBy=graphical.target
EOF

echo "[5/5] 启用服务"
sudo systemctl daemon-reload
sudo systemctl enable shiguangban.service
sudo systemctl enable shiguangban-kiosk.service
sudo systemctl start shiguangban.service

echo
echo "完成。"
echo "  查看服务：systemctl status shiguangban"
echo "  看界面：  sudo systemctl start shiguangban-kiosk"
echo "  局域网访问调度台：http://$(hostname -I | awk '{print $1}'):8787/#console"
