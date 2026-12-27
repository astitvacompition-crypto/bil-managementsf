from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..database import get_db
from ..services import excel

router = APIRouter(prefix="/export", tags=["export"])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("/{kind}")
def export_excel(
    kind: str,
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    if kind == "bills":
        buf = excel.bills_workbook(db, date_from, date_to)
    elif kind == "expenses":
        buf = excel.expenses_workbook(db, date_from, date_to)
    elif kind == "inventory":
        buf = excel.inventory_workbook(db)
    elif kind == "payments":
        buf = excel.payments_workbook(db, date_from, date_to)
    elif kind == "contacts":
        buf = excel.contacts_workbook(db)
    elif kind in ("financial", "financial-report"):
        buf = excel.financial_workbook(db, date_from, date_to)
    else:
        raise HTTPException(status_code=404, detail="Unknown export type")
    filename = f"ledgerly-{kind}-{date.today().isoformat()}.xlsx"
    return StreamingResponse(
        buf,
        media_type=XLSX,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
