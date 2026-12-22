# PensionSetu Local Windows Setup Script (Native XAMPP PHP + Node.js)
# Run from the repository root: .\infrastructure\scripts\setup-windows.ps1

$ErrorActionPreference = "Stop"

Write-Host "== PensionSetu Native Setup (Windows) ==" -ForegroundColor Cyan

$phpExe = if (Get-Command php -ErrorAction SilentlyContinue) { "php" } elseif (Test-Path "C:\xampp\php\php.exe") { "C:\xampp\php\php.exe" } else { throw "PHP 8.2+ not found. Install PHP or XAMPP." }
Write-Host "Using PHP: $phpExe"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 20+ not found. Install Node.js first."
}

# Backend setup
Push-Location backend
try {
    if (-not (Test-Path ".env")) {
        Copy-Item ".env.example" ".env"
        Write-Host "Created backend/.env from .env.example"
    }
    if (-not (Test-Path "vendor")) {
        if (Get-Command composer -ErrorAction SilentlyContinue) {
            composer install --no-interaction
        } elseif (Test-Path "..\composer.phar") {
            & $phpExe ..\composer.phar install --no-interaction
        } else {
            throw "Composer not found. Install Composer or place composer.phar in repository root."
        }
    }
    if (-not (Select-String -Path ".env" -Pattern "^APP_KEY=base64:" -Quiet)) {
        & $phpExe artisan key:generate --force
    }
    if (-not (Test-Path "database\database.sqlite") -and (Select-String -Path ".env" -Pattern "^DB_CONNECTION=sqlite" -Quiet)) {
        New-Item -ItemType File -Path "database\database.sqlite" -Force | Out-Null
    }
    & $phpExe artisan migrate --force
    & $phpExe artisan db:seed --force
} finally {
    Pop-Location
}

# Frontend setup
Push-Location frontend
try {
    if (-not (Test-Path ".env")) {
        Copy-Item ".env.example" ".env"
    }
    npm install
    npm run build
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "Setup complete!" -ForegroundColor Green
Write-Host "Start backend:  cd backend; $phpExe artisan serve --host=127.0.0.1 --port=8000"
Write-Host "Start frontend: cd frontend; npm run dev"
