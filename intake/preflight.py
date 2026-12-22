"""Offline review of a local document. Never forwards a file or extracted content."""
import csv
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import wave
import zipfile
from pathlib import Path

LIMIT = 50000


def check(valid):
    if not valid:
        raise ValueError("withheld")


def run(args, timeout=20):
    p = subprocess.run(args, check=True, timeout=timeout, stdin=subprocess.DEVNULL,
                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    check(len(p.stdout) <= 300000)
    return p.stdout.decode("utf8").strip()


def table(rows):
    rows = iter(rows)
    headers = next(rows)
    check(0 < len(headers) <= 128 and all(h.strip() for h in headers))
    yield " | ".join(headers)
    for i, row in enumerate(rows):
        check(i < 2000 and len(row) == len(headers))
        for h, v in zip(headers, row):
            if v:
                yield h + ": " + v


def fields(obj, key="", depth=0):
    check(depth <= 16)
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from fields(v, (key + "." if key else "") + k, depth + 1)
    elif isinstance(obj, list):
        for v in obj:
            yield from fields(v, key, depth + 1)
    elif obj is not None:
        yield (key + ": " if key else "") + str(obj)


def unique(pairs):
    check(len(pairs) == len(dict(pairs)))
    return dict(pairs)


def office(path):
    from defusedxml import ElementTree as et
    with zipfile.ZipFile(path) as z:
        members = z.infolist()
        check(len(members) <= 400 and len(set(z.namelist())) == len(members))
        check(sum(i.file_size for i in members) <= 16_000_000)
        for i in members:
            name = i.filename.lower()
            check(not (i.flag_bits & 1 or name.endswith(".bin") or
                       any(s in name for s in ["/media/", "/embeddings/", "/externallinks/", "/activex/"])))
            if name.endswith(".rels"):
                check(not any(e.get("TargetMode") == "External" for e in et.fromstring(z.read(i))))
        if path.suffix.lower() == ".docx":
            check("word/document.xml" in z.namelist())
            for name in z.namelist():
                if not name.startswith("word/") or not name.endswith(".xml"):
                    continue
                root = et.fromstring(z.read(name))
                check(not root.findall(".//{*}instrText") and not root.findall(".//{*}altChunk"))
                for p in root.iterfind(".//{*}p"):
                    yield "".join(n.text or "" for n in p.iter() if n.tag.endswith(("}t", "}delText")))
        else:
            check("xl/workbook.xml" in z.namelist())
            strings = []
            if "xl/sharedStrings.xml" in z.namelist():
                shared = et.fromstring(z.read("xl/sharedStrings.xml"))
                strings = ["".join(s.itertext()) for s in shared]
            for name in z.namelist():
                if not re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name):
                    continue
                root = et.fromstring(z.read(name))
                check(not root.findall(".//{*}f"))
                rows = []
                for row in root.iterfind(".//{*}row"):
                    values = {}
                    for cell in row.findall("{*}c"):
                        column = re.fullmatch(r"([A-Z]{1,3})\d+", cell.attrib["r"])[1]
                        check(column not in values)
                        val = cell.findtext("{*}v", "")
                        if cell.get("t") == "s":
                            val = strings[int(val)]
                        elif cell.get("t") == "inlineStr":
                            val = "".join(cell.itertext())
                        values[column] = val
                    if values:
                        if not rows:
                            columns = list(values)
                        check(set(values) <= set(columns))
                        rows.append([values.get(c, "") for c in columns])
                if rows:
                    yield from table(rows)


def ocr(path):
    from PIL import Image
    with Image.open(path) as im:
        check(im.width * im.height <= 12_000_000 and getattr(im, "n_frames", 1) == 1)
        check(im.format in {"PNG", "JPEG"})
        im.verify()
    text = run(["tesseract", str(path), "stdout", "-l", os.getenv("OCR_LANG", "eng")])
    check(text)
    return text


def extract(path):
    ext = path.suffix.lower()
    if ext in {".docx", ".xlsx"}:
        yield from office(path)
    elif ext in {".png", ".jpg", ".jpeg"}:
        yield ocr(path)
    elif ext == ".pdf":
        info = run(["pdfinfo", str(path)])
        check(re.search(r"Encrypted:\s+no", info))
        pages = int(re.search(r"Pages:\s+(\d+)", info)[1])
        check(0 < pages <= 8)
        yield run(["pdftotext", "-enc", "UTF-8", str(path), "-"]).replace("\f", "\n")
        with tempfile.TemporaryDirectory() as folder:
            for i in range(1, pages + 1):
                prefix = str(Path(folder) / "page")
                run(["pdftoppm", "-f", str(i), "-l", str(i), "-singlefile",
                     "-scale-to", "2200", "-png", str(path), prefix])
                yield ocr(prefix + ".png")
    elif ext == ".wav":
        with wave.open(str(path), "rb") as w:
            check(w.getframerate() == 16000 and w.getsampwidth() == 2 and w.getnchannels() == 1)
            check(0 < w.getnframes() <= 16000 * 120)
            check(len(w.readframes(w.getnframes())) == 2*w.getnframes())
        model = Path(os.environ["WHISPER_MODEL"]).resolve(strict=True)
        check(model.is_file())
        from pywhispercpp.model import Model
        engine = Model(str(model), n_threads=2, print_progress=False, print_realtime=False)
        yield " ".join(segment.text for segment in engine.transcribe(str(path)))
    else:
        check(ext in {".json", ".csv", ".txt", ".md", ".py", ".js", ".ts", ".mjs", ".java", ".go", ".sql", ".env"})
        raw = path.read_text(encoding="utf-8-sig")
        check(len(raw) <= LIMIT)
        if ext == ".csv":
            yield from table(csv.reader(io.StringIO(raw), strict=True))
        elif ext == ".json":
            yield from fields(json.loads(raw, object_pairs_hook=unique))
        else:
            yield raw


def analyze(path, show=False):
    path = path.resolve(strict=True)
    check(path.is_file() and 0 < path.stat().st_size <= 8_000_000)
    values, total = [], 0
    for value in extract(path):
        total += len(value) + 1
        check(total <= LIMIT + 1)
        values.append(value)
    text = "\n".join(values)
    check(text.strip() and not re.search(r"[\x00-\x08\x0b-\x0c\x0e-\x1f]", text))
    spans = []
    if "NER_MODEL" in os.environ:
        import spacy
        model = Path(os.environ["NER_MODEL"]).resolve(strict=True)
        check(model.is_dir())
        nlp = spacy.load(model)
        check("ner" in nlp.pipe_names)
        offsets = [0]
        for c in text:
            offsets.append(offsets[-1] + (2 if ord(c) > 65535 else 1))
        for e in nlp(text).ents:
            if e.label_ in {"PERSON", "PER", "FAC", "GPE", "LOC", "ORG", "DATE"}:
                spans.append(dict(start=offsets[e.start_char], end=offsets[e.end_char]))
    data = json.dumps(dict(text=text, spans=spans, show=show)).encode()
    result = subprocess.run(["node", str(Path(__file__).with_name("filter.mjs"))],
                            timeout=8, check=True, input=data, capture_output=True)
    return json.loads(result.stdout)


if __name__ == "__main__":
    # Suppress parser diagnostics, paths and raw content even on native failures.
    if sys.argv[1:2] == ["--worker"]:
        try:
            print(json.dumps(analyze(Path(sys.argv[2]), sys.argv[3:] == ["--show-masked"])))
        except Exception:
            sys.exit(2)
    else:
        try:
            check(len(sys.argv) == 2 or (len(sys.argv) == 3 and sys.argv[2] == "--show-masked"))
            p = subprocess.run([sys.executable, __file__, "--worker", *sys.argv[1:]],
                               timeout=120, check=True, capture_output=True)
            report = json.loads(p.stdout)
            print(json.dumps(report))
            sys.exit(1 if report["decision"] == "blocked" else 0)
        except Exception:
            print('{"decision":"withheld"}')
            sys.exit(2)
