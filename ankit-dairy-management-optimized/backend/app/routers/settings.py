from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import config, models
from ..database import get_db

router = APIRouter(prefix="/settings", tags=["settings"])


def _all_settings(db: Session) -> dict:
    values = dict(config.DEFAULT_SETTINGS)
    for s in db.query(models.Setting).all():
        if s.value is not None and not s.key.startswith("_"):
            values[s.key] = s.value
    return values


@router.get("")
def get_settings(db: Session = Depends(get_db)):
    return _all_settings(db)


@router.put("")
def update_settings(payload: dict, db: Session = Depends(get_db)):
    for key, value in payload.items():
        if not isinstance(key, str) or key.startswith("_"):
            continue
        setting = db.get(models.Setting, key)
        text = "" if value is None else str(value)
        if setting:
            setting.value = text
        else:
            db.add(models.Setting(key=key, value=text))
    db.commit()
    return _all_settings(db)
