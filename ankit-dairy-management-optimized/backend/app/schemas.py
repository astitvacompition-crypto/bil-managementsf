from datetime import date
from typing import Optional

from pydantic import BaseModel, Field


class FolderIn(BaseModel):
    name: str
    parent_id: Optional[int] = None
    color: str = "#FF8A32"


class FolderUpdate(BaseModel):
    name: Optional[str] = None
    parent_id: Optional[int] = None
    color: Optional[str] = None


class PartyIn(BaseModel):
    kind: str = "supplier"
    name: str
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    gstin: Optional[str] = None
    opening_balance: float = 0.0
    credit_limit: float = 0.0
    notes: Optional[str] = None


class PartyUpdate(BaseModel):
    kind: Optional[str] = None
    name: Optional[str] = None
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    gstin: Optional[str] = None
    opening_balance: Optional[float] = None
    credit_limit: Optional[float] = None
    notes: Optional[str] = None


class BillItemIn(BaseModel):
    description: str
    quantity: float = 1.0
    unit: str = "pcs"
    unit_price: float = 0.0


class BillIn(BaseModel):
    bill_number: Optional[str] = None
    bill_type: str = "purchase"
    party_id: Optional[int] = None
    bill_date: Optional[date] = None
    due_date: Optional[date] = None
    discount: float = 0.0
    tax_amount: float = 0.0
    notes: Optional[str] = None
    document_id: Optional[int] = None
    items: list[BillItemIn] = Field(default_factory=list)


class BillUpdate(BaseModel):
    bill_number: Optional[str] = None
    bill_type: Optional[str] = None
    party_id: Optional[int] = None
    bill_date: Optional[date] = None
    due_date: Optional[date] = None
    discount: Optional[float] = None
    tax_amount: Optional[float] = None
    notes: Optional[str] = None
    items: Optional[list[BillItemIn]] = None


class PaymentIn(BaseModel):
    bill_id: Optional[int] = None
    party_id: Optional[int] = None
    direction: Optional[str] = None
    amount: float
    pay_date: Optional[date] = None
    method: str = "cash"
    reference: Optional[str] = None
    notes: Optional[str] = None


class PaymentUpdate(BaseModel):
    amount: Optional[float] = None
    pay_date: Optional[date] = None
    method: Optional[str] = None
    reference: Optional[str] = None
    notes: Optional[str] = None


class ExpenseIn(BaseModel):
    category: str
    amount: float
    expense_date: Optional[date] = None
    description: Optional[str] = None
    vendor: Optional[str] = None
    payment_method: str = "cash"
    reference: Optional[str] = None


class ExpenseUpdate(BaseModel):
    category: Optional[str] = None
    amount: Optional[float] = None
    expense_date: Optional[date] = None
    description: Optional[str] = None
    vendor: Optional[str] = None
    payment_method: Optional[str] = None
    reference: Optional[str] = None


class ProductIn(BaseModel):
    name: str
    sku: Optional[str] = None
    category: Optional[str] = None
    unit: str = "pcs"
    purchase_price: float = 0.0
    sale_price: float = 0.0
    stock: float = 0.0
    min_stock: float = 0.0


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    sku: Optional[str] = None
    category: Optional[str] = None
    unit: Optional[str] = None
    purchase_price: Optional[float] = None
    sale_price: Optional[float] = None
    min_stock: Optional[float] = None


class StockIn(BaseModel):
    kind: str  # in | out
    quantity: float
    unit_price: float = 0.0
    note: Optional[str] = None


class DocumentUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    folder_id: Optional[int] = None
    party_id: Optional[int] = None
    tags: Optional[list[str]] = None
    is_important: Optional[bool] = None
    is_archived: Optional[bool] = None


class BulkAction(BaseModel):
    ids: list[int]
    action: str  # tag | move | archive | restore | delete | category
    value: Optional[str] = None
    values: Optional[list[str]] = None
    folder_id: Optional[int] = None


class BulkIds(BaseModel):
    ids: list[int]


class TaskIn(BaseModel):
    title: str
    notes: Optional[str] = None
    due_date: Optional[date] = None
    due_time: Optional[str] = None
    priority: str = "medium"
    status: str = "pending"
    kind: str = "reminder"
    bill_id: Optional[int] = None


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    notes: Optional[str] = None
    due_date: Optional[date] = None
    due_time: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    kind: Optional[str] = None
    bill_id: Optional[int] = None
