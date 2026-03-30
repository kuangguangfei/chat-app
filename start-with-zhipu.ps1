# Chat App with 智谱 AI Bot 启动脚本
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "   Chat App with 智谱 AI Bot" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host ""

# 检查是否设置了 ZHIPU_API_KEY
if (-not $env:ZHIPU_API_KEY) {
    Write-Host "⚠️  警告: 未设置 ZHIPU_API_KEY 环境变量" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "获取 API Key: https://open.bigmodel.cn/" -ForegroundColor Gray
    Write-Host ""
    
    $apiKey = Read-Host "请输入你的智谱 API Key (或直接回车跳过)"
    
    if ($apiKey) {
        $env:ZHIPU_API_KEY = $apiKey
        Write-Host "✅ 已临时设置 API Key (仅本次会话有效)" -ForegroundColor Green
    } else {
        Write-Host "⚠️  未配置 API Key，机器人将以提示模式运行" -ForegroundColor Yellow
        Write-Host "   在群里 @ChatGLM 时会提示如何配置" -ForegroundColor Gray
    }
} else {
    Write-Host "✅ 已配置智谱 API Key" -ForegroundColor Green
}

Write-Host ""
Write-Host "启动服务器..." -ForegroundColor Cyan
Write-Host ""

# 启动服务器
node server.js
