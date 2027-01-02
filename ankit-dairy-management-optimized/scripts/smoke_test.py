"""End-to-end API smoke test for Ledgerly Pro. Run while the backend is on 127.0.0.1:8000."""
import io
import json
import sys
import urllib.error
import urllib.request
import uuid
from datetime import date, timedelta

from PIL import Image, ImageDraw

BASE = "http://127.0.0.1:8000"


def call(method, path, body=None, raw=None, headers=None, expect=200):
    data = raw
    hdrs = dict(headers or {})
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            status = res.status
            payload = res.read()
            rheaders = dict(res.headers)
    except urllib.error.HTTPError as exc:
        status = exc.code
        payload = exc.read()
        rheaders = dict(exc.headers)
    if expect is not None and status != expect:
        raise AssertionError(f"{method} {path}: expected {expect}, got {status}: {payload[:400]!r}")
    content_type = rheaders.get("content-type", "")
    if "application/json" in content_type:
        return status, json.loads(payload or b"null"), rheaders
    return status, payload, rheaders


def multipart(fields, files):
    boundary = "----ledgerly" + uuid.uuid4().hex
    parts = []
    for name, value in fields:
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode())
    for name, filename, content, mime in files:
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\nContent-Type: {mime}\r\n\r\n".encode()
            + content + b"\r\n"
        )
    parts.append(f"--{boundary}--\r\n".encode())
    return b"".join(parts), {"Content-Type": f"multipart/form-data; boundary={boundary}"}


def make_bill_image():
    img = Image.new("RGB", (1200, 900), (235, 238, 242))
    d = ImageDraw.Draw(img)
    d.rectangle([120, 90, 1080, 810], fill=(255, 255, 255), outline=(30, 30, 30), width=6)
    text = "SHARMA TRADERS\nInvoice No: INV-2045\nDate: 20/12/2026\nGSTIN: 07ABCDE1234F1Z5\n\nItem A    2 x 500 = 1000\nItem B    1 x 250 = 250\n\nGrand Total 1250"
    d.multiline_text((170, 140), text, fill=(10, 10, 10), spacing=16)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=92)
    return buf.getvalue()


def main():
    today = date.today()
    _, health, _ = call("GET", "/api/health")
    print("health:", health)

    _, settings, _ = call("GET", "/api/settings")
    call("PUT", "/api/settings", {"business_name": "Smoke Test Shop", "currency_symbol": "Rs."})
    print("settings keys:", sorted(settings.keys()))

    _, folders, _ = call("GET", "/api/folders")
    assert isinstance(folders, list) and folders
    bills_folder = next((f for f in folders if f["name"] == "Bills"), folders[0])

    _, sup, _ = call("POST", "/api/parties", {"kind": "supplier", "name": "Smoke Supplier", "phone": "9999999999"})
    _, cust, _ = call("POST", "/api/parties", {"kind": "customer", "name": "Smoke Customer"})

    # Bill + payments
    payload = {
        "bill_type": "purchase", "party_id": sup["id"], "bill_date": str(today - timedelta(days=10)),
        "due_date": str(today - timedelta(days=2)), "discount": 10, "tax_amount": 20,
        "items": [{"description": "Milk crate", "quantity": 2, "unit": "box", "unit_price": 500},
                  {"description": "Butter", "quantity": 1, "unit": "pcs", "unit_price": 250}],
    }
    _, bill, _ = call("POST", "/api/bills", payload)
    assert bill["total_amount"] == 1260, bill
    assert bill["status"] == "overdue", bill  # due date is in the past and nothing is paid
    _, bill_overdue, _ = call("GET", f"/api/bills/{bill['id']}")
    assert bill_overdue["status"] == "overdue", bill_overdue["status"]

    _, pay1, _ = call("POST", "/api/payments", {"bill_id": bill["id"], "amount": 500, "method": "cash"})
    _, bill_after, _ = call("GET", f"/api/bills/{bill['id']}")
    assert bill_after["paid_amount"] == 500 and bill_after["balance"] == 760, bill_after
    _, pay2, _ = call("POST", "/api/payments", {"bill_id": bill["id"], "amount": 760, "method": "upi"})
    _, bill_paid, _ = call("GET", f"/api/bills/{bill['id']}")
    assert bill_paid["status"] == "paid" and bill_paid["balance"] == 0, bill_paid

    # Sale bill -> pending (future due date)
    _, sale, _ = call("POST", "/api/bills", {
        "bill_type": "sale", "party_id": cust["id"], "bill_date": str(today),
        "due_date": str(today + timedelta(days=5)),
        "items": [{"description": "Curd pack", "quantity": 5, "unit": "pcs", "unit_price": 40}],
    })
    assert sale["total_amount"] == 200 and sale["status"] == "pending", sale

    _, party_detail, _ = call("GET", f"/api/parties/{cust['id']}")
    assert party_detail["outstanding"] == 200, party_detail["outstanding"]
    _, sup_detail, _ = call("GET", f"/api/parties/{sup['id']}")
    assert sup_detail["outstanding"] == 0 and len(sup_detail["payments"]) == 2, sup_detail

    # Expenses
    _, exp, _ = call("POST", "/api/expenses", {"category": "Maintenance", "amount": 150, "vendor": "Electrician", "description": "Fan repair"})
    _, exps, _ = call("GET", "/api/expenses?search=Fan")
    assert exps["total"] == 1
    call("PUT", f"/api/expenses/{exp['id']}", {"amount": 175})
    _, summary, _ = call("GET", "/api/finance/summary")
    assert summary["expenses"] == 175 and summary["paid_out"] == 1260, summary

    # Inventory
    _, prod, _ = call("POST", "/api/inventory/products", {"name": "Toned Milk 500ml", "sku": "TM500", "unit": "pcs", "purchase_price": 20, "sale_price": 26, "stock": 0, "min_stock": 5})
    _, stock_in, _ = call("POST", f"/api/inventory/products/{prod['id']}/stock", {"kind": "in", "quantity": 10, "unit_price": 20, "note": "Opening"})
    assert stock_in["product"]["stock"] == 10
    _, stock_out, _ = call("POST", f"/api/inventory/products/{prod['id']}/stock", {"kind": "out", "quantity": 3})
    assert stock_out["product"]["stock"] == 7 and stock_out["product"]["stock_status"] == "ok"
    call("POST", f"/api/inventory/products/{prod['id']}/stock", {"kind": "out", "quantity": 999}, expect=400)
    _, inv_summary, _ = call("GET", "/api/inventory/summary")
    assert inv_summary["stock_value"] == 140, inv_summary

    # Tasks
    _, task, _ = call("POST", "/api/tasks", {"title": "Pay electricity bill", "kind": "payment", "priority": "high", "due_date": str(today)})
    _, due, _ = call("GET", "/api/tasks/due")
    assert any(t["id"] == task["id"] for t in due["items"])
    call("PUT", f"/api/tasks/{task['id']}", {"status": "done"})
    _, due2, _ = call("GET", "/api/tasks/due")
    assert not any(t["id"] == task["id"] for t in due2["items"])

    # Dashboard
    _, dash, _ = call("GET", "/api/dashboard")
    assert dash["stats"]["sales"] == 200 and dash["stats"]["purchases"] == 1260 and dash["stats"]["expenses"] == 175, dash["stats"]
    assert dash["stats"]["receivable"] == 200
    print("dashboard stats:", dash["stats"])

    # Scanner detect + process
    img_bytes = make_bill_image()
    body, hdrs = multipart([], [("file", "bill.jpg", img_bytes, "image/jpeg")])
    _, detected, _ = call("POST", "/api/scan/detect", raw=body, headers=hdrs)
    print("scan detect:", detected["found"], detected["corners"])
    assert detected["found"] is True
    body, hdrs = multipart([("mode", "color")], [("file", "bill.jpg", img_bytes, "image/jpeg")])
    _, processed, ph = call("POST", "/api/scan/process", raw=body, headers=hdrs)
    assert processed[:2] == b"\xff\xd8", "processed scan is not a JPEG"
    assert ph.get("x-document-found") == "1"

    # Multi-page scan -> document
    body, hdrs = multipart(
        [("name", "Smoke test scan"), ("category", "bill"), ("folder_id", str(bills_folder["id"])), ("tags", "smoke, test"), ("run_ocr", "true")],
        [("pages", "p1.jpg", processed, "image/jpeg"), ("pages", "p2.jpg", processed, "image/jpeg")],
    )
    _, scan_res, _ = call("POST", "/api/documents/scan", raw=body, headers=hdrs)
    doc = scan_res["document"]
    print("scan doc:", doc["doc_number"], doc["pages"], doc["pages"], "ocr:", doc["ocr_status"], "suggestion:", scan_res["suggestion"])
    assert doc["pages"] == 2 and doc["mime"] == "application/pdf"
    _, pdf_bytes, _ = call("GET", f"/api/documents/{doc['id']}/download")
    assert pdf_bytes[:5] == b"%PDF-"

    # Document edit -> versions -> restore
    _, upd, _ = call("PATCH", f"/api/documents/{doc['id']}", {"name": "Renamed scan", "tags": ["smoke", "renamed"]})
    assert upd["version"] == 2
    _, versions, _ = call("GET", f"/api/documents/{doc['id']}/versions")
    assert len(versions["items"]) == 2
    v1 = next(v for v in versions["items"] if v["version"] == 1)
    _, restored, _ = call("POST", f"/api/documents/{doc['id']}/versions/{v1['id']}/restore")
    assert restored["name"] == "Smoke test scan" and restored["version"] == 3

    # Upload a JPG directly
    body, hdrs = multipart([("category", "receipt"), ("tags", "upload")], [("files", "receipt.jpg", img_bytes, "image/jpeg")])
    _, up_res, _ = call("POST", "/api/documents/upload", raw=body, headers=hdrs)
    up_doc = up_res["items"][0]
    assert up_doc["ocr_status"] in ("completed", "unavailable"), up_doc["ocr_status"]

    # Bulk tag, list by tag, bulk export
    call("POST", "/api/documents/bulk", {"ids": [doc["id"], up_doc["id"]], "action": "tag", "values": ["bulk"]})
    _, tagged, _ = call("GET", "/api/documents?tag=bulk")
    assert tagged["total"] == 2, tagged["total"]
    call("POST", "/api/documents/bulk/export", raw=json.dumps({"ids": [doc["id"], up_doc["id"]]}).encode(), headers={"Content-Type": "application/json"})
    # (bulk export is checked below with proper content expectation)
    uploaded = urllib.request.Request(BASE + "/api/documents/bulk/export", data=json.dumps({"ids": [doc["id"], up_doc["id"]]}).encode(), headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(uploaded, timeout=60) as r:
        zip_bytes = r.read()
    assert zip_bytes[:2] == b"PK"

    # Convert scanned document to bill
    _, conv, _ = call("POST", f"/api/documents/{doc['id']}/convert-to-bill?bill_type=purchase", {})
    print("converted bill:", conv["bill"]["bill_number"], conv["bill"]["total_amount"])
    assert conv["bill"]["document_id"] == doc["id"]

    # Bill PDF
    _, bill_pdf, _ = call("GET", f"/api/bills/{sale['id']}/pdf")
    assert bill_pdf[:5] == b"%PDF-"

    # Excel exports
    for kind in ("bills", "expenses", "inventory", "payments", "contacts", "financial"):
        _, xlsx, h = call("GET", f"/api/export/{kind}")
        assert xlsx[:2] == b"PK", f"{kind} export is not xlsx"
        print("excel:", kind, len(xlsx), h.get("content-type"))

    # Sync snapshot
    _, snap, _ = call("GET", "/api/sync/snapshot")
    assert snap["data"]["bills"], snap.keys()

    # Backup create -> list -> restore -> download -> delete
    _, backup, _ = call("POST", "/api/backup/create", {})
    print("backup:", backup["filename"], backup["size"])
    _, backups, _ = call("GET", "/api/backup/list")
    assert any(b["filename"] == backup["filename"] for b in backups["items"])
    _, dl, _ = call("GET", f"/api/backup/{backup['filename']}/download")
    assert dl[:2] == b"PK"
    _, rest, _ = call("POST", f"/api/backup/{backup['filename']}/restore", {})
    assert rest["restored"] is True
    _, dash2, _ = call("GET", "/api/dashboard")
    assert dash2["stats"]["sales"] == 200
    call("DELETE", f"/api/backup/{backup['filename']}")

    print("ALL SMOKE TESTS PASSED")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("SMOKE TEST FAILED:", repr(exc))
        sys.exit(1)
