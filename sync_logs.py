#!/usr/bin/env python3
"""Download the tutors' live class logs from Google Drive into logs/.

    python3 sync_logs.py            # every subject in sources.json that has a drive_id
    python3 sync_logs.py --check    # exit 1 if any download failed (used by CI)

The files are the Payment_<Subject>.xlsx workbooks the tutors fill in after each class
(shared 'anyone with the link can view'). A download that is not a valid workbook with a
'Class Log' sheet is discarded and the previous copy in logs/ is kept, so a Drive hiccup
never breaks the site. Standard library only, apart from openpyxl for the validity check.
"""
import sys, os, json, argparse, urllib.request, tempfile, shutil, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
URL = "https://drive.google.com/uc?export=download&id={id}"


def fetch(file_id, timeout=60):
    req = urllib.request.Request(URL.format(id=file_id), headers={"User-Agent": "chauanh-progress-sync/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def valid_workbook(data):
    if data[:2] != b"PK":
        return False, "not a zip/xlsx (got %r…)" % data[:40]
    try:
        with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as f:
            f.write(data); tmp = f.name
        with zipfile.ZipFile(tmp) as z:
            names = z.namelist()
        if "xl/workbook.xml" not in names:
            return False, "zip without xl/workbook.xml"
        try:
            import openpyxl
            wb = openpyxl.load_workbook(tmp, read_only=True)
            if "Class Log" not in wb.sheetnames:
                return False, "no 'Class Log' sheet (sheets: %s)" % wb.sheetnames
        except ImportError:
            pass
        return True, "ok"
    finally:
        try: os.unlink(tmp)
        except Exception: pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sources", default=os.path.join(HERE, "sources.json"))
    ap.add_argument("--check", action="store_true", help="exit 1 if any subject failed to sync")
    args = ap.parse_args()
    cfg = json.load(open(args.sources, encoding="utf-8"))
    failed = []
    for sub, sc in cfg["subjects"].items():
        fid = sc.get("drive_id")
        if not fid:
            continue
        dest = os.path.join(HERE, sc["log"])
        try:
            data = fetch(fid)
            ok, why = valid_workbook(data)
            if not ok:
                raise ValueError(why)
            old = open(dest, "rb").read() if os.path.exists(dest) else b""
            if old == data:
                print(f"{sub}: unchanged ({len(data)} bytes)")
                continue
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(data)
            print(f"{sub}: updated {sc['log']} ({len(data)} bytes)")
        except Exception as e:  # keep the previous copy
            failed.append(sub)
            print(f"WARNING: {sub}: could not sync from Drive ({e}); keeping {sc['log']}")
    if args.check and failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
