from datetime import datetime

from sqlalchemy import (
    Column, Integer, String, Float, Date, DateTime, Text, Boolean,
    ForeignKey, JSON,
)
from sqlalchemy.orm import relationship

from .database import Base


def _now():
    return datetime.now()


class Folder(Base):
    __tablename__ = "folders"
    id = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False)
    parent_id = Column(Integer, ForeignKey("folders.id"), nullable=True)
    color = Column(String(16), default="#FF8A32")
    icon = Column(String(40), default="folder")
    is_system = Column(Boolean, default=False)
    created_at = Column(DateTime, default=_now)

    children = relationship("Folder", back_populates="parent", cascade="all")
    parent = relationship("Folder", back_populates="children", remote_side=[id])
    documents = relationship("Document", back_populates="folder")


class Party(Base):
    """Supplier or customer contact."""
    __tablename__ = "parties"
    id = Column(Integer, primary_key=True)
    kind = Column(String(16), nullable=False, default="supplier", index=True)  # supplier | customer
    name = Column(String(160), nullable=False, index=True)
    contact_person = Column(String(120))
    phone = Column(String(40))
    email = Column(String(160))
    address = Column(Text)
    gstin = Column(String(40))
    opening_balance = Column(Float, default=0.0)
    credit_limit = Column(Float, default=0.0)
    notes = Column(Text)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now, onupdate=_now)

    bills = relationship("Bill", back_populates="party")


class Bill(Base):
    __tablename__ = "bills"
    id = Column(Integer, primary_key=True)
    bill_number = Column(String(80), nullable=False, index=True)
    bill_type = Column(String(16), nullable=False, default="purchase", index=True)  # purchase | sale
    party_id = Column(Integer, ForeignKey("parties.id"), nullable=True, index=True)
    bill_date = Column(Date, nullable=False)
    due_date = Column(Date, nullable=True)
    subtotal = Column(Float, default=0.0)
    discount = Column(Float, default=0.0)
    tax_amount = Column(Float, default=0.0)
    total_amount = Column(Float, default=0.0)
    paid_amount = Column(Float, default=0.0)
    notes = Column(Text)
    document_id = Column(Integer, ForeignKey("documents.id"), nullable=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now, onupdate=_now)

    party = relationship("Party", back_populates="bills")
    items = relationship("BillItem", back_populates="bill", cascade="all, delete-orphan", order_by="BillItem.id")
    payments = relationship("Payment", back_populates="bill")


class BillItem(Base):
    __tablename__ = "bill_items"
    id = Column(Integer, primary_key=True)
    bill_id = Column(Integer, ForeignKey("bills.id"), nullable=False, index=True)
    description = Column(String(240), nullable=False)
    quantity = Column(Float, default=1.0)
    unit = Column(String(24), default="pcs")
    unit_price = Column(Float, default=0.0)
    amount = Column(Float, default=0.0)

    bill = relationship("Bill", back_populates="items")


class Payment(Base):
    __tablename__ = "payments"
    id = Column(Integer, primary_key=True)
    bill_id = Column(Integer, ForeignKey("bills.id"), nullable=True, index=True)
    party_id = Column(Integer, ForeignKey("parties.id"), nullable=True, index=True)
    direction = Column(String(8), nullable=False, default="in")  # in = received, out = paid
    amount = Column(Float, nullable=False)
    pay_date = Column(Date, nullable=False)
    method = Column(String(40), default="cash")
    reference = Column(String(80))
    notes = Column(Text)
    created_at = Column(DateTime, default=_now)

    bill = relationship("Bill", back_populates="payments")
    party = relationship("Party")


class Expense(Base):
    __tablename__ = "expenses"
    id = Column(Integer, primary_key=True)
    category = Column(String(80), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    expense_date = Column(Date, nullable=False, index=True)
    description = Column(Text)
    vendor = Column(String(160))
    payment_method = Column(String(40), default="cash")
    reference = Column(String(80))
    created_at = Column(DateTime, default=_now)


class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True)
    name = Column(String(160), nullable=False, index=True)
    sku = Column(String(80), index=True)
    category = Column(String(80))
    unit = Column(String(24), default="pcs")
    purchase_price = Column(Float, default=0.0)
    sale_price = Column(Float, default=0.0)
    stock = Column(Float, default=0.0)
    min_stock = Column(Float, default=0.0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now, onupdate=_now)

    movements = relationship("StockMovement", back_populates="product", cascade="all, delete-orphan")


class StockMovement(Base):
    __tablename__ = "stock_movements"
    id = Column(Integer, primary_key=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    kind = Column(String(8), nullable=False)  # in | out
    quantity = Column(Float, nullable=False)
    unit_price = Column(Float, default=0.0)
    note = Column(String(240))
    created_at = Column(DateTime, default=_now, index=True)

    product = relationship("Product", back_populates="movements")


class Document(Base):
    __tablename__ = "documents"
    id = Column(Integer, primary_key=True)
    doc_number = Column(String(40), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    category = Column(String(40), default="bill", index=True)
    folder_id = Column(Integer, ForeignKey("folders.id"), nullable=True, index=True)
    party_id = Column(Integer, ForeignKey("parties.id"), nullable=True)
    file_path = Column(String(500), nullable=False)
    original_path = Column(String(500))
    thumbnail_path = Column(String(500))
    mime = Column(String(80), default="application/pdf")
    size = Column(Integer, default=0)
    pages = Column(Integer, default=1)
    ocr_text = Column(Text)
    ocr_status = Column(String(30), default="pending")
    tags = Column(JSON, default=list)
    is_important = Column(Boolean, default=False)
    is_archived = Column(Boolean, default=False, index=True)
    version = Column(Integer, default=1)
    created_at = Column(DateTime, default=_now, index=True)
    updated_at = Column(DateTime, default=_now, onupdate=_now)

    folder = relationship("Folder", back_populates="documents")
    versions = relationship("DocumentVersion", back_populates="document", cascade="all, delete-orphan", order_by="DocumentVersion.version.desc()")


class DocumentVersion(Base):
    __tablename__ = "document_versions"
    id = Column(Integer, primary_key=True)
    document_id = Column(Integer, ForeignKey("documents.id"), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    file_path = Column(String(500), nullable=False)
    snapshot = Column(Text)  # JSON metadata snapshot
    changes = Column(Text)
    created_at = Column(DateTime, default=_now)

    document = relationship("Document", back_populates="versions")


class Task(Base):
    __tablename__ = "tasks"
    id = Column(Integer, primary_key=True)
    title = Column(String(200), nullable=False)
    notes = Column(Text)
    due_date = Column(Date, nullable=True, index=True)
    due_time = Column(String(8))
    priority = Column(String(16), default="medium")
    status = Column(String(16), default="pending", index=True)  # pending | done
    kind = Column(String(24), default="reminder")  # payment | deadline | reminder | other
    bill_id = Column(Integer, ForeignKey("bills.id"), nullable=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now, onupdate=_now)


class Setting(Base):
    __tablename__ = "settings"
    key = Column(String(80), primary_key=True)
    value = Column(Text)
