@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=C:\Users\28579\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
if not exist "%PY%" set "PY=python"
set ASR_MODEL_DIR=F:\mysustech\asr_local\asr_models\sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17

if not exist "%ASR_MODEL_DIR%\model.int8.onnx" (
  echo [!] SenseVoice model not found at %ASR_MODEL_DIR%
  pause
  exit /b 1
)

echo [1/1] Starting local ASR at http://127.0.0.1:8789 ...
"%PY%" server\asr_local.py
pause