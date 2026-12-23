"""What a sync changed, by comparing the dataset before it with the one after.

Both datasets are built by the current code, so an improved parser never shows
up as news from the blog.
"""
import json
from collections import defaultdict
from datetime import datetime

from .session import DATA, write_private

CHANGES = DATA / "changes.json"
FACTS = ("days", "deadline", "cpi")


def list_members(data: dict) -> dict[tuple, set]:
    """(company, stage, status) -> rolls on that list."""
    out = defaultdict(set)
    for roll, s in data["students"].items():
        for e in s["events"]:
            out[e["company"], e["stage"], e["status"]].add(roll)
    return out


def selections(data: dict) -> set[tuple]:
    return {(roll, x["day"]) for roll, s in data["students"].items() for x in s["selected"]}


def diff(old: dict, new: dict) -> dict:
    a, b = ({p["id"]: p for p in d["posts"]} for d in (old, new))
    la, lb = list_members(old), list_members(new)
    sa, sb = selections(old), selections(new)
    still = {r for r, _ in sb}
    lists = []
    for key in sorted(la.keys() | lb.keys()):
        before, after = la.get(key, set()), lb.get(key, set())
        if before != after:
            lists.append({"company": key[0], "stage": key[1], "status": key[2], "new": not before,
                          "added": sorted(after - before), "removed": sorted(before - after)})
    facts = [{"company": k, "fact": f, "before": old["companies"][k][f], "after": c[f]}
             for k, c in new["companies"].items() if k in old["companies"]
             for f in FACTS if old["companies"][k][f] != c[f]]
    return {
        "posts_new": [i for i in b if i not in a],
        "posts_edited": [i for i in b if i in a and (a[i]["title"], a[i]["text"]) != (b[i]["title"], b[i]["text"])],
        "posts_removed": [{"title": p["title"], "date": p["date"]} for i, p in a.items() if i not in b],
        "selected": [{"roll": r, "day": d} for r, d in sorted(sb - sa)],
        "unselected": [{"roll": r, "day": d} for r, d in sorted(sa - sb) if r not in still],
        "companies_new": [k for k in new["companies"] if k not in old["companies"]],
        "lists": lists, "facts": facts}


def save(old: dict, new: dict) -> bool:
    """Remember the changes, unless there are none: then the last ones stay."""
    d = diff(old, new)
    if not any(d.values()):
        return False
    d["found"] = datetime.now().isoformat(timespec="seconds")
    d["since"] = max((p["date"] for p in old["posts"]), default="")
    write_private(CHANGES, json.dumps(d, ensure_ascii=False))
    return True
