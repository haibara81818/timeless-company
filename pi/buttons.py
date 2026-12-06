#!/usr/bin/env python3
# 树莓派物理按键 → 键盘事件（页面已监听 1/2/3/4）
#
# 接线：按键一端接 GPIO，另一端接 GND（内部上拉，按下为低）
#
#   GPIO17 → 好
#   GPIO27 → 换一个
#   GPIO22 → 做完了
#   GPIO23 → 说话（麦克风）
#
# 运行：DISPLAY=:0 python3 pi/buttons.py
# 随桌面自启：把本文件加进 ~/.config/autostart 或在 kiosk.sh 里后台启动

import os
import subprocess
import time

from gpiozero import Button

MAP = {
    17: "1",  # 好
    27: "2",  # 换一个
    22: "3",  # 做完了
    23: "4",  # 说话
}


def press(key: str) -> None:
    # xdotool 需要 DISPLAY；kiosk 服务里已设置
    subprocess.run(["xdotool", "key", key], check=False)


def main() -> None:
    buttons = []
    for pin, key in MAP.items():
        btn = Button(pin, pull_up=True, bounce_time=0.08)
        btn.when_pressed = lambda k=key: press(k)
        buttons.append(btn)

    print("按键已就绪：17=好 27=换一个 22=做完了 23=说话")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
