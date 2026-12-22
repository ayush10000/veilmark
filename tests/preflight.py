import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

scanner = Path(__file__).resolve().parents[1] / "intake" / "preflight.py"


def test(path, decision, raw=None, model=False):
    if raw:
        path.write_text(raw, encoding="utf8")
    p = subprocess.run([sys.executable, str(scanner), str(path)], capture_output=True)
    assert p.returncode == {"masked": 0, "blocked": 1, "withheld": 2, "unchanged": 0}[decision], path.suffix
    report = json.loads(p.stdout)
    assert report["decision"] == decision and not p.stderr and "text" not in report, path.suffix
    if model:
        assert report["modelSpans"] > 0
    print("Verified", path.suffix, decision)


with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    test(root/"nested.json", "masked", '{"data":[{"email":"synthetic@example.org"}]}')
    test(root/"dup.json", "withheld", '{"nested":1,"nested":2}')
    test(root/"a.csv", "masked", "Employee ID,Name\nEMP-001,Ravi Sen")
    test(root/"b.csv", "withheld", "ID,Name\nOne,Two,Three")
    test(root/"app.py", "blocked", 'client_secret = "dummy-fixture"')
    test(root/"raw.exe", "withheld", "no")
    test(root/"bad.pdf", "withheld", "invalid")
    with zipfile.ZipFile(root/"a.docx", "w") as z:
        z.writestr("word/document.xml", '<doc xmlns="urn:demo"><p><t>user@</t><t>example.org</t></p></doc>')
    test(root/"a.docx", "masked")
    with zipfile.ZipFile(root/"b.docx","w") as z:
        z.writestr("word/embeddings/file.bin", "embedded")
    test(root/"b.docx", "withheld")
    with zipfile.ZipFile(root/"a.xlsx","w") as z:
        z.writestr("xl/workbook.xml","<root/>")
        z.writestr("xl/worksheets/sheet1.xml", '<s xmlns="urn:demo"><row><c r="A1"><v>Phone</v></c></row><row><c r="A2"><v>9876543210</v></c></row></s>')
    test(root/"a.xlsx", "masked")
    if "--full" in sys.argv:
        from PIL import Image, ImageDraw, ImageFont
        from docx import Document
        from openpyxl import Workbook
        doc = Document()
        doc.add_paragraph("Email: synthetic@example.org")
        doc.save(root/"word.docx")
        test(root/"word.docx","masked")
        wb = Workbook()
        wb.active.append(["Employee ID"])
        wb.active.append(["AB123"])
        wb.save(root/"excel.xlsx")
        test(root/"excel.xlsx", "masked")
        wb.active["A2"] = "=1+1"
        wb.save(root/"formula.xlsx")
        test(root/"formula.xlsx", "withheld")
        im = Image.new("RGB", (1050, 260), "white")
        font = ImageFont.truetype("DejaVuSans.ttf", 66)
        ImageDraw.Draw(im).text((80, 70), "OTP: 123456", fill="black", font=font)
        for ext in ("png","pdf"):
            im.save(root/("image."+ext))
            test(root/("image."+ext), "blocked")
        subprocess.run(["espeak-ng","-s","125","-w",str(root/"source.wav"),
                        "Hello, the verification password is testing today."],check=True)
        subprocess.run(["ffmpeg","-loglevel","error","-i",str(root/"source.wav"),"-ar","16000","-ac","1",str(root/"sample.wav")],check=True)
        test(root/"sample.wav", "blocked")
        os.environ["NER_MODEL"] = os.environ["TEST_NER_MODEL"]
        test(root/"novel.txt", "masked", "Barack Obama visited London yesterday.", model=True)
