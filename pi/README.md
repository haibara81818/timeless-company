# 树莓派部署（拾光伴 老人端）

> 和 MCU 不同：树莓派是一台 Linux 电脑，**不用把逻辑拆到服务器**——
> 现有的一套代码可以直接在派上跑，家庭码同步、热榜、模型都能用。

## 一、整体形态

```
树莓派（4B/5）
 ├─ 触摸屏 7"（HDMI/DSI）     ← 老人端全屏
 ├─ USB 麦克风 + 喇叭          ← 语音
 ├─ 4 个物理按键（GPIO）       ← 好 / 换一个 / 做完了 / 说话
 ├─ Node 服务 127.0.0.1:8787   ← 现有 server/proxy.mjs
 └─ Chromium kiosk            ← 打开老人端
```

外网可选：家庭码同步走 Netlify（`/api/family`），子女手机能看到她的近况。

## 二、三步装好

```bash
# 1. 把项目拷到树莓派
scp -r 黑客松 pi@raspberrypi.local:/home/pi/shiguangban

# 2. 进目录，跑安装脚本
ssh pi@raspberrypi.local
cd /home/pi/shiguangban
bash pi/install.sh

# 3. 启动界面
sudo systemctl start shiguangban-kiosk
```

装完后：

- `systemctl status shiguangban` 看服务；
- 桌面会自动全屏打开老人端；
- 同一局域网内，手机访问 `http://树莓派IP:8787/#console` 可看调度台。

## 三、物理按键

接线（按键另一端接 GND）：

| GPIO | 功能 | 页面快捷键 |
|---|---|---|
| GPIO17 | 好 | `1` |
| GPIO27 | 换一个 | `2` |
| GPIO22 | 做完了 | `3` |
| GPIO23 | 说话 | `4` |

启动按键桥接：

```bash
DISPLAY=:0 python3 pi/buttons.py
```

开机自启：在 `~/.config/autostart/` 建一个 `.desktop`：

```ini
[Desktop Entry]
Type=Application
Name=Shiguangban Buttons
Exec=python3 /home/pi/shiguangban/pi/buttons.py
X-GNOME-Autostart-enabled=true
```

## 四、语音

树莓派上建议用 **USB 声卡 + 全向麦**（如 ReSpeaker 2-Mic HAT）。

- 录音：页面里的 `Recorder` 会走浏览器麦克风，Chromium 需要允许权限；
- 识别：优先走讯飞 `/api/asr`（已配好），国内稳定；
- 播放：Chromium 输出到 3.5mm/USB 音箱，`alsamixer` 调音量。

权限问题：Chromium 首次会弹麦克风授权，kiosk 模式下用启动参数放行：

```
--use-fake-ui-for-media-stream   # 仅演示环境；正式建议预置权限
```

## 五、断网怎么办

树莓派上引擎是本地跑的，**断网仍然能算分、能退让、能说话**，只是：

| 能力 | 断网时 |
|---|---|
| 提议分 / 五级阶梯 | ✅ 本地 |
| 记忆 / 锚点 | ✅ 本地（localStorage） |
| 热榜 / 话题 | ⚠️ 用最后一次快照 |
| 大模型回复 | ❌ 退回模板语气 |

## 六、开机自启与看门狗

```bash
sudo systemctl enable shiguangban shiguangban-kiosk
```

两个服务都带 `Restart=always`；Chromium 崩溃会自动拉起。

## 七、和网页版的关系

同一套代码，三种形态：

| 形态 | 入口 |
|---|---|
| 网页 | https://shiguangban.netlify.app |
| 桌面 | Electron 安装包 |
| 树莓派 | kiosk 全屏 + GPIO 按键 |

记忆通过家庭码互通：派上生成的码，子女手机输入同一个码即可。

## 八、注意事项

1. **SD 卡寿命**：Chromium 缓存写入频繁，建议给 `/var/log` 和 `~/.cache` 挂 tmpfs，或每月备份镜像；
2. **散热**：4B 长时间 kiosk 会到 70°C，加个小风扇；
3. **屏幕常亮**：`xset s off -dpms` 已在 kiosk.sh 里；
4. **音频延迟**：Chromium 的 WebAudio 有 100–200ms 延迟，属正常；
5. **触摸**：7" 触摸屏可直接点「好 / 换一个」，物理按键是补充。
