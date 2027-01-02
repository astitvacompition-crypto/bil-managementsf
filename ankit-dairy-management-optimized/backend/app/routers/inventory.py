from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..utils import serialize_movement, serialize_product, to_float

router = APIRouter(prefix="/inventory", tags=["inventory"])


@router.get("/products")
def list_products(
    search: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(models.Product)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                models.Product.name.ilike(term),
                models.Product.sku.ilike(term),
                models.Product.category.ilike(term),
            )
        )
    if category:
        q = q.filter(models.Product.category == category)
    products = q.order_by(models.Product.name.asc()).all()
    items = [serialize_product(p) for p in products]
    if status in ("low", "out", "ok"):
        items = [p for p in items if p["stock_status"] == status]
    return {"items": items, "total": len(items)}


@router.post("/products")
def create_product(payload: schemas.ProductIn, db: Session = Depends(get_db)):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Product name is required")
    product = models.Product(
        name=name[:160],
        sku=(payload.sku or "").strip() or None,
        category=(payload.category or "").strip() or None,
        unit=(payload.unit or "pcs").strip() or "pcs",
        purchase_price=round(to_float(payload.purchase_price), 2),
        sale_price=round(to_float(payload.sale_price), 2),
        stock=round(to_float(payload.stock), 3),
        min_stock=round(to_float(payload.min_stock), 3),
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.put("/products/{product_id}")
def update_product(product_id: int, payload: schemas.ProductUpdate, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Product name is required")
        data["name"] = name[:160]
    for key in ("purchase_price", "sale_price"):
        if key in data:
            data[key] = round(to_float(data[key]), 2)
    if "min_stock" in data:
        data["min_stock"] = round(to_float(data["min_stock"]), 3)
    if "sku" in data:
        data["sku"] = (data["sku"] or "").strip() or None
    for key, value in data.items():
        setattr(product, key, value)
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.delete("/products/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(product)
    db.commit()
    return {"deleted": True}


@router.post("/products/{product_id}/stock")
def change_stock(product_id: int, payload: schemas.StockIn, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    kind = (payload.kind or "").lower()
    if kind not in ("in", "out"):
        raise HTTPException(status_code=400, detail="Stock type must be 'in' or 'out'")
    qty = round(to_float(payload.quantity), 3)
    if qty <= 0:
        raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
    current = product.stock or 0.0
    if kind == "out" and qty > current + 1e-9:
        raise HTTPException(status_code=400, detail=f"Not enough stock. Available: {current:g} {product.unit or ''}")
    unit_price = to_float(payload.unit_price)
    product.stock = round(current + qty if kind == "in" else current - qty, 3)
    movement = models.StockMovement(
        product_id=product.id,
        kind=kind,
        quantity=qty,
        unit_price=round(unit_price, 2),
        note=payload.note,
    )
    db.add(movement)
    db.commit()
    db.refresh(product)
    db.refresh(movement)
    return {"product": serialize_product(product), "movement": serialize_movement(movement)}


@router.get("/products/{product_id}/movements")
def product_movements(product_id: int, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"items": [serialize_movement(m) for m in sorted(product.movements, key=lambda m: m.id, reverse=True)]}


@router.get("/movements")
def list_movements(limit: int = Query(50, ge=1, le=300), db: Session = Depends(get_db)):
    movements = (
        db.query(models.StockMovement)
        .order_by(models.StockMovement.id.desc())
        .limit(limit)
        .all()
    )
    return {"items": [serialize_movement(m) for m in movements]}


@router.get("/summary")
def inventory_summary(db: Session = Depends(get_db)):
    products = db.query(models.Product).all()
    serialized = [serialize_product(p) for p in products]
    return {
        "total_products": len(products),
        "stock_value": round(sum(p["stock_value"] for p in serialized), 2),
        "low_stock_count": sum(1 for p in serialized if p["stock_status"] == "low"),
        "out_of_stock_count": sum(1 for p in serialized if p["stock_status"] == "out"),
        "total_units": round(sum(p["stock"] for p in serialized), 3),
    }
