@echo off
chcp 65001 >nul
title BECA Self-Hosted IoT Server v5.0 (SQLite + WebSocket + Ngrok)
cd /d "%~dp0"
echo ====================================================================
echo  KHOI CHAY BECA SELF-HOSTED IOT SERVER v5.0 + DUONG HAM NGROK
echo ====================================================================
echo.
node src/server.js
echo.
pause

