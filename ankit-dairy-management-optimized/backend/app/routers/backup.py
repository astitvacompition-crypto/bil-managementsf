import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..services import backup as backup_service

router = APIRouter(prefix="/backup", tags=["backup"])


@router.post("/create")
def create_backup():
    try:
        return backup_service.create_backup()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Backup failed: {exc}")


@router.get("/list")
def list_backups():
    return {"items": backup_service.list_backups()}


@router.post("/import")
async def import_backup(file: UploadFile = File(...), restore: bool = Form(False)):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Backup file is empty")
    suffix = Path(file.filename or "backup.zip").suffix or ".zip"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(data)
        tmp_path = Path(tmp.name)
    try:
        info = backup_service.import_backup(tmp_path, file.filename or "backup.zip")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        try:
            tmp_path.unlink()
        except OSError:
            pass
    restored = False
    if restore:
        try:
            backup_service.restore_backup(info["filename"])
            restored = True
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Backup imported, but restore failed: {exc}")
    return {"backup": info, "restored": restored}


@router.get("/{name}/download")
def download_backup(name: str):
    path = backup_service.backup_path(name)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Backup not found")
    return FileResponse(path, media_type="application/zip", filename=path.name)


@router.post("/{name}/restore")
def restore_backup(name: str):
    try:
        return backup_service.restore_backup(name)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Backup not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Restore failed: {exc}")


@router.delete("/{name}")
def delete_backup(name: str):
    try:
        ok = backup_service.delete_backup(name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not ok:
        raise HTTPException(status_code=404, detail="Backup not found")
    return {"deleted": True}


@router.get("/{name}/info")
def backup_info(name: str):
    try:
        path = backup_service.backup_path(name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not path.exists():
        raise HTTPException(status_code=404, detail="Backup not found")
    return backup_service.info_for(path)


# Optional future device sync: a plain JSON snapshot of all business data.
sync_router = APIRouter(prefix="/sync", tags=["sync"])


@sync_router.get("/snapshot")
def sync_snapshot(db: Session = Depends(get_db)):
    from ..utils import bill_balance, bill_status

    bills = db.query(models.Bill).all()
    return {
        "version": 1,
        "sync_mode": (db.get(models.Setting, "sync_mode").value if db.get(models.Setting, "sync_mode") else "off"),
        "data": {
            "parties": [
                {c.name: getattr(p, c.name) for c in models.Party.__table__.columns if c.name not in ("created_at", "updated_at")}
                for p in db.query(models.Party).all()
            ],
            "bills": [
                {
                    "id": b.id, "bill_number": b.bill_number, "bill_type": b.bill_type, "party_id": b.party_id,
                    "bill_date": b.bill_date.isoformat() if b.bill_date else None,
                    "due_date": b.due_date.isoformat() if b.due_date else None,
                    "total_amount": b.total_amount, "paid_amount": b.paid_amount, "balance": bill_balance(b),
                    "status": bill_status(b),
                }
                for b in bills
            ],
            "expenses": [
                {"id": e.id, "category": e.category, "amount": e.amount, "expense_date": e.expense_date.isoformat() if e.expense_date else None, "description": e.description}
                for e in db.query(models.Expense).all()
            ],
            "products": [
                {"id": p.id, "name": p.name, "sku": p.sku, "stock": p.stock, "unit": p.unit, "purchase_price": p.purchase_price, "sale_price": p.sale_price}
                for p in db.query(models.Product).all()
            ],
            "tasks": [
                {"id": t.id, "title": t.title, "due_date": t.due_date.isoformat() if t.due_date else None, "status": t.status, "priority": t.priority}
                for t in db.query(models.Task).all()
            ],
        },
    }
