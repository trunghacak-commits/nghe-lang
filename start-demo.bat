@echo off
cd /d "%~dp0"
title Nghe Lang - may chu demo (dung dong cua so nay)
where node >nul 2>nul
if errorlevel 1 (
  echo Chua co Node.js. Cai ban LTS tai https://nodejs.org roi chay lai.
  pause
  exit /b 1
)
chcp 65001 >nul
if not exist node_modules (
  echo Dang cai thu vien, lan dau mat vai phut va can mang...
  call npm ci --include=dev --no-audit --no-fund
  if errorlevel 1 goto loi
)
node tools/setup.js
if errorlevel 1 goto loi
if not exist client\dist\index.html (
  call npm run build
  if errorlevel 1 goto loi
)
start "" /b cmd /c "ping -n 9 127.0.0.1 >nul & start http://localhost:3000"
node server/index.js
:loi
echo.
echo May chu da dung. Neu co loi, chup man hinh nay gui vao chat.
pause
