"""Combine all posts and linked lists into one dataset: data/derived.json.

What the blog states is kept apart from what is worked out here:
  - selected / day      stated by the "Interim/Final Selections" posts
  - likely companies    worked out (the blog never says who hired whom)
"""
import json
import re
from collections import Counter, defaultdict
from datetime import datetime

from .companies import DISPLAY, display_name, keys_for
from .fetch import load_raw
from .files import FILES, have, load_index, path_of, read_rows, tokens_in
from .parse import (ROLL_RE, clean_title, cpi_in, day_in, deadline_in, job_in, jobs_in, kind_of,
                    lines_of, roster, stage_in, status_in)
from .session import DATA, write_private

DERIVED = DATA / "derived.json"
LIST_KINDS = {"shortlist", "test", "gd", "interview"}
STAGES = ["listed", "test", "assignment", "gd", "interview"]  # earliest to latest


def cached_rows(token: str, entry: dict) -> list | None:
    """read_rows(), remembered on disk because PDFs are slow to parse. The memory
    is dropped when it is damaged or older than the file it came from."""
    path = FILES / f"{token}.rows.json"
    if path.exists() and path.stat().st_mtime >= path_of(token, entry).stat().st_mtime:
        try:
            return json.loads(path.read_text())
        except ValueError:
            pass
    try:
        rows = read_rows(token, entry)
    except Exception:  # a damaged or unusual file must not stop the build
        rows = None
    write_private(path, json.dumps(rows, ensure_ascii=False))
    return rows


def programme(roll: str) -> str:
    """Programme, judged from the roll number's format (not from the blog)."""
    if roll[2].isdigit():
        return {"0": "B.Tech / DD", "3": "Master's", "4": "PhD"}.get(roll[2], "Other")
    if len(roll) == 9:
        return "B.Tech / DD"
    return {"B": "B.Tech / DD", "M": "Master's", "N": "M.Sc", "D": "PhD"}.get(roll[2], "Other")


def norm_name(n: str) -> str:
    return re.sub(r"[^a-z]+", " ", n.lower()).strip()


def title_and_rows(post: dict) -> tuple[str, list[dict]]:
    rows = lines_of(post["content"])
    title = clean_title(post["title"])
    if not title and rows:  # a few posts carry their title in the first line
        title = rows[0]["text"][:120]
    return title, rows


def resolve_companies(titles: dict[int, str]) -> tuple[dict[int, list[str]], dict[str, Counter]]:
    """Post id -> company keys, plus the spellings seen for each key."""
    found, names = {}, defaultdict(Counter)
    heads = {pid: t.split("|") for pid, t in titles.items() if "|" in t}
    for pid, parts in heads.items():
        found[pid] = keys_for(parts[0])
        if len(found[pid]) == 1:
            names[found[pid][0]][parts[0].strip()] += 1
    # "Floor Plan | KeshavSoft": the second part counts only if it is a known company
    for pid, parts in heads.items():
        if not found[pid]:
            found[pid] = [k for k in keys_for(parts[1]) if k in names]
    # titles without "|": accept only if they start with a company known from others
    known = sorted(names, key=len, reverse=True)
    for pid, t in titles.items():
        if pid in found:
            continue
        key = " ".join(keys_for(re.split(r"\s[–-]\s|[:\[]", t)[0]))
        hit = next((k for k in known if key == k or key.startswith(k + " ")), None)
        found[pid] = [hit] if hit else []
    return found, names


def schedule_of(title: str, rows: list[dict]) -> list[tuple[str, str]]:
    """(day, company heading) pairs from 'Day N Companies' and floor plans."""
    day, out, col = day_in(title), [], 0
    for i, r in enumerate(rows):
        cells = r.get("cells")
        if cells:
            head = next((j for j, c in enumerate(cells) if re.match(r"(name|compan)", c, re.I)), None)
            if head is not None:
                col = head  # "Company | Rooms", but also "Floor | Companies"
            elif day and col < len(cells) and cells[col]:
                # a floor can hold several companies: "Virtusa, Nine InspireX"
                out += [(day, c.strip()) for c in (cells[col].split(",") if col else [cells[col]])]
        elif re.match(r"day\s*\d", r["text"], re.I):
            day = day_in(r["text"]) or day
        elif day and not job_in(r["text"]) and i + 1 < len(rows) and job_in(rows[i + 1]["text"]):
            out.append((day, r["text"]))
    return out


def joint_jafs(rows: list[dict]) -> list[tuple[str, list[dict]]]:
    """Split a 'JAFs Opening Announcement' into (company heading, its job lines)."""
    out = []
    for r in rows:
        t = r["text"]
        if re.match(r"(deadline|note|link)\b", t, re.I) or re.search(r"following|\b(is|are) (now )?open", t, re.I):
            continue
        if job_in(t):
            if out:
                out[-1][1].append(r)
        elif len(t) < 90:
            out.append((t, []))
    return out


def same_day(a: str, b: str) -> bool:
    """'1' covers '1.1' and '1.2'."""
    return a == b or a.startswith(b + ".") or b.startswith(a + ".")


def days_to_show(selected: set[str], scheduled: set[str]) -> list[str]:
    """Days with results, plus scheduled days still waiting for them. Slots
    1.1 and 1.2 are left out when the results were posted for Day 1 as a whole."""
    waiting = {d for d in scheduled if not any(same_day(d, x) for x in selected)}
    return sorted(selected | waiting, key=day_order)


def build(raw: dict | None = None, index: dict | None = None, save: bool = True) -> dict:
    """The dataset for the saved posts and files, or for the ones given."""
    raw = sorted((load_raw() if raw is None else raw).values(), key=lambda p: (p["date"], p["id"]))
    index = load_index() if index is None else index
    parsed = {p["id"]: title_and_rows(p) for p in raw}
    companies_of, names = resolve_companies({i: t for i, (t, _) in parsed.items()})
    issues, posts = [], []
    events = []       # (post, entry, source)
    selections = []   # dicts, in posting order
    retracted = []    # (post, roll)
    schedule = defaultdict(set)
    comp = defaultdict(lambda: {"jobs": [], "cpi": "", "jaf": "", "deadline": ""})

    # once interviews are running, an unlabelled "Extended Shortlist" is for interviews
    season = min((p["date"] for p in raw if re.match(r"day 1 compan", parsed[p["id"]][0], re.I)), default="")

    for p in raw:
        pid = p["id"]
        title, rows = parsed[pid]
        text = "\n".join(r["text"] for r in rows)
        kind, cos = kind_of(title, text), companies_of.get(pid, [])
        day = day_in(title) if kind in ("selection", "schedule") else ""
        posts.append({"id": pid, "date": p["date"], "title": title, "kind": kind,
                      "companies": cos, "day": day, "link": p["link"], "text": text})

        if kind == "selection":
            entries = roster(rows, "selected", "")
            if re.search(r"should not be considered|disregard", text, re.I):
                if re.search(r"\b(instead|replace|rather)", text, re.I):  # which roll is the wrong one?
                    issues.append({"post": pid, "kind": "unclear correction", "text":
                                   "This correction names a replacement, so nobody was removed or added. Read the post."})
                else:
                    retracted += [(p, m.group().upper()) for m in ROLL_RE.finditer(text)]
                continue
            if not entries:
                issues.append({"post": pid, "kind": "empty selection", "text":
                               "No roll numbers could be read from this selection post" +
                               (", which links to a file." if tokens_in(p["content"]) else ".")})
            # "Correction | Day 6": same people as an earlier list filed under the wrong day
            if "correction" in title.lower():
                mine = {e.roll for e in entries}
                for s in selections:
                    if {e.roll for e in s["entries"]} == mine and s["day"] != day:
                        issues.append({"post": pid, "kind": "corrected", "text":
                                       f"Day {s['day']} list of {len(mine)} students was re-posted as Day {day}; the Day {day} version is used."})
                        s["void"] = True
            selections.append({"post": p, "day": day, "entries": entries,
                               "final": "final" in title.lower()})
            continue

        if kind == "schedule":
            for d, heading in schedule_of(title, rows):
                for k in keys_for(heading):
                    if k not in names:  # same company under a longer or shorter name?
                        k = next((n for n in names if k.startswith(n + " ") or n.startswith(k + " ")), k)
                    schedule[k].add(d)
                    if k not in names:
                        names[k][heading] += 1
            continue

        if kind in ("jaf", "jaf_update", "walkin") and len(cos) == 1:
            c = comp[cos[0]]
            for j in jobs_in(rows):
                if j[1] and not any(j[1].lower() == x[1].lower() for x in c["jobs"]):
                    c["jobs"].append(j)
            c["cpi"] = cpi_in(text) or c["cpi"]      # the latest post wins
            c["deadline"] = deadline_in(text) or c["deadline"]
            if kind == "jaf" and not c["jaf"]:
                c["jaf"] = p["date"]
            continue

        if kind == "jaf" and not cos:
            for heading, body in joint_jafs(rows):
                for k in keys_for(heading):
                    names[k][heading] += 1
                    posts[-1]["companies"].append(k)
                    c = comp[k]
                    c["jobs"] += [j for j in jobs_in(body) if j[1] and j not in c["jobs"]]
                    c["jaf"] = c["jaf"] or p["date"]
            continue

        if kind not in LIST_KINDS or not cos:
            continue
        # the title names the stage; a bare "Extended Shortlist" is settled by the body
        head = title.split("|", 1)[-1]
        stage = stage_in(head) or stage_in(text) or ("interview" if season and p["date"] >= season else "listed")
        status = status_in(head) or "shortlist"
        events += [(p, e, "post") for e in roster(rows, stage, status)]
        for t in tokens_in(p["content"]):
            entry = index.get(t)
            if not have(t, entry):
                issues.append({"post": pid, "kind": "missing file", "text":
                               f"A linked file could not be downloaded ({entry['status'] if entry and entry['status'] != 'ok' else 'not fetched yet'})."})
                continue
            frows = cached_rows(t, entry)
            got = roster([{"cells": r, "text": " | ".join(x for x in r if x)} for r in frows or []],
                         stage_in(entry["name"]) or stage, status_in(entry["name"]) or status)
            events += [(p, e, "file") for e in got]
            if not got and re.search(r"short|wait|list|seat|venue|eligible|round", entry["name"], re.I):
                issues.append({"post": pid, "kind": "unreadable file", "text":
                               f"No roll numbers could be read from “{entry['name']}” (probably a scanned image, or names only)."})

    # ---- names: most frequent spelling, trusting lists in posts over PDF text
    votes = defaultdict(Counter)
    for s in selections:
        for e in s["entries"]:
            if e.roll and e.name:
                votes[e.roll][e.name] += 5
    for _, e, src in events:
        if e.roll and e.name:
            votes[e.roll][e.name] += 3 if src == "post" else 1
    by_name = defaultdict(set)
    for roll, v in votes.items():
        for n in v:
            by_name[norm_name(n)].add(roll)

    def settle(e, pid) -> str:
        """Roll for an entry whose roll cell was damaged, if its name is unique."""
        if e.roll:
            return e.roll
        match = by_name.get(norm_name(e.name), set())
        roll = next(iter(match)) if len(match) == 1 else ""
        issues.append({"post": pid, "kind": "damaged roll", "text":
                       f"Roll number shown as “{e.raw}” for {e.name or 'unknown'}: " +
                       (f"matched by name to {roll}." if roll else "could not be matched, so this entry is left out.")})
        return roll

    students = defaultdict(lambda: {"events": [], "selected": []})
    dead = {}
    for p, roll in retracted:
        dead[roll] = p
        issues.append({"post": p["id"], "kind": "retracted", "text":
                       f"{roll} was removed from the selections by a correction post."})
    for s in selections:
        if s.get("void"):
            continue
        for e in s["entries"]:
            roll = settle(e, s["post"]["id"])
            if not roll or (roll in dead and s["post"]["date"] < dead[roll]["date"]):
                continue
            sel = students[roll]["selected"]
            entry = {"day": s["day"], "post": s["post"]["id"], "date": s["post"]["date"], "final": s["final"]}
            i = next((i for i, x in enumerate(sel) if x["day"] == s["day"]), None)
            if i is None:
                sel.append(entry)
            elif entry["final"] and not sel[i]["final"]:  # a final list is better evidence than an interim one
                sel[i] = entry

    for s in students.values():  # a Day 2 result can be posted before a Day 1 one
        s["selected"].sort(key=lambda x: day_order(x["day"]))
        if any(x["day"] for x in s["selected"]):  # a list without a day adds nothing to one with a day
            s["selected"] = [x for x in s["selected"] if x["day"]]

    seen = set()
    for p, e, _ in events:
        roll = settle(e, p["id"])
        if not roll:
            continue
        for c in companies_of[p["id"]]:
            k = (roll, c, e.stage, e.status, tuple(j[0] for j in e.jobs))
            if k in seen:
                continue
            seen.add(k)
            students[roll]["events"].append({
                "company": c, "stage": e.stage, "status": e.status, "post": p["id"], "date": p["date"],
                "jobs": [f"{a}: {b}" if b and a else a or b for a, b in e.jobs]})

    # companies never named in a day list or floor plan: use the days on which
    # their interview lists were posted (Day N is N December), give or take one
    guessed = defaultdict(set)
    for p, e, _ in events:
        if e.stage == "interview" and season and p["date"] >= season:
            for c in companies_of[p["id"]]:
                if c not in schedule:
                    n = datetime.fromisoformat(p["date"]).day
                    guessed[c] |= {str(d) for d in (n - 1, n, n + 1) if d > 0}

    interview_days = {**guessed, **schedule}
    out_students = {}
    for roll, s in students.items():
        interviews = [e for e in s["events"] if e["stage"] == "interview"]
        out_students[roll] = {
            "name": votes[roll].most_common(1)[0][0] if votes[roll] else "",
            "programme": programme(roll), "year": "20" + roll[:2],
            "events": s["events"], "selected": s["selected"],
            "stage": max((e["stage"] for e in s["events"]), key=STAGES.index, default=""),
            "likely": likely(s["selected"], interviews, interview_days),
        }

    posts_of, sets_of = defaultdict(list), defaultdict(lambda: defaultdict(set))
    only, possible = Counter(), Counter()
    for p in posts:
        for k in dict.fromkeys(p["companies"]):
            posts_of[k].append(p)
    for roll, s in out_students.items():
        for e in s["events"]:
            sets_of[e["company"]][e["stage"], e["status"]].add(roll)
        possible.update(s["likely"])
        if len(s["likely"]) == 1:
            only.update(s["likely"])

    out_companies = {}
    for key in set(names) | {c for cs in companies_of.values() for c in cs}:
        cps, sets = posts_of[key], sets_of[key]
        days = sorted(schedule.get(key, ()), key=day_order)
        if not cps and not days:
            continue
        short, wait = sets["interview", "shortlist"], sets["interview", "waitlist"]
        c = comp[key]
        out_companies[key] = {
            "name": DISPLAY.get(key) or (display_name(names[key]) if names[key] else key.title()),
            "variants": sorted(names[key]), "days": days,
            "jobs": [{"code": a, "role": b} for a, b in c["jobs"]],
            "cpi": c["cpi"], "jaf": c["jaf"], "deadline": c["deadline"],
            "posts": len(cps), "first": cps[0]["date"] if cps else "", "last": cps[-1]["date"] if cps else "",
            "test": len(sets["test", "shortlist"]), "gd": len(sets["gd", "shortlist"]),
            "interview": len(short), "waitlist": len(wait),
            "both": len(short & wait),  # e.g. shortlisted for one role, waitlisted for another
            "likely_only": only[key],
            "likely_any": possible[key],
        }

    all_days = days_to_show({d["day"] for s in out_students.values() for d in s["selected"]},
                            {d for c in out_companies.values() for d in c["days"]})
    days = [{"day": d,
             "selected": sorted(r for r, s in out_students.items() if any(x["day"] == d for x in s["selected"])),
             "first": sum(s["selected"][0]["day"] == d for s in out_students.values() if s["selected"]),
             "companies": sorted((k for k in out_companies if any(same_day(d, x) for x in out_companies[k]["days"])),
                                 key=lambda k: out_companies[k]["name"].lower())} for d in all_days]
    data = {"built": datetime.now().isoformat(timespec="seconds"), "posts": posts,
            "companies": out_companies, "students": out_students, "days": days, "issues": issues}
    if save:
        write_private(DERIVED, json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    return data


def day_order(d: str) -> tuple:
    return tuple(int(x) for x in d.split(".")) if d else (99,)


def likely(selected: list[dict], interviews: list[dict], schedule: dict) -> list[str]:
    """Companies that could have made the offer: they interviewed on a day the
    student was selected for AND had the student on an interview list.
    Shortlists are preferred; waitlists are used only if no shortlist fits."""
    if not selected:
        return []
    for status in ("shortlist", "waitlist"):
        hits = {e["company"] for e in interviews if e["status"] == status
                and any(same_day(x["day"], d) for x in selected for d in schedule.get(e["company"], ()))}
        if hits:
            return sorted(hits)
    return []


if __name__ == "__main__":
    d = build()
    st = d["students"].values()
    print(f"{len(d['posts'])} posts, {len(d['companies'])} companies, {len(d['students'])} students, "
          f"{sum(bool(s['selected']) for s in st)} selected, {len(d['issues'])} data notes")
