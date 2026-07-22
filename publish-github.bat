@echo off
setlocal
cd /d "%~dp0"
echo Menjalankan publisher GestureCam AI...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish-github.ps1"
if errorlevel 1 (
  echo.
  echo Proses gagal. Baca pesan error di atas.
) else (
  echo.
  echo Proses selesai.
)
pause
