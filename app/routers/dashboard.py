from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..utils import bill_balance, bill_status, serialize_bill, serialize_product, serialize_task

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _month_key(d: date) -> tuple[int, int]:
    return d.year, d.month


@router.get("")
def get_dashboard(db: Session = Depends(get_db)):
    bills = db.query(models.Bill).all()
    expenses = db.query(models.Expense).all()
    products = db.query(models.Product).all()
    parties = db.query(models.Party).all()

    sales = round(sum(b.total_amount or 0 for b in bills if b.bill_type == "sale"), 2)
    purchases = round(sum(b.total_amount or 0 for b in bills if b.bill_type == "purchase"), 2)
    expense_total = round(sum(e.amount or 0 for e in expenses), 2)
    profit = round(sales - purchases - expense_total, 2)

    receivable = round(sum(bill_balance(b) for b in bills if b.bill_type == "sale"), 2)
    payable = round(sum(bill_balance(b) for b in bills if b.bill_type == "purchase"), 2)
    overdue = round(sum(bill_balance(b) for b in bills if bill_status(b) == "overdue"), 2)

    status_counts = {"paid": 0, "unpaid": 0, "pending": 0, "partial": 0, "overdue": 0}
    type_counts = {"sale": 0, "purchase": 0}
    for b in bills:
        status_counts[bill_status(b)] = status_counts.get(bill_status(b), 0) + 1
        type_counts[b.bill_type] = type_counts.get(b.bill_type, 0) + 1

    # Last 6 months series
    today = date.today()
    months: list[tuple[int, int]] = []
    y, m = today.year, today.month
    for _ in range(6):
        months.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months.reverse()
    series = []
    for (yy, mm) in months:
        m_sales = sum(b.total_amount or 0 for b in bills if b.bill_type == "sale" and b.bill_date and _month_key(b.bill_date) == (yy, mm))
        m_purchases = sum(b.total_amount or 0 for b in bills if b.bill_type == "purchase" and b.bill_date and _month_key(b.bill_date) == (yy, mm))
        m_expenses = sum(e.amount or 0 for e in expenses if e.expense_date and _month_key(e.expense_date) == (yy, mm))
        series.append({
            "label": date(yy, mm, 1).strftime("%b %y"),
            "sales": round(m_sales, 2),
            "purchases": round(m_purchases, 2),
            "expenses": round(m_expenses, 2),
            "profit": round(m_sales - m_purchases - m_expenses, 2),
        })

    # Expense breakdown by category
    by_category: dict[str, float] = {}
    for e in expenses:
        by_category[e.category] = round(by_category.get(e.category, 0.0) + (e.amount or 0.0), 2)
    expense_breakdown = [
        {"name": k, "value": v} for k, v in sorted(by_category.items(), key=lambda kv: kv[1], reverse=True)
    ]

    recent_bills = [
        serialize_bill(b)
        for b in sorted(bills, key=lambda b: (b.created_at or date.min.isoformat()), reverse=True)[:6]
    ]

    low_stock = [
        serialize_product(p) for p in products if (p.stock or 0) <= (p.min_stock or 0) or (p.stock or 0) <= 0
    ][:8]

    tasks = (
        db.query(models.Task)
        .filter(models.Task.status == "pending")
        .order_by(models.Task.due_date.is_(None), models.Task.due_date.asc())
        .limit(6)
        .all()
    )

    doc_total = db.query(models.Document).filter(models.Document.is_archived.is_(False)).count()
    doc_archived = db.query(models.Document).filter(models.Document.is_archived.is_(True)).count()

    return {
        "stats": {
            "sales": sales,
            "purchases": purchases,
            "expenses": expense_total,
            "profit": profit,
            "receivable": receivable,
            "payable": payable,
            "pending_payments": round(receivable + payable, 2),
            "overdue": overdue,
            "documents": doc_total,
            "archived_documents": doc_archived,
            "suppliers": sum(1 for p in parties if p.kind == "supplier"),
            "customers": sum(1 for p in parties if p.kind == "customer"),
            "products": len(products),
            "low_stock_count": len(low_stock),
        },
        "status_counts": status_counts,
        "type_counts": type_counts,
        "monthly": series,
        "expense_breakdown": expense_breakdown,
        "recent_bills": recent_bills,
        "low_stock": low_stock,
        "upcoming_tasks": [serialize_task(t) for t in tasks],
    }
