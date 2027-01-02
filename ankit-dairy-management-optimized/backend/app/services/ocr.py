"""OCR helpers. Tesseract is optional: if it is missing, OCR returns a clear status."""
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Optional

from ..config import OCR_LANG, TESSERACT_CMD

_WINDOWS_DEFAULT = r"C:\Program Files\Tesseract-OCR\tesseract.exe"


def _configure_tesseract() -> None:
    import pytesseract

    if TESSERACT_CMD:
        pytesseract.pytesseract.tesseract_cmd = TESSERACT_CMD
    elif os.path.exists(_WINDOWS_DEFAULT):
        pytesseract.pytesseract.tesseract_cmd = _WINDOWS_DEFAULT


def tesseract_available() -> bool:
    try:
        _configure_tesseract()
        import pytesseract

        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


def ocr_image_file(path: str) -> tuple[str, str]:
    """Return (text, status). Status is 'completed' or 'unavailable: ...'."""
    try:
        _configure_tesseract()
        import pytesseract
        from PIL import Image, ImageOps

        img = Image.open(path)
        img = ImageOps.exif_transpose(img).convert("L")
        if img.width < 1400:
            ratio = 1400 / max(img.width, 1)
            img = img.resize((int(img.width * ratio), int(img.height * ratio)))
        text = pytesseract.image_to_string(img, lang=OCR_LANG, config="--psm 6")
        return text.strip(), "completed"
    except Exception as exc:  # Tesseract not installed or bad image
        return "", f"unavailable: {str(exc)[:160]}"


def ocr_files(paths: list[str]) -> tuple[str, str]:
    texts: list[str] = []
    status = "completed"
    for path in paths:
        suffix = Path(path).suffix.lower()
        if suffix == ".pdf":
            continue
        text, st = ocr_image_file(path)
        if st != "completed":
            status = st
        if text:
            texts.append(text)
    if status == "completed" and not texts and not paths:
        status = "pending"
    return "\n\n".join(texts), status


_AMOUNT = r"(?:rs\.?|inr|₹|rs)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)"


def _to_amount(text: str) -> Optional[float]:
    try:
        return round(float(text.replace(",", "")), 2)
    except ValueError:
        return None


def _find_amount(text: str, keywords: list[str]) -> Optional[float]:
    for line in text.splitlines():
        low = line.lower()
        if any(k in low for k in keywords):
            # Prefer the right-most amount on the line.
            matches = re.findall(_AMOUNT, low, flags=re.IGNORECASE)
            for m in reversed(matches):
                value = _to_amount(m)
                if value is not None and value > 0:
                    return value
    return None


def parse_bill(text: str) -> dict:
    """Guess bill fields from OCR text. Every field may be None."""
    result: dict = {
        "bill_number": None,
        "bill_date": None,
        "gstin": None,
        "total_amount": None,
        "tax_amount": None,
        "party_name": None,
    }
    if not text:
        return result

    flat = re.sub(r"[ \t]+", " ", text)

    gst = re.search(r"\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b", flat)
    if gst:
        result["gstin"] = gst.group(0)

    num = re.search(
        r"(?:invoice|bill|inv|receipt)\s*(?:no\.?|number|#|:)?\s*[:#\-]?\s*([A-Za-z0-9][A-Za-z0-9/\-]{1,24})",
        flat,
        flags=re.IGNORECASE,
    )
    if num:
        candidate = num.group(1).strip("-/: ")
        if not re.fullmatch(r"\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}", candidate):
            result["bill_number"] = candidate

    date_patterns = [
        r"\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b",
        r"\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b",
    ]
    for pat in date_patterns:
        for m in re.finditer(pat, flat):
            groups = m.groups()
            try:
                if len(groups[0]) == 4:
                    d = datetime(int(groups[0]), int(groups[1]), int(groups[2])).date()
                else:
                    d = datetime(int(groups[2]), int(groups[1]), int(groups[0])).date()
                if 2000 <= d.year <= 2100:
                    # Prefer a date near words like date/invoice/bill
                    prefix = flat[max(0, m.start() - 40):m.start()].lower()
                    if any(k in prefix for k in ("date", "invoice", "bill", "dt")):
                        result["bill_date"] = d.isoformat()
                        break
                    if result["bill_date"] is None:
                        result["bill_date"] = d.isoformat()
            except ValueError:
                continue
        if result["bill_date"]:
            break

    result["total_amount"] = _find_amount(
        flat,
        ["grand total", "total amount", "net amount", "net payable", "amount payable", "total payable", "bill total", "total"],
    )
    if result["total_amount"] is None:
        for line in reversed(flat.splitlines()):
            if any(ch.isdigit() for ch in line):
                vals = [_to_amount(x) for x in re.findall(_AMOUNT, line, flags=re.IGNORECASE)]
                vals = [v for v in vals if v]
                if vals:
                    result["total_amount"] = max(vals)
                    break

    result["tax_amount"] = _find_amount(flat, ["gst", "tax amount", "total tax", "tax"])
    if result["tax_amount"] is not None and result["total_amount"] is not None:
        if result["tax_amount"] > result["total_amount"]:
            result["tax_amount"] = None

    for line in flat.splitlines():
        clean = line.strip(" -:*#|")
        if len(clean) >= 3 and re.search(r"[A-Za-z]{3}", clean):
            if not re.search(r"invoice|bill|tax|gst|total|date|phone|mobile|www\.|\.com", clean, re.I):
                result["party_name"] = clean[:80]
                break

    return result
