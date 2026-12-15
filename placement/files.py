"""Download the lists that posts link to on bighome.iitb.ac.in, and read their rows.

Many shortlists are not in the post itself but in a linked .xlsx/.pdf on a
public share. Each is downloaded once into data/files/<share-token>.<ext>.
"""
import json
import re
import time
from urllib.parse import unquote

import requests

from .session import DATA, USER_AGENT

FILES = DATA / "files"
INDEX = FILES / "index.json"
SHARE_RE = re.compile(r"https://bighome\.iitb\.ac\.in/index\.php/s/([A-Za-z0-9]{8,32})")
MAX_BYTES = 20 * 1024 * 1024


def load_index() -> dict[str, dict]:
    return json.loads(INDEX.read_text()) if INDEX.exists() else {}


def tokens_in(html: str) -> list[str]:
    """Share tokens linked from a post, in order, without repeats."""
    return list(dict.fromkeys(SHARE_RE.findall(html)))


def sync_files(posts: list[dict], delay: float = 0.4, log=print) -> dict:
    """Download every linked share we do not have yet."""
    FILES.mkdir(mode=0o700, parents=True, exist_ok=True)
    index = load_index()
    wanted = dict.fromkeys(t for p in posts for t in tokens_in(p["content"]))
    todo = [t for t in wanted if index.get(t, {}).get("status") != "ok"]
    s = requests.Session()  # public links: the login cookies are not sent
    s.headers["User-Agent"] = USER_AGENT
    ok = failed = 0
    for t in todo:
        entry = {"status": "error", "name": "", "ext": ""}
        try:
            r = s.get(f"https://bighome.iitb.ac.in/index.php/s/{t}/download", timeout=40, stream=True)
            name = re.search(r"filename\*=UTF-8''([^;]+)", r.headers.get("content-disposition", ""))
            if r.ok and name:
                body = r.raw.read(MAX_BYTES + 1, decode_content=True)
                if len(body) > MAX_BYTES:
                    entry["status"] = "too large"
                else:
                    entry["name"] = unquote(name.group(1))
                    ext = re.search(r"\.([A-Za-z0-9]{1,5})$", entry["name"])
                    entry["ext"] = ext.group(1).lower() if ext else "bin"
                    (FILES / f"{t}.{entry['ext']}").write_bytes(body)
                    entry["status"] = "ok"
            else:
                entry["status"] = f"HTTP {r.status_code}"
        except requests.RequestException as e:
            entry["status"] = type(e).__name__
        ok, failed = ok + (entry["status"] == "ok"), failed + (entry["status"] != "ok")
        index[t] = entry
        INDEX.write_text(json.dumps(index, indent=1))
        time.sleep(delay)
    log(f"linked files: {ok} downloaded, {failed} failed, {len(wanted)} in total")
    return {"downloaded": ok, "failed": failed, "total": len(wanted)}


def read_rows(token: str, entry: dict) -> list[list[str]] | None:
    """Every row of the file as text cells; None if it is not a list we can read."""
    path = FILES / f"{token}.{entry['ext']}"
    if entry["ext"] in ("xlsx", "xlsm"):
        import openpyxl
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        rows = []
        for ws in wb.worksheets:
            rows.append([f"[sheet] {ws.title}"])
            for row in ws.iter_rows(values_only=True):
                cells = [cell_text(c) for c in row]
                if any(cells):
                    rows.append(cells)
        return rows
    if entry["ext"] == "pdf":
        import pdfplumber
        rows = []
        with pdfplumber.open(path) as pdf:
            for page in pdf.pages:
                tables = page.extract_tables()
                for table in tables:
                    rows += [[(c or "").replace("\n", " ").strip() for c in row] for row in table]
                if not tables:
                    rows += [[line] for line in (page.extract_text() or "").split("\n")]
        return rows
    if entry["ext"] == "csv":
        import csv
        with path.open(encoding="utf-8-sig", errors="replace", newline="") as f:
            return [row for row in csv.reader(f)]
    return None


def cell_text(c) -> str:
    if c is None:
        return ""
    if isinstance(c, float) and c.is_integer():
        return str(int(c))
    return str(c).strip()


if __name__ == "__main__":
    from .fetch import load_raw
    print(sync_files(list(load_raw().values())))
