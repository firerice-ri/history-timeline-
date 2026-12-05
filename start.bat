@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting history timeline server...
echo Please open http://127.0.0.1:3000 in your browser.
echo Keep this window open. Close it to stop the server.
echo.
node --env-file=.env server.js
echo.
echo Server stopped. Press any key to close...
pause >nul
