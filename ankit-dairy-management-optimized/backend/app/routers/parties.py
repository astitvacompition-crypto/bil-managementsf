from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas
from ..database import get_db
from ..utils import serialize_bill, serialize_party, serialize_payment, to_float

router = APIRouter(prefix="/parties", tags=["parties"])


@router.get("")
def list_parties(kind: Optional[str] = Query(None), search: Optional[str] = Query(None), db: Session = Depends(get_db)):
    q = db.query(models.Party).options(joinedload(models.Party.bills))
    if kind in ("supplier", "customer"):
        q = q.filter(models.Party.kind == kind)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                models.Party.name.ilike(term),
                models.Party.phone.ilike(term),
                models.Party.contact_person.ilike(term),
                models.Party.gstin.ilike(term),
            )
        )
    parties = q.order_by(models.Party.name.asc()).all()
    return {"items": [serialize_party(db, p) for p in parties], "total": len(parties)}


@router.post("")
def create_party(payload: schemas.PartyIn, db: Session = Depends(get_db)):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name is required")
    kind = payload.kind if payload.kind in ("supplier", "customer") else "supplier"
    party = models.Party(
        kind=kind,
        name=name[:160],
        contact_person=payload.contact_person,
        phone=payload.phone,
        email=payload.email,
        address=payload.address,
        gstin=payload.gstin,
        opening_balance=round(to_float(payload.opening_balance), 2),
        credit_limit=round(to_float(payload.credit_limit), 2),
        notes=payload.notes,
    )
    db.add(party)
    db.commit()
    db.refresh(party)
    return serialize_party(db, party)


@router.get("/{party_id}")
def get_party(party_id: int, db: Session = Depends(get_db)):
    party = db.get(models.Party, party_id)
    if not party:
        raise HTTPException(status_code=404, detail="Contact not found")
    data = serialize_party(db, party)
    bills = (
        db.query(models.Bill)
        .options(joinedload(models.Bill.party))
        .filter(models.Bill.party_id == party_id)
        .order_by(models.Bill.bill_date.desc(), models.Bill.id.desc())
        .all()
    )
    data["bills"] = [serialize_bill(b) for b in bills]
    payments = (
        db.query(models.Payment)
        .options(joinedload(models.Payment.party), joinedload(models.Payment.bill).joinedload(models.Bill.party))
        .filter(or_(models.Payment.party_id == party_id, models.Payment.bill_id.in_([b.id for b in bills])))
        .order_by(models.Payment.pay_date.desc(), models.Payment.id.desc())
        .all()
    )
    # De-duplicate when both conditions match.
    seen: set[int] = set()
    unique_payments = []
    for p in payments:
        if p.id not in seen:
            seen.add(p.id)
            unique_payments.append(serialize_payment(p))
    data["payments"] = unique_payments
    return data


@router.put("/{party_id}")
def update_party(party_id: int, payload: schemas.PartyUpdate, db: Session = Depends(get_db)):
    party = db.get(models.Party, party_id)
    if not party:
        raise HTTPException(status_code=404, detail="Contact not found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Name is required")
        data["name"] = name[:160]
    if "kind" in data and data["kind"] not in ("supplier", "customer"):
        data.pop("kind")
    for key in ("opening_balance", "credit_limit"):
        if key in data:
            data[key] = round(to_float(data[key]), 2)
    for key, value in data.items():
        setattr(party, key, value)
    db.commit()
    db.refresh(party)
    return serialize_party(db, party)


@router.delete("/{party_id}")
def delete_party(party_id: int, db: Session = Depends(get_db)):
    party = db.get(models.Party, party_id)
    if not party:
        raise HTTPException(status_code=404, detail="Contact not found")
    if party.bills:
        raise HTTPException(status_code=400, detail="This contact has bills. Delete the bills first.")
    db.query(models.Payment).filter(models.Payment.party_id == party_id).update({"party_id": None})
    db.query(models.Document).filter(models.Document.party_id == party_id).update({"party_id": None})
    db.delete(party)
    db.commit()
    return {"deleted": True}
