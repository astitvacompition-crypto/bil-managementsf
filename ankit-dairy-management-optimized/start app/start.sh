#!/usr/bin/env bash
set -e
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "Starting Ledgerly Pro..."

if [ ! -x "backend/venv/bin/python" ]; then
  echo "Creating Python environment..."
  python3 -m venv backend/venv
  backend/venv/bin/python -m pip install -r backend/requirements.txt
fi

if [ ! -f "frontend/dist/index.html" ]; then
  echo "Building the web app..."
  (cd frontend && { [ -d node_modules ] || npm install; } && npm run build)
fi

echo "Open http://127.0.0.1:8000 in your browser. Press Ctrl+C to stop."
cd backend
exec venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
