#!/usr/bin/env bash
# 在树莓派桌面上全屏打开老人端（等待本地服务就绪）

URL="http://127.0.0.1:8787/?skip=1"

for i in $(seq 1 30); do
  if curl -s -o /dev/null "$URL"; then break; fi
  sleep 1
done

# 隐藏鼠标指针
unclutter -idle 0.5 -root &

# 关闭屏保与休眠（可选）
xset s off || true
xset -dpms || true

exec chromium-browser \
  --kiosk \
  --noerrdialogs \
  --disable-infobars \
  --disable-session-crashed-bubble \
  --autoplay-policy=no-user-gesture-required \
  --check-for-update-interval=31536000 \
  "$URL"
