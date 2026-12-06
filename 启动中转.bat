@echo off
chcp 936 >nul
title 拾光伴中转
cd /d "%~dp0"

echo ============================================
echo   拾光伴 · 数据中转
echo   作用：网页和树莓派通过它交换档案与状态
echo ============================================
echo.

netstat -ano | findstr ":5008" | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo [提示] 中转已经在运行（5008 端口被占用），不用重复启动。
    echo        重复启动会产生多个进程抢端口，反而出问题。
    echo.
    echo        关掉这个窗口就行。
    echo.
    pause
    exit /b
)

echo 正在启动…
echo.
py -u pi_bridge.py

echo.
echo 中转已退出。
pause
