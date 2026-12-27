from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import config
from .database import init_db
from .routers import (
    backup, bills, dashboard, documents, export, finance, folders, inventory,
    parties, scan, settings, tasks,
)
from .services.ocr import tesseract_available

DESCRIPTION = (
    "Bills Manage - offline-first shop bill, document, finance and inventory manager. "
    "All data stays on your computer."
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Bills Manage API", version=config.APP_VERSION, description=DESCRIPTION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Document-Found", "X-Document-Corners"],
)

app.mount("/storage", StaticFiles(directory=str(config.STORAGE_DIR)), name="storage")

app.include_router(dashboard.router, prefix="/api")
app.include_router(documents.router, prefix="/api")
app.include_router(scan.router, prefix="/api")
app.include_router(folders.router, prefix="/api")
app.include_router(bills.router, prefix="/api")
app.include_router(finance.router, prefix="/api")
app.include_router(inventory.router, prefix="/api")
app.include_router(parties.router, prefix="/api")
app.include_router(tasks.router, prefix="/api")
app.include_router(export.router, prefix="/api")
app.include_router(backup.router, prefix="/api")
app.include_router(backup.sync_router, prefix="/api")
app.include_router(settings.router, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "ok", "app": config.APP_NAME, "tesseract": tesseract_available()}


@app.get("/api/info")
def info():
    return {
        "app": config.APP_NAME,
        "version": config.APP_VERSION,
        "offline": True,
        "ocr": "tesseract" if tesseract_available() else "not installed",
        "data_dir": str(config.DATA_DIR),
        "features": [
            "Dashboard", "Smart Scanner", "Document Management", "Bill Management",
            "Finance", "Inventory", "Suppliers & Customers", "Excel Export",
            "Archive & Version History", "Backup & Import", "Tasks & Reminders",
            "Bulk Operations", "Optional Sync", "Calculators", "PWA",
        ],
    }


# Serve the built frontend (single-page app) when it exists.
DIST = config.FRONTEND_DIST
if (DIST / "index.html").is_file():
    assets = DIST / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("storage/"):
            return FileResponse(DIST / "index.html", status_code=404)
        candidate = (DIST / full_path).resolve()
        try:
            candidate.relative_to(DIST.resolve())
        except ValueError:
            candidate = DIST / "index.html"
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(DIST / "index.html")
else:
    @app.get("/", include_in_schema=False)
    def root():
        return {
            "app": config.APP_NAME,
            "version": config.APP_VERSION,
            "message": "Frontend is not built yet. Run 'npm run dev' in frontend/, or 'npm run build'.",
            "docs": "/docs",
        }
