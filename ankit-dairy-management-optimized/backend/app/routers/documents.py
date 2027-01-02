import json
import shutil
import zipfile
from datetime import date, datetime
from io import BytesIO
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import String, cast, or_
from sqlalchemy.orm import Session, joinedload

from .. import config, models, schemas
from ..database import get_db
from ..services import ocr
from ..services.pdf import images_to_pdf
from ..utils import clean_tags, parse_date, serialize_bill, serialize_document, snapshot_document

router = APIRouter(prefix="/documents", tags=["documents"])

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}
PDF_EXTS = {".pdf"}
ALLOWED_EXTS = IMAGE_EXTS | PDF_EXTS
CATEGORIES = {"bill", "invoice", "receipt", "purchase_bill", "sales_bill", "expense", "contract", "id_proof", "other"}


def _rel(path: Path) -> str:
    return path.resolve().relative_to(config.STORAGE_DIR.resolve()).as_posix()


def _abs(rel: Optional[str]) -> Optional[Path]:
    if not rel:
        return None
    return (config.STORAGE_DIR / rel).resolve()


def _short_status(status: str) -> str:
    if not status:
        return "pending"
    return status if status == "completed" else status.split(":")[0].strip()[:28]


def _next_doc_number(db: Session) -> str:
    year = date.today().year
    prefix = f"DOC-{year}-"
    existing = {
        row[0]
        for row in db.query(models.Document.doc_number).filter(models.Document.doc_number.like(f"{prefix}%")).all()
    }
    n = 1
    while f"{prefix}{n:04d}" in existing:
        n += 1
    return f"{prefix}{n:04d}"


def _ext(filename: Optional[str]) -> str:
    return Path(filename or "").suffix.lower()


def _make_thumbnail(image_path: Path, doc_number: str) -> Optional[str]:
    try:
        from PIL import Image, ImageOps

        with Image.open(image_path) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((520, 520))
            out = config.THUMBNAILS_DIR / f"{doc_number}.jpg"
            im.save(out, "JPEG", quality=82)
            return _rel(out)
    except Exception:
        return None


def _add_version(db: Session, doc: models.Document, changes: str) -> None:
    db.add(
        models.DocumentVersion(
            document_id=doc.id,
            version=doc.version,
            file_path=doc.file_path,
            snapshot=snapshot_document(doc),
            changes=changes,
        )
    )


def _validate_folder(db: Session, folder_id: Optional[int]) -> None:
    if folder_id is not None and not db.get(models.Folder, folder_id):
        raise HTTPException(status_code=404, detail="Folder not found")


@router.get("/meta/tags")
def list_all_tags(db: Session = Depends(get_db)):
    tags: list[str] = []
    for (doc_tags,) in db.query(models.Document.tags).all():
        for t in doc_tags or []:
            if t not in tags:
                tags.append(t)
    return {"tags": sorted(tags, key=str.lower)}


@router.get("")
def list_documents(
    search: Optional[str] = Query(None),
    folder_id: Optional[int] = Query(None),
    category: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    party_id: Optional[int] = Query(None),
    archived: bool = Query(False),
    important: Optional[bool] = Query(None),
    limit: int = Query(200, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    q = db.query(models.Document).options(joinedload(models.Document.folder)).filter(
        models.Document.is_archived.is_(archived)
    )
    if folder_id is not None:
        if folder_id == 0:
            q = q.filter(models.Document.folder_id.is_(None))
        else:
            q = q.filter(models.Document.folder_id == folder_id)
    if category:
        q = q.filter(models.Document.category == category)
    if party_id:
        q = q.filter(models.Document.party_id == party_id)
    if important is not None:
        q = q.filter(models.Document.is_important.is_(important))
    if tag:
        q = q.filter(cast(models.Document.tags, String).like(f'%"{tag}"%'))
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                models.Document.name.ilike(term),
                models.Document.doc_number.ilike(term),
                models.Document.ocr_text.ilike(term),
                cast(models.Document.tags, String).ilike(term),
            )
        )
    total = q.count()
    docs = q.order_by(models.Document.created_at.desc(), models.Document.id.desc()).offset(offset).limit(limit).all()
    return {"items": [serialize_document(d) for d in docs], "total": total}


@router.post("/upload")
async def upload_documents(
    files: list[UploadFile] = File(...),
    folder_id: Optional[int] = Form(None),
    category: str = Form("bill"),
    tags: str = Form(""),
    party_id: Optional[int] = Form(None),
    run_ocr: bool = Form(True),
    db: Session = Depends(get_db),
):
    if not files:
        raise HTTPException(status_code=400, detail="No files were uploaded")
    _validate_folder(db, folder_id)
    category = category if category in CATEGORIES else "other"
    tag_list = clean_tags(tags)
    created = []
    for file in files:
        ext = _ext(file.filename)
        if ext not in ALLOWED_EXTS:
            raise HTTPException(status_code=400, detail=f"File type {ext or 'unknown'} is not supported")
        data = await file.read()
        if not data:
            raise HTTPException(status_code=400, detail=f"{file.filename} is empty")
        doc_number = _next_doc_number(db)
        original = config.ORIGINALS_DIR / f"{doc_number}{ext}"
        processed = config.DOCUMENTS_DIR / f"{doc_number}{ext}"
        original.write_bytes(data)
        shutil.copyfile(original, processed)
        thumb = _make_thumbnail(original, doc_number) if ext in IMAGE_EXTS else None
        text, ocr_status = ("", "pending")
        if run_ocr and ext in IMAGE_EXTS:
            text, ocr_status = ocr.ocr_image_file(str(original))
        elif ext in PDF_EXTS:
            ocr_status = "not_applicable"
        doc = models.Document(
            doc_number=doc_number,
            name=(Path(file.filename or "Document").stem or "Document")[:200],
            category=category,
            folder_id=folder_id,
            party_id=party_id,
            file_path=_rel(processed),
            original_path=_rel(original),
            thumbnail_path=thumb,
            mime=file.content_type or ("application/pdf" if ext in PDF_EXTS else "image/jpeg"),
            size=len(data),
            pages=1,
            ocr_text=text or None,
            ocr_status=_short_status(ocr_status),
            tags=tag_list,
            version=1,
        )
        db.add(doc)
        db.flush()
        _add_version(db, doc, "Initial upload")
        db.commit()
        db.refresh(doc)
        created.append(serialize_document(doc))
    return {"items": created, "total": len(created)}


@router.post("/scan")
async def create_scanned_document(
    pages: list[UploadFile] = File(...),
    name: str = Form(""),
    category: str = Form("bill"),
    folder_id: Optional[int] = Form(None),
    tags: str = Form(""),
    run_ocr: bool = Form(True),
    db: Session = Depends(get_db),
):
    if not pages:
        raise HTTPException(status_code=400, detail="Add at least one scanned page")
    _validate_folder(db, folder_id)
    category = category if category in CATEGORIES else "bill"
    doc_number = _next_doc_number(db)
    saved_pages: list[Path] = []
    for idx, page in enumerate(pages, start=1):
        ext = _ext(page.filename or "page.jpg")
        if ext not in IMAGE_EXTS:
            ext = ".jpg"
        data = await page.read()
        if not data:
            continue
        original = config.ORIGINALS_DIR / f"{doc_number}_p{idx}{ext}"
        original.write_bytes(data)
        saved_pages.append(original)
    if not saved_pages:
        raise HTTPException(status_code=400, detail="The scanned pages are empty")

    pdf_path = config.DOCUMENTS_DIR / f"{doc_number}.pdf"
    images_to_pdf([str(p) for p in saved_pages], str(pdf_path))
    thumb = _make_thumbnail(saved_pages[0], doc_number)

    text_parts: list[str] = []
    status = "pending"
    if run_ocr:
        status = "completed"
        for page_path in saved_pages:
            page_text, page_status = ocr.ocr_image_file(str(page_path))
            if page_status != "completed":
                status = page_status
            if page_text:
                text_parts.append(page_text)
    full_text = "\n\n".join(text_parts)

    doc_name = name.strip() or f"Scan {datetime.now().strftime('%d %b %Y, %H:%M')}"
    doc = models.Document(
        doc_number=doc_number,
        name=doc_name[:200],
        category=category,
        folder_id=folder_id,
        file_path=_rel(pdf_path),
        original_path=_rel(saved_pages[0]),
        thumbnail_path=thumb,
        mime="application/pdf",
        size=pdf_path.stat().st_size,
        pages=len(saved_pages),
        ocr_text=full_text or None,
        ocr_status=_short_status(status),
        tags=clean_tags(tags),
        version=1,
    )
    db.add(doc)
    db.flush()
    _add_version(db, doc, f"Created from {len(saved_pages)} scanned page(s)")
    db.commit()
    db.refresh(doc)
    return {
        "document": serialize_document(doc, include_detail=True),
        "suggestion": ocr.parse_bill(full_text),
        "ocr_message": status if status != "completed" else "",
    }


@router.post("/bulk")
def bulk_action(payload: schemas.BulkAction, db: Session = Depends(get_db)):
    docs = db.query(models.Document).filter(models.Document.id.in_(payload.ids)).all()
    if not docs:
        return {"updated": 0}
    action = payload.action
    if action == "tag":
        new_tags = clean_tags(payload.values or payload.value or "")
        for doc in docs:
            merged = list(doc.tags or [])
            for t in new_tags:
                if t not in merged:
                    merged.append(t)
            doc.tags = merged
    elif action == "untag":
        remove = set(clean_tags(payload.values or payload.value or ""))
        for doc in docs:
            doc.tags = [t for t in (doc.tags or []) if t not in remove]
    elif action == "move":
        _validate_folder(db, payload.folder_id)
        for doc in docs:
            doc.folder_id = payload.folder_id
    elif action == "archive":
        for doc in docs:
            doc.is_archived = True
    elif action == "restore":
        for doc in docs:
            doc.is_archived = False
    elif action == "category":
        if payload.value in CATEGORIES:
            for doc in docs:
                doc.category = payload.value
    else:
        raise HTTPException(status_code=400, detail="Unknown bulk action")
    db.commit()
    return {"updated": len(docs)}


@router.post("/bulk/export")
def bulk_export(payload: schemas.BulkIds, db: Session = Depends(get_db)):
    docs = db.query(models.Document).filter(models.Document.id.in_(payload.ids)).all()
    if not docs:
        raise HTTPException(status_code=404, detail="No documents selected")
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        rows = ["Document ID,Name,Category,Tags,File"]
        for doc in docs:
            path = _abs(doc.file_path)
            if path and path.exists():
                zf.write(path, f"{doc.doc_number}{path.suffix}")
            rows.append(
                ",".join(
                    '"' + str(v).replace('"', '""') + '"'
                    for v in (doc.doc_number, doc.name, doc.category, "; ".join(doc.tags or []), Path(doc.file_path).name)
                )
            )
        zf.writestr("index.csv", "\n".join(rows))
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="ledgerly-documents.zip"'},
    )


def _get_doc(db: Session, doc_id: int) -> models.Document:
    doc = db.get(models.Document, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@router.get("/{doc_id}")
def get_document(doc_id: int, db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    data = serialize_document(doc, include_detail=True)
    bill = db.query(models.Bill).filter(models.Bill.document_id == doc_id).first()
    data["bill"] = serialize_bill(bill, include_items=True) if bill else None
    data["bill_id"] = bill.id if bill else None
    return data


@router.patch("/{doc_id}")
def update_document(doc_id: int, payload: schemas.DocumentUpdate, db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    data = payload.model_dump(exclude_unset=True)
    if "folder_id" in data:
        _validate_folder(db, data["folder_id"])
    if "category" in data and data["category"] not in CATEGORIES:
        raise HTTPException(status_code=400, detail="Invalid category")
    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Document name is required")
        data["name"] = name[:200]
    if "tags" in data:
        data["tags"] = clean_tags(data["tags"])
    changes = []
    for key, value in data.items():
        old = getattr(doc, key)
        if old != value:
            changes.append(key)
            setattr(doc, key, value)
    if changes:
        doc.version = (doc.version or 1) + 1
        doc.updated_at = datetime.now()
        db.flush()
        _add_version(db, doc, "Updated " + ", ".join(changes))
    db.commit()
    db.refresh(doc)
    return serialize_document(doc, include_detail=True)


@router.delete("/{doc_id}")
def delete_document(doc_id: int, permanent: bool = Query(False), db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    if not permanent:
        doc.is_archived = True
        db.commit()
        return {"archived": True}
    db.query(models.Bill).filter(models.Bill.document_id == doc_id).update({"document_id": None})
    for rel in (doc.file_path, doc.original_path, doc.thumbnail_path):
        path = _abs(rel)
        if path and path.exists():
            try:
                path.unlink()
            except OSError:
                pass
    db.delete(doc)
    db.commit()
    return {"deleted": True}


@router.post("/{doc_id}/restore")
def restore_document(doc_id: int, db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    doc.is_archived = False
    db.commit()
    return serialize_document(doc)


@router.get("/{doc_id}/versions")
def document_versions(doc_id: int, db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    return {
        "items": [
            {
                "id": v.id,
                "version": v.version,
                "changes": v.changes,
                "created_at": v.created_at.isoformat() if v.created_at else None,
                "is_current": v.version == doc.version,
            }
            for v in doc.versions
        ]
    }


@router.post("/{doc_id}/versions/{version_id}/restore")
def restore_version(doc_id: int, version_id: int, db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    version = next((v for v in doc.versions if v.id == version_id), None)
    if not version or not version.snapshot:
        raise HTTPException(status_code=404, detail="Version not found")
    snap = json.loads(version.snapshot)
    for key in ("name", "category", "folder_id", "party_id", "tags", "is_important", "ocr_text", "ocr_status"):
        if key in snap:
            setattr(doc, key, snap[key])
    doc.version = (doc.version or 1) + 1
    doc.updated_at = datetime.now()
    db.flush()
    _add_version(db, doc, f"Restored from version {version.version}")
    db.commit()
    db.refresh(doc)
    return serialize_document(doc, include_detail=True)


@router.post("/{doc_id}/ocr")
def run_ocr(doc_id: int, db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    source = _abs(doc.original_path) if doc.original_path else _abs(doc.file_path)
    if not source or not source.exists():
        raise HTTPException(status_code=404, detail="Stored file not found")
    if source.suffix.lower() == ".pdf":
        raise HTTPException(status_code=400, detail="OCR runs on scanned images. Open a scanned document to re-run OCR.")
    text, status = ocr.ocr_image_file(str(source))
    doc.ocr_text = text or None
    doc.ocr_status = _short_status(status)
    doc.updated_at = datetime.now()
    db.commit()
    return {
        "document": serialize_document(doc, include_detail=True),
        "suggestion": ocr.parse_bill(text),
        "message": "" if status == "completed" else "OCR engine (Tesseract) is not installed on this computer.",
    }


@router.post("/{doc_id}/convert-to-bill")
def convert_to_bill(doc_id: int, bill_type: str = Query("purchase"), db: Session = Depends(get_db)):
    if bill_type not in ("purchase", "sale"):
        raise HTTPException(status_code=400, detail="Bill type must be purchase or sale")
    doc = _get_doc(db, doc_id)
    existing = db.query(models.Bill).filter(models.Bill.document_id == doc_id).first()
    if existing:
        return {"bill": serialize_bill(existing, include_items=True), "created": False}
    text = doc.ocr_text or ""
    if not text:
        source = _abs(doc.original_path)
        if source and source.exists() and source.suffix.lower() != ".pdf":
            text, status = ocr.ocr_image_file(str(source))
            doc.ocr_text = text or None
            doc.ocr_status = _short_status(status)
    suggestion = ocr.parse_bill(text)
    from .bills import next_bill_number

    total = suggestion.get("total_amount") or 0.0
    bill_date = parse_date(suggestion.get("bill_date")) or date.today()
    bill = models.Bill(
        bill_number=next_bill_number(db, bill_type),
        bill_type=bill_type,
        bill_date=bill_date,
        total_amount=total,
        subtotal=total,
        notes=f"Created from document {doc.doc_number}"
        + (f" (OCR bill no: {suggestion['bill_number']})" if suggestion.get("bill_number") else ""),
        document_id=doc.id,
    )
    if total > 0:
        bill.items.append(
            models.BillItem(description=f"As per bill {suggestion.get('bill_number') or doc.doc_number}", quantity=1, unit="pcs", unit_price=total, amount=total)
        )
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return {"bill": serialize_bill(bill, include_items=True), "created": True}


@router.get("/{doc_id}/download")
def download_document(doc_id: int, db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id)
    path = _abs(doc.file_path)
    if not path or not path.exists():
        raise HTTPException(status_code=404, detail="Stored file not found")
    ext = path.suffix.lower()
    media = "application/pdf" if ext == ".pdf" else f"image/{'jpeg' if ext in ('.jpg', '.jpeg') else ext[1:]}"
    return FileResponse(path, media_type=media, filename=f"{doc.doc_number}{ext}")
