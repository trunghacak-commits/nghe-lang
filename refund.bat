@echo off
cd /d "%~dp0"
title Nghe Lang - vi ky hoan tien
chcp 65001 >nul
node signer/refund.js %*
echo.
pause
