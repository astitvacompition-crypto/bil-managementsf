# Ledgerly Pro

Offline-first shop management app: bills, smart scanner, documents, finance, inventory, suppliers and customers, tasks, Excel export and backups. All data stays on your computer.

## Start the app

From this folder, run one of these:

- Windows: double-click `start.bat` (or run `start.ps1` in PowerShell)
- Linux/macOS: `bash start.sh`

The script creates the Python environment, installs packages, builds the web app and starts the server. Then open **http://127.0.0.1:8000**.

On first run, setup can take a few minutes. Later starts are fast.

## Optional tools

- **Tesseract OCR** gives automatic bill text reading (bill number, date, total, GSTIN). Without it, scanning, PDF creation and bill entry still work, and you can type bill details by hand. Windows: install from https://github.com/UB-Mannheim/tesseract/wiki, or set `TESSERACT_CMD` to `tesseract.exe`.
- **Phone camera scanner**: open the app on the phone with HTTPS or localhost. On a plain local network address, use "Upload photo" instead.

## Data and backups

- Data folder: `backend/data` (SQLite database + stored files).
- Backup & Settings page: create a ZIP backup, download it, import it on another device, restore, and edit shop profile.
- Reports & Export page: export bills, expenses, inventory, payments, contacts and a financial report to Excel.
- Install as an app: use the browser's Install / Add to Home Screen button (PWA).

## Manual start (development)

```bash
# Backend
cd backend
venv/Scripts/python -m uvicorn app.main:app --reload --port 8000

# Frontend (hot reload at http://127.0.0.1:5173)
cd frontend
npm run dev
```

Check the API: `backend/venv/Scripts/python scripts/smoke_test.py` (backend must be running).
