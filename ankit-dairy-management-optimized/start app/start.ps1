$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host "Starting Ledgerly Pro..."

$Python = Join-Path $Root "backend\venv\Scripts\python.exe"
if (-not (Test-Path $Python)) {
    Write-Host "Creating Python environment..."
    python -m venv (Join-Path $Root "backend\venv")
    & $Python -m pip install -r (Join-Path $Root "backend\requirements.txt")
}

$Index = Join-Path $Root "frontend\dist\index.html"
if (-not (Test-Path $Index)) {
    Write-Host "Building the web app..."
    Push-Location (Join-Path $Root "frontend")
    if (-not (Test-Path "node_modules")) { npm install }
    npm run build
    Pop-Location
}

Write-Host "Open http://127.0.0.1:8000 in your browser. Press Ctrl+C to stop."
Set-Location (Join-Path $Root "backend")
& $Python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
