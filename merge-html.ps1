$files = Get-ChildItem "c:\Users\k\chat-app\public" -Filter "*.html"
foreach ($f in $files) {
    Write-Host $f.Name
}