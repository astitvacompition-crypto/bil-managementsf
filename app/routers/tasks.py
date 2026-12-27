from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..utils import serialize_task

router = APIRouter(prefix="/tasks", tags=["tasks"])


@router.get("")
def list_tasks(
    status: Optional[str] = Query(None),
    kind: Optional[str] = Query(None),
    priority: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(models.Task)
    if status in ("pending", "done"):
        q = q.filter(models.Task.status == status)
    if kind:
        q = q.filter(models.Task.kind == kind)
    if priority:
        q = q.filter(models.Task.priority == priority)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(or_(models.Task.title.ilike(term), models.Task.notes.ilike(term)))
    tasks = q.all()
    tasks.sort(key=lambda t: (t.status == "done", t.due_date is None, t.due_date or date.max, t.id))
    return {"items": [serialize_task(t) for t in tasks], "total": len(tasks)}


@router.get("/due")
def due_tasks(db: Session = Depends(get_db)):
    today = date.today()
    tasks = (
        db.query(models.Task)
        .filter(
            models.Task.status == "pending",
            models.Task.due_date.isnot(None),
            models.Task.due_date <= today,
        )
        .order_by(models.Task.due_date.asc())
        .all()
    )
    return {"items": [serialize_task(t) for t in tasks], "today": today.isoformat()}


@router.post("")
def create_task(payload: schemas.TaskIn, db: Session = Depends(get_db)):
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Title is required")
    if payload.bill_id and not db.get(models.Bill, payload.bill_id):
        raise HTTPException(status_code=404, detail="Bill not found")
    task = models.Task(
        title=title[:200],
        notes=payload.notes,
        due_date=payload.due_date,
        due_time=payload.due_time,
        priority=payload.priority if payload.priority in ("low", "medium", "high") else "medium",
        status=payload.status if payload.status in ("pending", "done") else "pending",
        kind=payload.kind or "reminder",
        bill_id=payload.bill_id,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return serialize_task(task)


@router.put("/{task_id}")
def update_task(task_id: int, payload: schemas.TaskUpdate, db: Session = Depends(get_db)):
    task = db.get(models.Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    data = payload.model_dump(exclude_unset=True)
    if "title" in data:
        title = (data["title"] or "").strip()
        if not title:
            raise HTTPException(status_code=400, detail="Title is required")
        data["title"] = title[:200]
    if "priority" in data and data["priority"] not in ("low", "medium", "high"):
        data.pop("priority")
    if "status" in data and data["status"] not in ("pending", "done"):
        data.pop("status")
    if "bill_id" in data and data["bill_id"] is not None and not db.get(models.Bill, data["bill_id"]):
        raise HTTPException(status_code=404, detail="Bill not found")
    for key, value in data.items():
        setattr(task, key, value)
    db.commit()
    db.refresh(task)
    return serialize_task(task)


@router.delete("/{task_id}")
def delete_task(task_id: int, db: Session = Depends(get_db)):
    task = db.get(models.Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    db.delete(task)
    db.commit()
    return {"deleted": True}
