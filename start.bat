@echo off
chcp 65001 >nul
echo =================================
echo     内网聊天服务器
echo =================================
echo.
echo 正在启动服务器...
echo.
set PORT=3001
node server.js
pause
