from datetime import date, datetime
from typing import Any, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from . import models


def to_float(value: Any, default: float = 0.0) -> float:
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def parse_date(value: Any) -> Optional[date]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()[:10]
    try:
        return datetime.strptime(text, "%Y-%m-%d").date()
    except ValueError:
        return None


def clean_tags(tags: Any) -> list[str]:
    if tags is None:
        return []
    if isinstance(tags, str):
        parts = tags.replace(";", ",").split(",")
    elif isinstance(tags, (list, tuple, set)):
        parts = list(tags)
    else:
        return []
    out: list[str] = []
    for item in parts:
        t = str(item).strip()
        if t and t not in out:
            out.append(t)
    return out


# ---------- Bills ----------

def bill_balance(bill: models.Bill) -> float:
    return round(max((bill.total_amount or 0.0) - (bill.paid_amount or 0.0), 0.0), 2)


def bill_status(bill: models.Bill) -> str:
    balance = bill_balance(bill)
    if balance <= 0.005:
        return "paid"
    if bill.due_date and bill.due_date < date.today():
        return "overdue"
    if (bill.paid_amount or 0.0) > 0.005:
        return "partial"
    if bill.due_date:
        return "pending"
    return "unpaid"


def recompute_bill(db: Session, bill: models.Bill) -> None:
    paid = db.query(func.coalesce(func.sum(models.Payment.amount), 0.0)).filter(
        models.Payment.bill_id == bill.id
    ).scalar()
    bill.paid_amount = round(float(paid or 0.0), 2)


def serialize_bill(bill: models.Bill, include_items: bool = False) -> dict:
    data = {
        "id": bill.id,
        "bill_number": bill.bill_number,
        "bill_type": bill.bill_type,
        "party_id": bill.party_id,
        "party_name": bill.party.name if bill.party else None,
        "bill_date": bill.bill_date.isoformat() if bill.bill_date else None,
        "due_date": bill.due_date.isoformat() if bill.due_date else None,
        "subtotal": round(bill.subtotal or 0.0, 2),
        "discount": round(bill.discount or 0.0, 2),
        "tax_amount": round(bill.tax_amount or 0.0, 2),
        "total_amount": round(bill.total_amount or 0.0, 2),
        "paid_amount": round(bill.paid_amount or 0.0, 2),
        "balance": bill_balance(bill),
        "status": bill_status(bill),
        "notes": bill.notes,
        "document_id": bill.document_id,
        "created_at": bill.created_at.isoformat() if bill.created_at else None,
    }
    if include_items:
        data["items"] = [
            {
                "id": i.id,
                "description": i.description,
                "quantity": i.quantity,
                "unit": i.unit,
                "unit_price": i.unit_price,
                "amount": i.amount,
            }
            for i in bill.items
        ]
    return data


# ---------- Parties ----------

def party_outstanding(db: Session, party: models.Party) -> float:
    bills = db.query(models.Bill).filter(models.Bill.party_id == party.id).all()
    total = (party.opening_balance or 0.0) + sum(bill_balance(b) for b in bills)
    return round(total, 2)


def serialize_party(db: Session, party: models.Party) -> dict:
    return {
        "id": party.id,
        "kind": party.kind,
        "name": party.name,
        "contact_person": party.contact_person,
        "phone": party.phone,
        "email": party.email,
        "address": party.address,
        "gstin": party.gstin,
        "opening_balance": round(party.opening_balance or 0.0, 2),
        "credit_limit": round(party.credit_limit or 0.0, 2),
        "notes": party.notes,
        "outstanding": party_outstanding(db, party),
        "bill_count": len(party.bills),
        "created_at": party.created_at.isoformat() if party.created_at else None,
    }


# ---------- Payments ----------

def serialize_payment(payment: models.Payment) -> dict:
    return {
        "id": payment.id,
        "bill_id": payment.bill_id,
        "bill_number": payment.bill.bill_number if payment.bill else None,
        "bill_type": payment.bill.bill_type if payment.bill else None,
        "party_id": payment.party_id,
        "party_name": payment.party.name if payment.party else (payment.bill.party.name if payment.bill and payment.bill.party else None),
        "direction": payment.direction,
        "amount": round(payment.amount or 0.0, 2),
        "pay_date": payment.pay_date.isoformat() if payment.pay_date else None,
        "method": payment.method,
        "reference": payment.reference,
        "notes": payment.notes,
        "created_at": payment.created_at.isoformat() if payment.created_at else None,
    }


# ---------- Documents ----------

def serialize_document(doc: models.Document, include_detail: bool = False) -> dict:
    data = {
        "id": doc.id,
        "doc_number": doc.doc_number,
        "name": doc.name,
        "category": doc.category,
        "folder_id": doc.folder_id,
        "folder_name": doc.folder.name if doc.folder else None,
        "party_id": doc.party_id,
        "mime": doc.mime,
        "size": doc.size,
        "pages": doc.pages,
        "tags": doc.tags or [],
        "is_important": doc.is_important,
        "is_archived": doc.is_archived,
        "version": doc.version,
        "ocr_status": doc.ocr_status,
        "thumbnail_url": f"/storage/{doc.thumbnail_path}" if doc.thumbnail_path else None,
        "file_url": f"/storage/{doc.file_path}",
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
        "updated_at": doc.updated_at.isoformat() if doc.updated_at else None,
    }
    if include_detail:
        data["ocr_text"] = doc.ocr_text
        data["original_url"] = f"/storage/{doc.original_path}" if doc.original_path else None
        data["versions"] = [
            {
                "id": v.id,
                "version": v.version,
                "changes": v.changes,
                "created_at": v.created_at.isoformat() if v.created_at else None,
            }
            for v in doc.versions
        ]
    return data


def snapshot_document(doc: models.Document) -> str:
    import json
    return json.dumps({
        "name": doc.name,
        "category": doc.category,
        "folder_id": doc.folder_id,
        "party_id": doc.party_id,
        "tags": doc.tags or [],
        "is_important": doc.is_important,
        "ocr_text": doc.ocr_text,
        "ocr_status": doc.ocr_status,
    })


# ---------- Inventory ----------

def serialize_product(p: models.Product) -> dict:
    stock = round(p.stock or 0.0, 3)
    if stock <= 0:
        stock_status = "out"
    elif (p.min_stock or 0.0) > 0 and stock <= p.min_stock:
        stock_status = "low"
    else:
        stock_status = "ok"
    return {
        "id": p.id,
        "name": p.name,
        "sku": p.sku,
        "category": p.category,
        "unit": p.unit,
        "purchase_price": round(p.purchase_price or 0.0, 2),
        "sale_price": round(p.sale_price or 0.0, 2),
        "stock": stock,
        "min_stock": round(p.min_stock or 0.0, 3),
        "stock_value": round(stock * (p.purchase_price or 0.0), 2),
        "stock_status": stock_status,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


def serialize_movement(m: models.StockMovement) -> dict:
    return {
        "id": m.id,
        "product_id": m.product_id,
        "product_name": m.product.name if m.product else None,
        "kind": m.kind,
        "quantity": m.quantity,
        "unit_price": round(m.unit_price or 0.0, 2),
        "note": m.note,
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }


def serialize_expense(e: models.Expense) -> dict:
    return {
        "id": e.id,
        "category": e.category,
        "amount": round(e.amount or 0.0, 2),
        "expense_date": e.expense_date.isoformat() if e.expense_date else None,
        "description": e.description,
        "vendor": e.vendor,
        "payment_method": e.payment_method,
        "reference": e.reference,
        "created_at": e.created_at.isoformat() if e.created_at else None,
    }


def serialize_task(t: models.Task) -> dict:
    today = date.today()
    overdue = bool(t.status == "pending" and t.due_date and t.due_date < today)
    return {
        "id": t.id,
        "title": t.title,
        "notes": t.notes,
        "due_date": t.due_date.isoformat() if t.due_date else None,
        "due_time": t.due_time,
        "priority": t.priority,
        "status": t.status,
        "kind": t.kind,
        "bill_id": t.bill_id,
        "overdue": overdue,
        "created_at": t.created_at.isoformat() if t.created_at else None,
    }
