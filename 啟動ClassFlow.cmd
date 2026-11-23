@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules\next\dist\bin\next (
  echo 請先在此目錄執行 npm.cmd ci 安裝套件。
  pause
  exit /b 1
)
echo ClassFlow 啟動後，請開啟 http://127.0.0.1:3100
node node_modules\next\dist\bin\next dev --hostname 127.0.0.1 --port 3100
pause
