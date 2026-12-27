from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas
from ..database import get_db
from ..services.pdf import bill_to_pdf
from ..utils import recompute_bill, serialize_bill, serialize_payment, to_float

router = APIRouter(prefix="/bills", tags=["bills"])


def get_settings_dict(db: Session) -> dict:
    return {s.key: s.value for s in db.query(models.Setting).all()}


def next_bill_number(db: Session, bill_type: str) -> str:
    prefix = "SAL" if bill_type == "sale" else "PUR"
    year = date.today().year
    base = f"{prefix}-{year}-"
    existing = {
        b.bill_number
        for b in db.query(models.Bill.bill_number).filter(models.Bill.bill_number.like(f"{base}%")).all()
    }
    n = 1
    while f"{base}{n:04d}" in existing:
        n += 1
    return f"{base}{n:04d}"


def _apply_items(bill: models.Bill, items: list[schemas.BillItemIn], discount: float, tax: float) -> None:
    bill.items.clear()
    subtotal = 0.0
    for raw in items:
        desc = (raw.description or "").strip() or "Item"
        qty = round(to_float(raw.quantity), 3)
        price = round(to_float(raw.unit_price), 2)
        amount = round(qty * price, 2)
        bill.items.append(
            models.BillItem(
                description=desc, quantity=qty, unit=raw.unit or "pcs", unit_price=price, amount=amount
            )
        )
        subtotal += amount
    bill.subtotal = round(subtotal, 2)
    bill.discount = round(to_float(discount), 2)
    bill.tax_amount = round(to_float(tax), 2)
    bill.total_amount = round(max(bill.subtotal - bill.discount + bill.tax_amount, 0.0), 2)


@router.get("/meta/next-number")
def preview_next_number(bill_type: str = Query("purchase"), db: Session = Depends(get_db)):
    return {"bill_number": next_bill_number(db, bill_type)}


@router.get("")
def list_bills(
    status: Optional[str] = Query(None),
    bill_type: Optional[str] = Query(None),
    party_id: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(models.Bill).options(joinedload(models.Bill.party))
    if bill_type:
        q = q.filter(models.Bill.bill_type == bill_type)
    if party_id:
        q = q.filter(models.Bill.party_id == party_id)
    if date_from:
        q = q.filter(models.Bill.bill_date >= date_from)
    if date_to:
        q = q.filter(models.Bill.bill_date <= date_to)
    if search:
        term = f"%{search.strip()}%"
        q = q.outerjoin(models.Party).filter(
            or_(
                models.Bill.bill_number.ilike(term),
                models.Bill.notes.ilike(term),
                models.Party.name.ilike(term),
            )
        )
    bills = q.order_by(models.Bill.bill_date.desc(), models.Bill.id.desc()).all()
    items = [serialize_bill(b) for b in bills]
    if status:
        if status == "open":
            items = [b for b in items if b["status"] != "paid"]
        elif status == "partial":
            items = [b for b in items if b["status"] == "partial"]
        else:
            items = [b for b in items if b["status"] == status]
    return {"items": items, "total": len(items)}


@router.post("")
def create_bill(payload: schemas.BillIn, db: Session = Depends(get_db)):
    bill_type = payload.bill_type if payload.bill_type in ("purchase", "sale") else "purchase"
    bill = models.Bill(
        bill_number=(payload.bill_number or "").strip() or next_bill_number(db, bill_type),
        bill_type=bill_type,
        party_id=payload.party_id,
        bill_date=payload.bill_date or date.today(),
        due_date=payload.due_date,
        notes=payload.notes,
        document_id=payload.document_id,
    )
    if payload.party_id and not db.get(models.Party, payload.party_id):
        raise HTTPException(status_code=404, detail="Party not found")
    _apply_items(bill, payload.items, payload.discount, payload.tax_amount)
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return serialize_bill(bill, include_items=True)


@router.get("/{bill_id}")
def get_bill(bill_id: int, db: Session = Depends(get_db)):
    bill = db.get(models.Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    data = serialize_bill(bill, include_items=True)
    data["payments"] = [serialize_payment(p) for p in bill.payments]
    data["party"] = None
    if bill.party:
        data["party"] = {
            "id": bill.party.id,
            "name": bill.party.name,
            "kind": bill.party.kind,
            "phone": bill.party.phone,
            "gstin": bill.party.gstin,
        }
    data["document"] = None
    if bill.document_id:
        doc = db.get(models.Document, bill.document_id)
        if doc:
            data["document"] = {"id": doc.id, "doc_number": doc.doc_number, "name": doc.name, "file_url": f"/storage/{doc.file_path}"}
    return data


@router.put("/{bill_id}")
def update_bill(bill_id: int, payload: schemas.BillUpdate, db: Session = Depends(get_db)):
    bill = db.get(models.Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    data = payload.model_dump(exclude_unset=True)
    items = data.pop("items", None)
    if "party_id" in data and data["party_id"] is not None and not db.get(models.Party, data["party_id"]):
        raise HTTPException(status_code=404, detail="Party not found")
    if "bill_type" in data and data["bill_type"] not in ("purchase", "sale"):
        raise HTTPException(status_code=400, detail="Bill type must be purchase or sale")
    for key, value in data.items():
        setattr(bill, key, value)
    if items is not None:
        _apply_items(bill, [schemas.BillItemIn(**i) for i in items], bill.discount, bill.tax_amount)
    else:
        bill.subtotal = round(sum(i.amount for i in bill.items), 2)
        bill.total_amount = round(max(bill.subtotal - (bill.discount or 0) + (bill.tax_amount or 0), 0.0), 2)
    db.flush()
    recompute_bill(db, bill)
    db.commit()
    db.refresh(bill)
    return serialize_bill(bill, include_items=True)


@router.delete("/{bill_id}")
def delete_bill(bill_id: int, db: Session = Depends(get_db)):
    bill = db.get(models.Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    for payment in list(bill.payments):
        db.delete(payment)
    db.flush()
    db.delete(bill)
    db.commit()
    return {"deleted": True}


@router.get("/{bill_id}/pdf")
def download_bill_pdf(bill_id: int, db: Session = Depends(get_db)):
    bill = db.get(models.Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    data = serialize_bill(bill, include_items=True)
    pdf = bill_to_pdf(data, data["items"], get_settings_dict(db))
    filename = f"{bill.bill_number.replace('/', '-')}.pdf"
    return StreamingResponse(
        pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
