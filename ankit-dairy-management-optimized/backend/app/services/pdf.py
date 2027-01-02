"""PDF generation: multi-page document PDFs and bill invoices."""
from io import BytesIO
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.pdfgen import canvas as pdf_canvas

NAVY = colors.HexColor("#101827")
ORANGE = colors.HexColor("#FF8A32")
GREEN = colors.HexColor("#16A36A")
RED = colors.HexColor("#E5484D")
GREY = colors.HexColor("#6B7280")
LIGHT = colors.HexColor("#F3F5F9")


def images_to_pdf(image_paths: list[str], out_path: str) -> str:
    """Build one PDF with one image per page, scaled to fit A4."""
    c = pdf_canvas.Canvas(out_path, pagesize=A4)
    page_w, page_h = A4
    margin = 18 * mm
    for path in image_paths:
        from PIL import Image

        with Image.open(path) as im:
            iw, ih = im.size
        c.setFillColor(colors.white)
        c.rect(0, 0, page_w, page_h, fill=1, stroke=0)
        avail_w = page_w - 2 * margin
        avail_h = page_h - 2 * margin
        scale = min(avail_w / iw, avail_h / ih)
        dw, dh = iw * scale, ih * scale
        x = (page_w - dw) / 2
        y = (page_h - dh) / 2
        try:
            c.drawImage(path, x, y, width=dw, height=dh, preserveAspectRatio=True, anchor="c")
        except Exception:
            # Convert unsupported formats to PNG first.
            tmp = str(Path(out_path).with_suffix("")) + "_tmp.png"
            with Image.open(path) as im:
                im.convert("RGB").save(tmp, "PNG")
            c.drawImage(tmp, x, y, width=dw, height=dh, preserveAspectRatio=True, anchor="c")
            try:
                Path(tmp).unlink()
            except OSError:
                pass
        c.showPage()
    c.save()
    return out_path


def bill_to_pdf(bill: dict, items: list[dict], business: dict) -> BytesIO:
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm,
        topMargin=16 * mm, bottomMargin=16 * mm, title=f"Bill {bill.get('bill_number', '')}",
    )
    styles = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontSize=20, textColor=NAVY, spaceAfter=2)
    small = ParagraphStyle("small", parent=styles["Normal"], fontSize=9, textColor=GREY, leading=12)
    normal = ParagraphStyle("normal", parent=styles["Normal"], fontSize=10, textColor=NAVY, leading=14)
    right = ParagraphStyle("right", parent=normal, alignment=2)

    story = []
    biz_name = business.get("business_name") or "My Shop"
    address = business.get("business_address") or ""
    phone = business.get("business_phone") or ""
    gstin = business.get("business_gstin") or ""
    header_left = f"<b>{biz_name}</b><br/>{address}<br/>{phone}"
    header_right = f"<b>{'TAX INVOICE' if bill.get('bill_type') == 'sale' else 'PURCHASE BILL'}</b><br/>"
    header_right += f"No: {bill.get('bill_number', '')}<br/>Date: {bill.get('bill_date', '')}"
    if gstin:
        header_right += f"<br/>GSTIN: {gstin}"

    head = Table([[Paragraph(header_left, normal), Paragraph(header_right, right)]], colWidths=[100 * mm, 78 * mm])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    story.append(head)
    story.append(Spacer(1, 6 * mm))
    story.append(Table([[""]], colWidths=[178 * mm], rowHeights=[1.2], style=TableStyle([("BACKGROUND", (0, 0), (-1, -1), ORANGE)])))
    story.append(Spacer(1, 5 * mm))

    party_line = f"<b>{'Customer' if bill.get('bill_type') == 'sale' else 'Supplier'}:</b> {bill.get('party_name') or '-'}"
    meta_line = f"<b>Due date:</b> {bill.get('due_date') or '-'} &nbsp;&nbsp; <b>Status:</b> {str(bill.get('status', '')).upper()}"
    story.append(Paragraph(party_line, normal))
    story.append(Paragraph(meta_line, normal))
    story.append(Spacer(1, 5 * mm))

    rows = [["#", "Description", "Qty", "Unit", "Rate", "Amount"]]
    for idx, item in enumerate(items, start=1):
        rows.append([
            str(idx),
            str(item.get("description", "")),
            _num(item.get("quantity", 0), 3),
            str(item.get("unit") or ""),
            _num(item.get("unit_price", 0)),
            _num(item.get("amount", 0)),
        ])
    if len(rows) == 1:
        rows.append(["1", "As per bill", "1", "pcs", _num(bill.get("total_amount", 0)), _num(bill.get("total_amount", 0))])

    table = Table(rows, colWidths=[10 * mm, 76 * mm, 20 * mm, 16 * mm, 26 * mm, 30 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D9DEE8")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(table)
    story.append(Spacer(1, 5 * mm))

    totals = [
        ["Subtotal", _num(bill.get("subtotal", 0))],
        ["Discount", "- " + _num(bill.get("discount", 0))],
        ["Tax", _num(bill.get("tax_amount", 0))],
        ["Total", _num(bill.get("total_amount", 0))],
        ["Paid", _num(bill.get("paid_amount", 0))],
        ["Balance", _num(bill.get("balance", 0))],
    ]
    tt = Table(totals, colWidths=[34 * mm, 34 * mm], hAlign="RIGHT")
    tt.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("LINEABOVE", (0, 3), (-1, 3), 0.8, NAVY),
        ("FONTNAME", (0, 3), (-1, 3), "Helvetica-Bold"),
        ("TEXTCOLOR", (0, 5), (-1, 5), RED if bill.get("balance", 0) > 0 else GREEN),
        ("FONTNAME", (0, 5), (-1, 5), "Helvetica-Bold"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(tt)
    if bill.get("notes"):
        story.append(Spacer(1, 6 * mm))
        story.append(Paragraph(f"<b>Notes:</b> {bill['notes']}", small))
    story.append(Spacer(1, 10 * mm))
    story.append(Paragraph("Generated by Bills Manage - local business manager", small))
    doc.build(story)
    buf.seek(0)
    return buf


def _num(value, digits: int = 2) -> str:
    try:
        return f"{float(value):,.{digits}f}"
    except (TypeError, ValueError):
        return "0.00"
