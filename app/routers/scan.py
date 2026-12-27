import json
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from ..services import scan as scan_service

router = APIRouter(prefix="/scan", tags=["scanner"])


@router.post("/detect")
async def detect_document(file: UploadFile = File(...)):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty image")
    try:
        return scan_service.detect_from_bytes(data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/process")
async def process_scan(
    file: UploadFile = File(...),
    mode: str = Form("color"),
    corners: Optional[str] = Form(None),
    auto: bool = Form(True),
):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty image")
    parsed = None
    if corners:
        try:
            parsed = json.loads(corners)
        except json.JSONDecodeError:
            parsed = None
    try:
        out, used = scan_service.process_from_bytes(data, mode=mode, corners=parsed, auto=auto)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    headers = {"X-Document-Found": "1" if used else "0"}
    if used:
        headers["X-Document-Corners"] = json.dumps(used)
    return Response(content=out, media_type="image/jpeg", headers=headers)
