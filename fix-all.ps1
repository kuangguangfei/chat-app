$file = "c:\Users\k\chat-app\public\index.html"
$content = Get-Content $file -Raw

# 1. Font Awesome CSS -> CDN (必须最先处理，避免被后续规则影响)
$content = $content -replace 'href="\./kk微聊_files/all\.min\.css"', 'href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"'

# 2. 其他 CSS -> css/
$content = $content -replace 'href="\./kk微聊_files/style\.css"', 'href="css/style.css"'
$content = $content -replace 'href="\./kk微聊_files/forward-modal-enhance\.css"', 'href="css/forward-modal-enhance.css"'
$content = $content -replace 'href="\./kk微聊_files/multiselect\.css"', 'href="css/multiselect.css"'
$content = $content -replace 'href="\./kk微聊_files/merged-forward\.css"', 'href="css/merged-forward.css"'
$content = $content -replace 'href="\./kk微聊_files/forward-type\.css"', 'href="css/forward-type.css"'
$content = $content -replace 'href="\./kk微聊_files/cropper\.min\.css"', 'href="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.5.13/cropper.min.css"'

# 3. JS -> CDN
$content = $content -replace 'src="[^"]*jquery[^"]*"', 'src="https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.0/jquery.min.js"'
$content = $content -replace 'src="[^"]*socket\.io[^"]*"', 'src="https://cdnjs.cloudflare.com/ajax/libs/socket.io/4.7.2/socket.io.js"'
$content = $content -replace 'src="[^"]*cropper[^"]*"', 'src="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.5.13/cropper.min.js"'

# 4. 图片路径 -> /uploads/
$content = $content -replace '\.\/kk%E5%BE%AE%E8%81%8A_files\/', '/uploads/'
$content = $content -replace '\.\/kk微聊_files\/', '/uploads/'

# 5. 清理空的 src 属性
$content = $content -replace 'src=""', ''

Set-Content -Path $file -Value $content -NoNewline
Write-Host "Done"