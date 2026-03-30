@echo off
chcp 65001 >nul
echo ==========================================
echo    Chat App with 智谱 AI Bot
echo ==========================================
echo.

REM 检查是否设置了 ZHIPU_API_KEY
if "%ZHIPU_API_KEY%"=="" (
  echo ⚠️  警告: 未设置 ZHIPU_API_KEY 环境变量
  echo.
  echo 请先在下方输入你的智谱 API Key，或直接回车使用未配置模式：
  echo （获取 API Key: https://open.bigmodel.cn/）
  echo.
  set /p ZHIPU_INPUT="智谱 API Key: "
  if not "!ZHIPU_INPUT!"=="" (
    set ZHIPU_API_KEY=!ZHIPU_INPUT!
  )
  echo.
)

if "%ZHIPU_API_KEY%"=="" (
  echo ⚠️  未配置 API Key，机器人将以提示模式运行
  echo    在群里 @ChatGLM 时会提示如何配置
) else (
  echo ✅ 已配置智谱 API Key
)

echo.
echo 启动服务器...
echo.
node server.js

pause
