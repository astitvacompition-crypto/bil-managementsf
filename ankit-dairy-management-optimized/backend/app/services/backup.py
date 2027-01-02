"""Backup and restore: zip the SQLite database and stored files."""
import json
import shutil
import sqlite3
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

from .. import config


def _safe_name(name: str) -> str:
    base = Path(name).name
    if not base:
        raise ValueError("Invalid backup name")
    return base


def backup_path(name: str) -> Path:
    return config.BACKUPS_DIR / _safe_name(name)


def _write_db_snapshot(dest: Path) -> None:
    src = sqlite3.connect(str(config.DB_PATH))
    dst = sqlite3.connect(str(dest))
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()


def create_backup() -> dict:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    name = f"ledgerly-backup-{stamp}.zip"
    counter = 1
    while (config.BACKUPS_DIR / name).exists():
        name = f"ledgerly-backup-{stamp}-{counter}.zip"
        counter += 1
    dest = config.BACKUPS_DIR / name
    manifest = {
        "app": config.APP_NAME,
        "version": config.APP_VERSION,
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "includes_files": True,
    }
    with tempfile.TemporaryDirectory() as tmp:
        db_copy = Path(tmp) / "ledgerly.db"
        _write_db_snapshot(db_copy)
        with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.write(db_copy, "ledgerly.db")
            zf.writestr("manifest.json", json.dumps(manifest, indent=2))
            for folder in (config.DOCUMENTS_DIR, config.ORIGINALS_DIR, config.THUMBNAILS_DIR):
                if not folder.exists():
                    continue
                for file in folder.rglob("*"):
                    if file.is_file():
                        rel = file.relative_to(config.STORAGE_DIR)
                        zf.write(file, f"storage/{rel.as_posix()}")
    return info_for(dest)


def info_for(path: Path) -> dict:
    manifest = {}
    try:
        with zipfile.ZipFile(path, "r") as zf:
            if "manifest.json" in zf.namelist():
                manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
    except Exception:
        pass
    return {
        "filename": path.name,
        "size": path.stat().st_size,
        "created_at": datetime.fromtimestamp(path.stat().st_mtime).isoformat(timespec="seconds"),
        "manifest": manifest,
    }


def list_backups() -> list[dict]:
    files = sorted(config.BACKUPS_DIR.glob("*.zip"), key=lambda p: p.stat().st_mtime, reverse=True)
    return [info_for(p) for p in files]


def delete_backup(name: str) -> bool:
    path = backup_path(name)
    if not path.exists():
        return False
    path.unlink()
    return True


def _validate_zip(path: Path) -> None:
    if not zipfile.is_zipfile(path):
        raise ValueError("This file is not a valid backup archive")
    with zipfile.ZipFile(path, "r") as zf:
        if "ledgerly.db" not in zf.namelist():
            raise ValueError("This backup does not contain a Ledgerly Pro database")


def import_backup(upload_path: Path, original_name: str) -> dict:
    """Copy an uploaded zip into the backup folder after validation."""
    _validate_zip(upload_path)
    safe = _safe_name(original_name)
    if not safe.lower().endswith(".zip"):
        safe += ".zip"
    dest = config.BACKUPS_DIR / safe
    counter = 1
    while dest.exists():
        dest = config.BACKUPS_DIR / f"{Path(safe).stem}-{counter}.zip"
        counter += 1
    shutil.copy2(upload_path, dest)
    return info_for(dest)


def restore_backup(name: str) -> dict:
    path = backup_path(name)
    if not path.exists():
        raise FileNotFoundError("Backup not found")
    _validate_zip(path)

    from ..database import engine, init_db

    engine.dispose()
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        with zipfile.ZipFile(path, "r") as zf:
            zf.extract("ledgerly.db", tmp_path)
            # Restore stored files only; code and other files are skipped.
            for member in zf.namelist():
                if not member.startswith("storage/"):
                    continue
                rel = Path(member).relative_to("storage")
                if rel.is_absolute() or ".." in rel.parts:
                    continue
                target = config.STORAGE_DIR / rel
                if member.endswith("/"):
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(member) as src, open(target, "wb") as dst:
                    shutil.copyfileobj(src, dst)

        # Replace the database with the backup copy.
        for suffix in ("-wal", "-shm"):
            side = Path(str(config.DB_PATH) + suffix)
            if side.exists():
                side.unlink()
        shutil.copy2(tmp_path / "ledgerly.db", config.DB_PATH)

    engine.dispose()
    init_db()
    return {"restored": True, "backup": path.name}
