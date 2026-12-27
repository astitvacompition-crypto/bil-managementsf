from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db

router = APIRouter(prefix="/folders", tags=["folders"])


def _serialize_folder(f: models.Folder, counts: dict[int, int], include_children: bool = True) -> dict:
    data = {
        "id": f.id,
        "name": f.name,
        "parent_id": f.parent_id,
        "color": f.color or "#FF8A32",
        "icon": f.icon or "folder",
        "is_system": bool(f.is_system),
        "document_count": counts.get(f.id, 0),
    }
    if include_children:
        data["children"] = [_serialize_folder(c, counts) for c in sorted(f.children or [], key=lambda x: x.name.lower())]
    return data


@router.get("")
def list_folders(db: Session = Depends(get_db)):
    folders = db.query(models.Folder).all()
    counts: dict[int, int] = {}
    for (folder_id,) in (
        db.query(models.Document.folder_id)
        .filter(models.Document.is_archived.is_(False), models.Document.folder_id.isnot(None))
        .all()
    ):
        counts[folder_id] = counts.get(folder_id, 0) + 1
    by_id = {f.id: f for f in folders}
    roots = [f for f in folders if f.parent_id is None or f.parent_id not in by_id]
    # Build tree manually to avoid lazy loading recursion issues.
    children_map: dict[int | None, list[models.Folder]] = {}
    for f in folders:
        children_map.setdefault(f.parent_id, []).append(f)

    def build(f: models.Folder) -> dict:
        return {
            "id": f.id,
            "name": f.name,
            "parent_id": f.parent_id,
            "color": f.color or "#FF8A32",
            "icon": f.icon or "folder",
            "is_system": bool(f.is_system),
            "document_count": counts.get(f.id, 0),
            "children": [build(c) for c in sorted(children_map.get(f.id, []), key=lambda x: x.name.lower())],
        }

    return [build(r) for r in sorted(roots, key=lambda x: (not x.is_system, x.name.lower()))]


@router.post("")
def create_folder(payload: schemas.FolderIn, db: Session = Depends(get_db)):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Folder name is required")
    parent_id = payload.parent_id
    if parent_id is not None and not db.get(models.Folder, parent_id):
        raise HTTPException(status_code=404, detail="Parent folder not found")
    folder = models.Folder(name=name, parent_id=parent_id, color=payload.color or "#FF8A32")
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return _serialize_folder(folder, {})


@router.patch("/{folder_id}")
def update_folder(folder_id: int, payload: schemas.FolderUpdate, db: Session = Depends(get_db)):
    folder = db.get(models.Folder, folder_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")
    data = payload.model_dump(exclude_unset=True)
    if "parent_id" in data and data["parent_id"] is not None:
        if data["parent_id"] == folder_id:
            raise HTTPException(status_code=400, detail="A folder cannot be inside itself")
        parent = db.get(models.Folder, data["parent_id"])
        if not parent:
            raise HTTPException(status_code=404, detail="Parent folder not found")
        # Prevent moving a folder into one of its own descendants.
        cursor = parent
        while cursor is not None:
            if cursor.id == folder_id:
                raise HTTPException(status_code=400, detail="A folder cannot be inside its own subfolder")
            cursor = db.get(models.Folder, cursor.parent_id) if cursor.parent_id else None
    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Folder name is required")
        data["name"] = name
    for key, value in data.items():
        setattr(folder, key, value)
    db.commit()
    db.refresh(folder)
    return _serialize_folder(folder, {})


@router.delete("/{folder_id}")
def delete_folder(folder_id: int, db: Session = Depends(get_db)):
    folder = db.get(models.Folder, folder_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")
    parent_id = folder.parent_id
    db.query(models.Document).filter(models.Document.folder_id == folder_id).update({"folder_id": parent_id})
    db.query(models.Folder).filter(models.Folder.parent_id == folder_id).update({"parent_id": parent_id})
    db.delete(folder)
    db.commit()
    return {"deleted": True}
