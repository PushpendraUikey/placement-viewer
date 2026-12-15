"""Download blog posts through the WordPress REST API into data/posts.json.

The raw posts are kept untouched; everything the site shows is derived from
this file, so the parser can be improved and re-run without re-downloading.
"""
import json
import os
import time

from .session import BLOG_URL, DATA, get, http_session

RAW = DATA / "posts.json"
FIELDS = "id,date,modified,link,title,content"
PAGE_SIZE = 100


def load_raw() -> dict[int, dict]:
    if not RAW.exists():
        return {}
    return {p["id"]: p for p in json.loads(RAW.read_text())}


def save_raw(posts: dict[int, dict]) -> None:
    tmp = RAW.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(list(posts.values()), f, ensure_ascii=False)
    os.replace(tmp, RAW)  # atomic: a crash never leaves a half-written file


def sync(full: bool = False, delay: float = 0.5, log=print) -> dict:
    """Fetch new and edited posts. Returns counts of what changed.

    Posts are read most-recently-modified first, so an incremental run stops at
    the first page that holds nothing new. A full run also notices deletions.
    """
    s = http_session()
    old = load_raw()
    full = full or not old
    posts = {} if full else dict(old)
    new = edited = 0
    page = 1
    while True:
        r = get(s, BLOG_URL, params={
            "rest_route": "/wp/v2/posts", "per_page": PAGE_SIZE, "page": page,
            "orderby": "modified", "order": "desc", "_fields": FIELDS})
        r.raise_for_status()
        pages = int(r.headers.get("X-WP-TotalPages", 1))
        changed = 0
        for p in r.json():
            before = old.get(p["id"])
            if before is None:
                new, changed = new + 1, changed + 1
            elif before["modified"] != p["modified"]:
                edited, changed = edited + 1, changed + 1
            posts[p["id"]] = {
                "id": p["id"], "date": p["date"], "modified": p["modified"], "link": p["link"],
                "title": p["title"]["rendered"], "content": p["content"]["rendered"]}
        log(f"page {page}/{pages}: {changed} changed")
        if page >= pages or (not full and not changed):
            break
        page += 1
        time.sleep(delay)
    save_raw(posts)
    return {"new": new, "edited": edited, "total": len(posts),
            "removed": len(old.keys() - posts.keys())}


if __name__ == "__main__":
    import sys
    print(sync(full="--full" in sys.argv))
