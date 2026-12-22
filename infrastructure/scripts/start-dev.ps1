# Start PensionSetu local native servers in separate background windows (Windows)
# Run from repo root: .\infrastructure\scripts\start-dev.ps1

$phpExe = if (Get-Command php -ErrorAction SilentlyContinue) { "php" } elseif (Test-Path "C:\xampp\php\php.exe") { "C:\xampp\php\php.exe" } else { throw "PHP not found" }

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PWD\backend'; & '$phpExe' artisan serve --host=127.0.0.1 --port=8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PWD\frontend'; npm run dev"

Write-Host "Started PensionSetu backend (http://127.0.0.1:8000) and frontend (http://127.0.0.1:5173)." -ForegroundColor Green
