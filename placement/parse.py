"""Turn one blog post into structured facts.

Nothing here knows about other posts; combining posts happens in build.py.
"""
import html
import re
from dataclasses import dataclass, field

from bs4 import BeautifulSoup

# 23B9991 | 22D9994 | 21D079995 | 214109996 (older all-digit rolls)
ROLL = r"(?:(?:1[4-9]|2\d)[A-Z]\d{4}|(?:1[4-9]|2\d)[A-Z]\d{6}|(?:1[4-9]|2[0-6])[0-9]\d{6})"
ROLL_RE = re.compile(rf"(?<![A-Z0-9]){ROLL}(?![A-Z0-9])", re.I)
# A cell that was meant to be a roll number but is damaged: "2.04E+08", "23B99911"
BROKEN_ROLL_RE = re.compile(r"^\s*(\d\.\d+E\+\d+|\d{2}\s?[A-Z]\s?\d{3,7}[A-Z]?|\d{7,8})\s*$", re.I)

JOB_RE = re.compile(r"job\s*(?:codes?|roles?)\s*[:\-–]?\s*((?:\d+\s*(?:,|&|and|/)?\s*)+)\s*[:\-–)]*\s*(.*)", re.I)
# "CPI Cutoff: 7" counts; "Enter CGPA as 10" (a form-filling instruction) must not
CPI_RE = re.compile(r"(?:CPI|CGPA)\s*cut\s*-?\s*off\s*(?:for [^\n\d]{3,60}? is)?\s*[:\-–]*\s*(none|nil|no\b|\d{1,2}(?:\.\d+)?)", re.I)
DEADLINE_RE = re.compile(r"deadline\s*[:\-–]\s*(.{4,60})", re.I)
DAY_RE = re.compile(r"\bday\s*[-–]?\s*(\d{1,2})(?:\.(\d))?|^\s*(\d)\.(\d)\s+interim", re.I)


@dataclass
class Entry:
    """One student on one list."""
    roll: str            # "" when the source cell was unreadable
    name: str = ""
    stage: str = ""      # test | gd | assignment | interview | selected | listed
    status: str = ""     # shortlist | waitlist
    jobs: list = field(default_factory=list)
    raw: str = ""        # what stood in the roll cell, when roll == ""


# -------------------------------------------------------------------- text

def lines_of(content: str) -> list[dict]:
    """Flatten HTML to lines. Table rows keep their cells: {'cells': [...]}"""
    soup = BeautifulSoup(content, "html.parser")
    out = []
    buf = []

    def flush():
        for part in "".join(buf).split("\n"):
            part = re.sub(r"[\s\xa0]+", " ", part).strip()
            if part:
                out.append({"text": part})
        buf.clear()

    def walk(node):
        for el in node.children:
            if isinstance(el, str):
                buf.append(re.sub(r"\s+", " ", el))
            elif el.name == "tr":
                flush()
                cells = [re.sub(r"[\s\xa0]+", " ", c.get_text(" ")).strip() for c in el.find_all(["td", "th"])]
                if any(cells):
                    out.append({"cells": cells, "text": " | ".join(cells)})
            elif el.name == "br":
                buf.append("\n")
            elif el.name in ("p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "ul", "ol", "figure", "article", "section"):
                flush()
                walk(el)
                flush()
            elif el.name not in ("script", "style"):
                walk(el)

    walk(soup)
    flush()
    return out


# ------------------------------------------------------------- post type

def clean_title(title: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(title)).strip()


def kind_of(title: str, body: str) -> str:
    t = title.lower()
    if re.search(r"interims?\b|final selection", t):
        return "selection"
    if re.search(r"day \S+ compan|floor ?plan", t):
        return "schedule"
    if re.search(r"pre-?placement talk|\bppt\b", t):
        return "ppt"
    if re.search(r"walk[\s-]?ins?\b", t) and not re.search(r"shortlist|waitlist", t):
        return "walkin"
    if re.search(r"shortlist|shotlist|short list|waitlist", t):
        return "shortlist"
    if re.search(r"jafs?\b", t):
        return "jaf_update" if re.search(r"update|upadate|exten|deadline|correct", t) and not re.search(r"\bopen", t) else "jaf"
    if re.search(r"suit stall|preparatory|knowledge session|mock|orientation|core talks", t):
        return "notice"
    if re.search(r"\btest|assessment|assesment|assignment|case study|\boa\b", t):
        return "test"
    if re.search(r"\bgd\b|group (discussion|round)", t):
        return "gd"
    if re.search(r"interview|venue|round", t):
        return "interview"
    if re.search(r"walk[\s-]?ins? (are|is) open|\bjaf", body[:400], re.I):
        return "walkin" if re.search(r"walk", body[:400], re.I) else "jaf"
    return "notice"


def stage_in(text: str) -> str:
    """Which stage a heading or title talks about, '' if it does not say."""
    t = text.lower()
    if re.search(r"interview|walk[\s-]?in", t):
        return "interview"
    if re.search(r"\bgds?\b|group (discussion|round)", t):
        return "gd"
    if re.search(r"assignment|case study", t):
        return "assignment"
    if re.search(r"\btests?\b|assessment|assesment|\boa\b|seating|eligible|allocation", t):
        return "test"
    return ""


def status_in(text: str) -> str:
    t = text.lower()
    wait, short = bool(re.search(r"wait\s*-?list|wait list", t)), bool(re.search(r"short\s*-?list|shotlist|main list|selected candidates", t))
    if wait and not short:
        return "waitlist"
    if short and not wait:
        return "shortlist"
    return ""


# -------------------------------------------------------------- lists

HEADER_WORDS = re.compile(r"^(roll|name|s\.?\s*no|sr|student|candidate|full name|first name|no\.?$|#|email|e-mail|department|dept)", re.I)


def is_header(cells: list[str]) -> bool:
    filled = [c for c in cells if c]
    if {"shortlist", "waitlist"} <= {status_in(c) for c in filled if len(c) < 40}:
        return True  # the two lists side by side
    return bool(filled) and sum(bool(HEADER_WORDS.match(c)) for c in filled) >= max(1, len(filled) / 2) \
        and not any(ROLL_RE.search(c) for c in filled)


def name_like(c: str) -> bool:
    return bool(re.search(r"[A-Za-z]{2}", c)) and not re.search(r"\d|@|http|:", c) and len(c) < 60


def pick_name(cells: list[str], i: int, header: list[str] | None) -> str:
    """The name next to the roll in cell i: use the header if there is one,
    else the closest cell that looks like a name."""
    if header and len(header) == len(cells):
        named = [j for j, h in enumerate(header) if re.search(r"name", h, re.I) and name_like(cells[j])]
        if named:
            j = min(named, key=lambda j: abs(j - i))
            first = re.match(r"first", header[j], re.I)
            parts = [cells[j]]
            if first:
                parts += [cells[k] for k, h in enumerate(header) if re.match(r"(last|sur)", h, re.I) and name_like(cells[k])]
            return " ".join(parts)
    rest = ROLL_RE.sub("", cells[i]).strip(" -–|,.()")
    if name_like(rest):
        return rest
    for j in sorted(range(len(cells)), key=lambda j: (abs(j - i), j < i)):
        if j != i and name_like(cells[j]):
            return cells[j]
    return ""


def roster(rows: list[dict], stage: str, status: str) -> list[Entry]:
    """Walk the rows top to bottom. Headings change the current status / job /
    stage; every roll number below a heading belongs to it."""
    out: list[Entry] = []
    header, jobs, skip = None, [], False
    cur_stage, cur_status = stage, status
    last_was_student = False
    jobs_used = False  # has a student been listed since the last job line?
    for row in rows:
        cells = row.get("cells") or [row["text"]]
        rolls = [(i, m.group().upper()) for i, c in enumerate(cells) for m in ROLL_RE.finditer(c)]
        is_table = len(cells) > 1
        # a roll number in a sentence is an example or a remark, not a list entry
        if rolls and not is_table and len(ROLL_RE.sub("", cells[0])) > 70 and len(rolls) < 3:
            continue
        if rolls:
            last_was_student = jobs_used = True
            if skip:
                continue
            for i, roll in rolls:
                st = cur_status
                if header and len(header) == len(cells):  # "Shortlist" / "Waitlist" side by side
                    st = status_in(header[i]) or st
                st = next((status_in(c) for j, c in enumerate(cells) if j != i and len(c) < 25 and status_in(c)), st)
                many = sum(1 for j, _ in rolls if j == i) > 1
                out.append(Entry(roll, "" if many else pick_name(cells, i, header), cur_stage, st, list(jobs)))
            continue
        if is_table and is_header(cells):
            header = cells
            continue
        if is_table and header:
            col = next((i for i, h in enumerate(header) if re.search(r"roll", h, re.I)), None)
            if col is not None and col < len(cells) and BROKEN_ROLL_RE.match(cells[col]):
                out.append(Entry("", pick_name(cells, col, header), cur_stage, cur_status, list(jobs), raw=cells[col]))
                continue
        text = row["text"]
        if len(text) > 160:
            continue
        skip = bool(re.match(r"examples?\b|e\.g", text, re.I))
        found = job_in(text)
        if found:
            # consecutive job lines accumulate; one after a list starts afresh,
            # even with a remark or a "Shortlist" heading in between
            jobs = [found] if jobs_used else [j for j in jobs if j[0] != found[0]] + [found]
            if last_was_student:
                cur_status = status  # a new role starts again with its shortlist
            header = None
            last_was_student = jobs_used = False
        if status_in(text):
            cur_status = status_in(text)
            header, last_was_student = None, False
        if stage_in(text) and status_in(text):
            cur_stage = stage_in(text)
    return out


def job_in(text: str) -> tuple[str, str] | None:
    """('2', 'Business Analyst') from 'Job Code 2: Business Analyst'."""
    m = JOB_RE.search(text)
    if not m:
        return None
    code = ", ".join(re.findall(r"\d+", m.group(1)))
    role = re.split(r"\s*(?:\b(?:CPI|CGPA|Deadline|Venue|Date|Location)\b\s*[:\-–]|\|)", m.group(2), flags=re.I)[0]
    role = role.strip(" :-–|,.")
    if role.count("(") != role.count(")"):  # half of a "(Job Code 2: Scientist)" wrapper
        role = role.strip("() ")
    if len(role) > 110 or status_in(role) or re.search(r"\b(will|are|is|has|have|students?)\b", role, re.I):
        role = ""
    return code, role


# --------------------------------------------------------- JAF details

def jobs_in(rows: list[dict]) -> list[tuple[str, str]]:
    jobs = []
    for r in rows:
        j = job_in(r["text"])
        if j and j not in jobs:
            jobs.append(j)
        elif not j:
            m = re.match(r"\s*(?:job\s*)?(?:profile|role|designation|position)\s*[:\-–]\s*(.{3,110})$", r["text"], re.I)
            if m and ("", m.group(1).strip()) not in jobs:
                jobs.append(("", m.group(1).strip()))
    return jobs


def cpi_in(text: str) -> str:
    """The cutoff as a number, 'None' when the post says there is none, '' if not mentioned."""
    found = []
    for m in CPI_RE.finditer(text):
        v = m.group(1).lower()
        if v[0] == "n" or float(v) == 0:
            found.append("None")
        elif 0 < float(v) <= 10:
            found.append(f"{float(v):g}")
    found = list(dict.fromkeys(found))
    return " / ".join(found)


def deadline_in(text: str) -> str:
    m = DEADLINE_RE.search(text)
    return m.group(1).strip(" .") if m else ""


def day_in(title: str) -> str:
    """'2.1' from 'Day 2.1 Interim Selections', '7' from 'Floor Plan | Day 7'."""
    m = DAY_RE.search(title)
    if not m:
        return ""
    d, s = m.group(1) or m.group(3), m.group(2) or m.group(4)
    return f"{d}.{s}" if s else d
