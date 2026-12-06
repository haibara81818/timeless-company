@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo Checking local model service on 127.0.0.1:11434 ...
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 3 -UseBasicParsing | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo.
  echo [!] Ollama is not running.
  echo     1. Install Ollama: https://ollama.com/download
  echo     2. Run: ollama pull qwen2.5:1.5b-instruct
  echo     3. Keep Ollama running, then double-click this file again.
  pause
  exit /b 1
)

set DEEPSEEK_BASE=http://127.0.0.1:11434/v1/chat/completions
set DEEPSEEK_MODEL=qwen2.5:1.5b-instruct
set DEEPSEEK_API_KEY=ollama

echo [OK] Using local model %DEEPSEEK_MODEL%
start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:8787"
node server\proxy.mjs
pause