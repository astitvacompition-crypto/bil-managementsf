@echo off
chcp 65001 >nul
title Ledgerly Pro
cd /d "%~dp0.."

echo Starting Ledgerly Pro...
if not exist "backend\venv\Scripts\python.exe" (
    echo Creating Python environment...
    python -m venv backend\venv
    backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
)
if not exist "frontend\dist\index.html" (
    echo Building the web app...
    cd frontend
    if not exist "node_modules" call npm install
    call npm run build
    cd ..
)
echo Open http://127.0.0.1:8000 in your browser. Press Ctrl+C to stop.
cd backend
venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
