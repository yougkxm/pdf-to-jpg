#!/usr/bin/env python3
"""Builds sample/sample-2page.pdf: a small two-page letter-size PDF used by the
"Try a sample PDF" button and by the live conversion test. Pure stdlib, no deps."""
import os

W, H = 612, 792
pages = []

# ---------- page 1: text + rules ----------
p1 = []
p1.append("BT /F1 24 Tf 1 0 0 1 56 710 Tm (PDF to JPG - sample document) Tj ET")
p1.append("BT /F2 11 Tf 1 0 0 1 56 688 Tm (This file is served with the converter so you can try it before using your own PDF.) Tj ET")
p1.append("0.85 w 0.6 0.6 0.6 RG 56 676 m 556 676 l S")
y = 640
lines = [
    "Page 1 of 2 - text, rules and a filled box",
    "Free, local, no upload: everything on this page is rendered by your browser.",
    "Resolution presets: 72 / 150 / 300 / 600 DPI, then JPG or PNG.",
    "Page ranges: type 1-3,5 to export only some pages.",
    "The sample has two pages, so a 150 DPI run should give two images,",
    "1275 x 1650 px each (letter size) and a ZIP of both.",
]
for i, t in enumerate(lines):
    size = 13 if i == 0 else 11
    p1.append("BT /F1 %d Tf 1 0 0 1 56 %d Tm (%s) Tj ET" % (size, y, t))
    y -= 22
p1.append("0.16 0.41 0.77 rg 56 380 200 90 re f")
p1.append("BT /F1 14 Tf 1 1 1 rg 1 0 0 1 78 420 Tm (A filled box) Tj ET")
p1.append("0.9 0.95 1 rg 0.16 0.41 0.77 RG 1.5 w 56 340 500 24 re B")
p1.append("BT /F2 9 Tf 0.2 0.2 0.2 rg 1 0 0 1 64 348 Tm (If this box and both text sizes look sharp, the renderer is working.) Tj ET")
pages.append("\n".join(p1))

# ---------- page 2: table ----------
p2 = []
p2.append("BT /F1 20 Tf 1 0 0 1 56 710 Tm (Page 2 - a small table) Tj ET")
cols = [56, 200, 330, 440, 556]
headers = ["Item", "Quantity", "Unit price", "Amount"]
rows = [
    ["Paper (A4, 500 sheets)", "2", "6.50", "13.00"],
    ["Ink cartridge", "1", "24.00", "24.00"],
    ["Envelope", "10", "0.35", "3.50"],
    ["Postage", "3", "1.20", "3.60"],
]
top = 660
p2.append("0.94 0.96 0.99 rg %d %d %d 24 re f" % (cols[0], top, cols[4] - cols[0]))
for i, h in enumerate(headers):
    p2.append("BT /F1 10 Tf 1 0 0 1 %d %d Tm (%s) Tj ET" % (cols[i] + 6, top + 7, h))
y = top
for r in rows:
    y -= 26
    for i, cell in enumerate(r):
        x = cols[i] + 6 if i < 3 else cols[4] - 70
        p2.append("BT /F2 10 Tf 1 0 0 1 %d %d Tm (%s) Tj ET" % (x, y + 7, cell))
    p2.append("0.85 w 0.85 0.88 0.92 RG %d %d m %d %d l S" % (cols[0], y, cols[4], y))
p2.append("BT /F1 12 Tf 1 0 0 1 56 %d Tm (Total: 44.10) Tj ET" % (y - 30))
p2.append("BT /F2 9 Tf 0.35 0.35 0.35 rg 1 0 0 1 56 %d Tm (Sample data only - not a real invoice.) Tj ET" % (y - 56))
pages.append("\n".join(p2))


def esc(s):
    return s.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")


def stream(text):
    return text.encode("latin-1")


objs = []
objs.append(b"<< /Type /Catalog /Pages 2 0 R >>")
objs.append(None)  # pages, filled later
objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")

page_ids = []
for body in pages:
    data = stream(body)
    objs.append(b"<< /Length %d >>\nstream\n" % len(data) + data + b"\nendstream")
    content_id = len(objs)
    objs.append(
        ("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>" % (W, H, content_id)).encode()
    )
    page_ids.append(len(objs))

kids = " ".join("%d 0 R" % i for i in page_ids)
objs[1] = ("<< /Type /Pages /Count %d /Kids [%s] >>" % (len(page_ids), kids)).encode()

out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
offsets = []
for i, o in enumerate(objs, start=1):
    offsets.append(len(out))
    out += ("%d 0 obj\n" % i).encode() + o + b"\nendobj\n"
xref_at = len(out)
out += ("xref\n0 %d\n" % (len(objs) + 1)).encode()
out += b"0000000000 65535 f \n"
for off in offsets:
    out += ("%010d 00000 n \n" % off).encode()
out += ("trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref_at)).encode()

os.makedirs("sample", exist_ok=True)
with open("sample/sample-2page.pdf", "wb") as fh:
    fh.write(out)
print("wrote sample/sample-2page.pdf", len(out), "bytes")
