from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas
from ..database import get_db
from ..utils import (
    bill_balance,
    bill_status,
    recompute_bill,
    serialize_expense,
    serialize_payment,
    to_float,
)

router = APIRouter(tags=["finance"])

EXPENSE_CATEGORIES = [
    "Maintenance", "Rent", "Electricity", "Salary", "Transport", "Purchase",
    "Office", "Marketing", "Repair", "Other",
]


# ---------------- Payments ----------------

@router.get("/payments")
def list_payments(
    bill_id: Optional[int] = Query(None),
    party_id: Optional[int] = Query(None),
    direction: Optional[str] = Query(None),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(models.Payment).options(
        joinedload(models.Payment.party), joinedload(models.Payment.bill).joinedload(models.Bill.party)
    )
    if bill_id:
        q = q.filter(models.Payment.bill_id == bill_id)
    if party_id:
        q = q.filter(models.Payment.party_id == party_id)
    if direction in ("in", "out"):
        q = q.filter(models.Payment.direction == direction)
    if date_from:
        q = q.filter(models.Payment.pay_date >= date_from)
    if date_to:
        q = q.filter(models.Payment.pay_date <= date_to)
    payments = q.order_by(models.Payment.pay_date.desc(), models.Payment.id.desc()).all()
    return {"items": [serialize_payment(p) for p in payments], "total": len(payments)}


@router.post("/payments")
def create_payment(payload: schemas.PaymentIn, db: Session = Depends(get_db)):
    amount = to_float(payload.amount)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero")
    bill = db.get(models.Bill, payload.bill_id) if payload.bill_id else None
    if payload.bill_id and not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    party_id = payload.party_id or (bill.party_id if bill else None)
    party = db.get(models.Party, party_id) if party_id else None
    if party_id and not party:
        raise HTTPException(status_code=404, detail="Contact not found")
    direction = payload.direction
    if direction not in ("in", "out"):
        if bill:
            direction = "in" if bill.bill_type == "sale" else "out"
        elif party:
            direction = "in" if party.kind == "customer" else "out"
        else:
            direction = "in"
    payment = models.Payment(
        bill_id=bill.id if bill else None,
        party_id=party_id,
        direction=direction,
        amount=round(amount, 2),
        pay_date=payload.pay_date or date.today(),
        method=payload.method or "cash",
        reference=payload.reference,
        notes=payload.notes,
    )
    db.add(payment)
    db.flush()
    if bill:
        recompute_bill(db, bill)
    db.commit()
    db.refresh(payment)
    return serialize_payment(payment)


@router.put("/payments/{payment_id}")
def update_payment(payment_id: int, payload: schemas.PaymentUpdate, db: Session = Depends(get_db)):
    payment = db.get(models.Payment, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    data = payload.model_dump(exclude_unset=True)
    if "amount" in data:
        amount = to_float(data["amount"])
        if amount <= 0:
            raise HTTPException(status_code=400, detail="Amount must be greater than zero")
        data["amount"] = round(amount, 2)
    for key, value in data.items():
        setattr(payment, key, value)
    db.flush()
    if payment.bill_id:
        bill = db.get(models.Bill, payment.bill_id)
        if bill:
            recompute_bill(db, bill)
    db.commit()
    db.refresh(payment)
    return serialize_payment(payment)


@router.delete("/payments/{payment_id}")
def delete_payment(payment_id: int, db: Session = Depends(get_db)):
    payment = db.get(models.Payment, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    bill_id = payment.bill_id
    db.delete(payment)
    db.flush()
    if bill_id:
        bill = db.get(models.Bill, bill_id)
        if bill:
            recompute_bill(db, bill)
    db.commit()
    return {"deleted": True}


# ---------------- Expenses ----------------

@router.get("/expenses")
def list_expenses(
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(models.Expense)
    if category:
        q = q.filter(models.Expense.category == category)
    if date_from:
        q = q.filter(models.Expense.expense_date >= date_from)
    if date_to:
        q = q.filter(models.Expense.expense_date <= date_to)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                models.Expense.description.ilike(term),
                models.Expense.vendor.ilike(term),
                models.Expense.category.ilike(term),
                models.Expense.reference.ilike(term),
            )
        )
    expenses = q.order_by(models.Expense.expense_date.desc(), models.Expense.id.desc()).all()
    return {"items": [serialize_expense(e) for e in expenses], "total": len(expenses)}


@router.post("/expenses")
def create_expense(payload: schemas.ExpenseIn, db: Session = Depends(get_db)):
    amount = to_float(payload.amount)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero")
    expense = models.Expense(
        category=(payload.category or "Other").strip() or "Other",
        amount=round(amount, 2),
        expense_date=payload.expense_date or date.today(),
        description=payload.description,
        vendor=payload.vendor,
        payment_method=payload.payment_method or "cash",
        reference=payload.reference,
    )
    db.add(expense)
    db.commit()
    db.refresh(expense)
    return serialize_expense(expense)


@router.put("/expenses/{expense_id}")
def update_expense(expense_id: int, payload: schemas.ExpenseUpdate, db: Session = Depends(get_db)):
    expense = db.get(models.Expense, expense_id)
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    data = payload.model_dump(exclude_unset=True)
    if "amount" in data:
        amount = to_float(data["amount"])
        if amount <= 0:
            raise HTTPException(status_code=400, detail="Amount must be greater than zero")
        data["amount"] = round(amount, 2)
    for key, value in data.items():
        setattr(expense, key, value)
    db.commit()
    db.refresh(expense)
    return serialize_expense(expense)


@router.delete("/expenses/{expense_id}")
def delete_expense(expense_id: int, db: Session = Depends(get_db)):
    expense = db.get(models.Expense, expense_id)
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    db.delete(expense)
    db.commit()
    return {"deleted": True}


@router.get("/expenses/meta/categories")
def expense_categories():
    return {"categories": EXPENSE_CATEGORIES}


# ---------------- Finance summary ----------------

@router.get("/finance/summary")
def finance_summary(db: Session = Depends(get_db)):
    bills = db.query(models.Bill).all()
    payments = db.query(models.Payment).all()
    expenses = db.query(models.Expense).all()
    received = round(sum(p.amount or 0 for p in payments if p.direction == "in"), 2)
    paid_out = round(sum(p.amount or 0 for p in payments if p.direction == "out"), 2)
    expense_total = round(sum(e.amount or 0 for e in expenses), 2)
    receivable = round(sum(bill_balance(b) for b in bills if b.bill_type == "sale"), 2)
    payable = round(sum(bill_balance(b) for b in bills if b.bill_type == "purchase"), 2)
    overdue = round(sum(bill_balance(b) for b in bills if bill_status(b) == "overdue"), 2)
    counts = {"paid": 0, "unpaid": 0, "pending": 0, "partial": 0, "overdue": 0}
    for b in bills:
        counts[bill_status(b)] = counts.get(bill_status(b), 0) + 1
    return {
        "received": received,
        "paid_out": paid_out,
        "net_cash": round(received - paid_out, 2),
        "expenses": expense_total,
        "receivable": receivable,
        "payable": payable,
        "overdue": overdue,
        "status_counts": counts,
    }
