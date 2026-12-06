@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js not found. Install Node 18+ first.
  pause
  exit /b 1
)

if "%DEEPSEEK_API_KEY%"=="" set /p DEEPSEEK_API_KEY=Paste DeepSeek API Key (sk-...), Enter to skip: 

if "%DEEPSEEK_API_KEY%"=="" (
  echo [!] No key. Opening template mode.
  start "" "dist\index.html"
  exit /b 0
)

echo [OK] Starting local proxy at http://127.0.0.1:8787 ...
start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:8787"
node server\proxy.mjs
pause