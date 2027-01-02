from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

from .config import DATABASE_URL

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
    future=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    from . import models  # noqa: F401
    from .models import Folder
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        defaults = [
            ("Inbox", "inbox", "#FF8A32"),
            ("Bills", "file-text", "#16A36A"),
            ("Expenses", "receipt", "#E5484D"),
            ("Inventory", "package", "#101827"),
        ]
        existing = {f.name for f in db.query(Folder).filter(Folder.parent_id.is_(None)).all()}
        for name, icon, color in defaults:
            if name not in existing:
                db.add(Folder(name=name, icon=icon, color=color, is_system=True))
        db.commit()
    finally:
        db.close()
