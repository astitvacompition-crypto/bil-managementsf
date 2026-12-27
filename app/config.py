import os
from pathlib import Path

APP_NAME = "Bills Manage"
APP_VERSION = "1.0.0"

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("LEDGERLY_DATA_DIR", BACKEND_DIR / "data")).resolve()
DB_PATH = DATA_DIR / "ledgerly.db"
STORAGE_DIR = DATA_DIR / "storage"

DOCUMENTS_DIR = STORAGE_DIR / "documents"
ORIGINALS_DIR = STORAGE_DIR / "originals"
THUMBNAILS_DIR = STORAGE_DIR / "thumbnails"
BACKUPS_DIR = STORAGE_DIR / "backups"

DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DB_PATH.as_posix()}")

TESSERACT_CMD = os.environ.get("TESSERACT_CMD") or None
OCR_LANG = os.environ.get("OCR_LANG", "eng")

FRONTEND_DIST = Path(
    os.environ.get("FRONTEND_DIST", (BACKEND_DIR.parent / "frontend" / "dist"))
).resolve()

for _dir in (DATA_DIR, STORAGE_DIR, DOCUMENTS_DIR, ORIGINALS_DIR, THUMBNAILS_DIR, BACKUPS_DIR):
    _dir.mkdir(parents=True, exist_ok=True)

DEFAULT_SETTINGS = {
    "business_name": "My Shop",
    "business_address": "",
    "business_phone": "",
    "business_gstin": "",
    "currency": "INR",
    "currency_symbol": "Rs.",
    "sync_mode": "off",
}
