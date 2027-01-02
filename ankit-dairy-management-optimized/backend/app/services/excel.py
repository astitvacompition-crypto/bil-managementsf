"""Excel export workbooks built with OpenPyXL."""
from datetime import date, datetime
from io import BytesIO
from typing import Iterable

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy.orm import Session

from .. import models
from ..utils import bill_balance, bill_status, party_outstanding, serialize_bill

NAVY = "101827"
ORANGE = "FF8A32"
LIGHT = "F3F5F9"


def _new_workbook() -> Workbook:
    wb = Workbook()
    wb.remove(wb.active)
    return wb


def _sheet(wb: Workbook, title: str, headers: list[str], rows: Iterable[list]):
    ws = wb.create_sheet(title=title[:31])
    ws.append(headers)
    for row in rows:
        ws.append(list(row))
    header_fill = PatternFill("solid", fgColor=NAVY)
    thin = Side(style="thin", color="D9DEE8")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF", size=11)
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center")
    for row in ws.iter_rows(min_row=1, max_row=ws.max_row, max_col=len(headers)):
        for cell in row:
            cell.border = border
            if cell.row > 1 and cell.row % 2 == 0:
                cell.fill = PatternFill("solid", fgColor=LIGHT)
    for idx, header in enumerate(headers, start=1):
        width = max(len(str(header)) + 4, 12)
        for cell in ws[get_column_letter(idx)][1:]:
            if cell.value is not None:
                width = max(width, min(len(str(cell.value)) + 2, 48))
        ws.column_dimensions[get_column_letter(idx)].width = width
    ws.freeze_panes = "A2"
    return ws


def _date_range(query, column, date_from, date_to):
    if date_from:
        query = query.filter(column >= date_from)
    if date_to:
        query = query.filter(column <= date_to)
    return query


def _finish(wb: Workbook) -> BytesIO:
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _bill_row(b: models.Bill):
    return [
        b.bill_number, "Sale" if b.bill_type == "sale" else "Purchase",
        b.party.name if b.party else "", b.bill_date.isoformat() if b.bill_date else "",
        b.due_date.isoformat() if b.due_date else "", round(b.subtotal or 0, 2),
        round(b.discount or 0, 2), round(b.tax_amount or 0, 2), round(b.total_amount or 0, 2),
        round(b.paid_amount or 0, 2), bill_balance(b), bill_status(b).title(),
    ]


BILL_HEADERS = ["Bill No", "Type", "Party", "Bill Date", "Due Date", "Subtotal", "Discount", "Tax", "Total", "Paid", "Balance", "Status"]


def bills_workbook(db: Session, date_from=None, date_to=None) -> BytesIO:
    wb = _new_workbook()
    q = _date_range(db.query(models.Bill), models.Bill.bill_date, date_from, date_to)
    bills = q.order_by(models.Bill.bill_date.desc()).all()
    _sheet(wb, "Bills", BILL_HEADERS, (_bill_row(b) for b in bills))
    items = []
    for b in bills:
        for i in b.items:
            items.append([b.bill_number, i.description, i.quantity, i.unit, i.unit_price, i.amount])
    _sheet(wb, "Bill Items", ["Bill No", "Description", "Qty", "Unit", "Rate", "Amount"], items)
    return _finish(wb)


def expenses_workbook(db: Session, date_from=None, date_to=None) -> BytesIO:
    wb = _new_workbook()
    q = _date_range(db.query(models.Expense), models.Expense.expense_date, date_from, date_to)
    rows = [
        [e.expense_date.isoformat(), e.category, round(e.amount or 0, 2), e.vendor or "", e.payment_method or "", e.reference or "", e.description or ""]
        for e in q.order_by(models.Expense.expense_date.desc()).all()
    ]
    _sheet(wb, "Expenses", ["Date", "Category", "Amount", "Vendor", "Payment Method", "Reference", "Description"], rows)
    return _finish(wb)


def inventory_workbook(db: Session) -> BytesIO:
    wb = _new_workbook()
    products = db.query(models.Product).order_by(models.Product.name).all()
    _sheet(
        wb, "Products",
        ["Name", "SKU", "Category", "Unit", "Purchase Price", "Sale Price", "Stock", "Min Stock", "Stock Value"],
        ([p.name, p.sku or "", p.category or "", p.unit or "", p.purchase_price, p.sale_price, p.stock, p.min_stock, round((p.stock or 0) * (p.purchase_price or 0), 2)] for p in products),
    )
    movements = db.query(models.StockMovement).order_by(models.StockMovement.created_at.desc()).all()
    _sheet(
        wb, "Stock Movements",
        ["Date", "Product", "Type", "Quantity", "Unit Price", "Note"],
        ([m.created_at.strftime("%Y-%m-%d %H:%M") if m.created_at else "", m.product.name if m.product else "", "Stock In" if m.kind == "in" else "Stock Out", m.quantity, m.unit_price, m.note or ""] for m in movements),
    )
    return _finish(wb)


def payments_workbook(db: Session, date_from=None, date_to=None) -> BytesIO:
    wb = _new_workbook()
    q = _date_range(db.query(models.Payment), models.Payment.pay_date, date_from, date_to)
    payments = q.order_by(models.Payment.pay_date.desc()).all()
    rows = []
    for p in payments:
        party = p.party.name if p.party else (p.bill.party.name if p.bill and p.bill.party else "")
        rows.append([
            p.pay_date.isoformat(), "Received" if p.direction == "in" else "Paid Out", party,
            p.bill.bill_number if p.bill else "", round(p.amount or 0, 2), p.method or "", p.reference or "", p.notes or "",
        ])
    _sheet(wb, "Payments", ["Date", "Direction", "Party", "Bill No", "Amount", "Method", "Reference", "Notes"], rows)
    return _finish(wb)


def contacts_workbook(db: Session) -> BytesIO:
    wb = _new_workbook()
    parties = db.query(models.Party).order_by(models.Party.name).all()
    rows = [
        ["Supplier" if p.kind == "supplier" else "Customer", p.name, p.contact_person or "", p.phone or "", p.email or "", p.gstin or "", party_outstanding(db, p)]
        for p in parties
    ]
    _sheet(wb, "Contacts", ["Type", "Name", "Contact Person", "Phone", "Email", "GSTIN", "Outstanding"], rows)
    return _finish(wb)


def financial_workbook(db: Session, date_from=None, date_to=None) -> BytesIO:
    wb = _new_workbook()
    bills = db.query(models.Bill).all()
    expenses = db.query(models.Expense).all()
    sales = sum(b.total_amount or 0 for b in bills if b.bill_type == "sale")
    purchases = sum(b.total_amount or 0 for b in bills if b.bill_type == "purchase")
    expense_total = sum(e.amount or 0 for e in expenses)
    receivable = sum(bill_balance(b) for b in bills if b.bill_type == "sale")
    payable = sum(bill_balance(b) for b in bills if b.bill_type == "purchase")

    ws = wb.create_sheet("Summary")
    ws.append(["Bills Manage - Financial Summary"])
    ws["A1"].font = Font(bold=True, size=14, color=NAVY)
    ws.append([])
    for label, value in [
        ("Total Sales", sales), ("Total Purchases", purchases), ("Total Expenses", expense_total),
        ("Gross Profit (Sales - Purchases)", sales - purchases),
        ("Net Profit (Sales - Purchases - Expenses)", sales - purchases - expense_total),
        ("Pending Receivables", receivable), ("Pending Payables", payable),
        ("Generated On", datetime.now().strftime("%Y-%m-%d %H:%M")),
    ]:
        ws.append([label, round(value, 2) if isinstance(value, (int, float)) else value])
    ws.column_dimensions["A"].width = 46
    ws.column_dimensions["B"].width = 24

    # Monthly breakdown for the current year
    year = date.today().year
    monthly = []
    for month in range(1, 13):
        m_sales = sum(b.total_amount or 0 for b in bills if b.bill_type == "sale" and b.bill_date and b.bill_date.year == year and b.bill_date.month == month)
        m_pur = sum(b.total_amount or 0 for b in bills if b.bill_type == "purchase" and b.bill_date and b.bill_date.year == year and b.bill_date.month == month)
        m_exp = sum(e.amount or 0 for e in expenses if e.expense_date and e.expense_date.year == year and e.expense_date.month == month)
        monthly.append([f"{year}-{month:02d}", round(m_sales, 2), round(m_pur, 2), round(m_exp, 2), round(m_sales - m_pur - m_exp, 2)])
    _sheet(wb, "Monthly", ["Month", "Sales", "Purchases", "Expenses", "Profit"], monthly)

    q = _date_range(db.query(models.Bill), models.Bill.bill_date, date_from, date_to)
    _sheet(wb, "Bills", BILL_HEADERS, (_bill_row(b) for b in q.order_by(models.Bill.bill_date.desc()).all()))
    _sheet(
        wb, "Expenses", ["Date", "Category", "Amount", "Vendor", "Payment Method", "Description"],
        ([e.expense_date.isoformat(), e.category, round(e.amount or 0, 2), e.vendor or "", e.payment_method or "", e.description or ""] for e in expenses),
    )
    return _finish(wb)
