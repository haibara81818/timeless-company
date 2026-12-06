@echo off
chcp 65001 >nul
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=
set "PY=C:\Users\28579\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
if not exist "%PY%" set "PY=python"
set ASR_MODEL_DIR=F:\mysustech\asr_local\asr_models\sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17

if exist "%ASR_MODEL_DIR%\model.int8.onnx" (
  echo [1/2] Starting local ASR...
  start "Shiguangban ASR" /min "%PY%" server\asr_local.py
  timeout /t 3 >nul
)

echo [2/2] Starting desktop app...
cd desktop
if not exist node_modules (
  set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
  call npm install --no-audit --no-fund
)
call npm start