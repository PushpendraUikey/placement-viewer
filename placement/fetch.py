"""Download blog posts through the WordPress REST API into data/posts.json.

The raw posts are kept untouched; everything the site shows is derived from
this file, so the parser can be improved and re-run without re-downloading.
"""
import json
import time

from .session import BLOG_URL, DATA, get, http_session, write_private

RAW = DATA / "posts.json"
FIELDS = "id,date,modified,link,title,content"
PAGE_SIZE = 100
MAX_LOSS = 0.05  # a full download may drop at most this share of the saved posts


class IncompleteDownload(Exception):
    """The blog's reply cannot be the whole blog, so the saved posts are kept."""


def load_raw() -> dict[int, dict]:
    if not RAW.exists():
        return {}
    return {p["id"]: p for p in json.loads(RAW.read_text())}


def save_raw(posts: dict[int, dict]) -> None:
    write_private(RAW, json.dumps(list(posts.values()), ensure_ascii=False))


def check_complete(posts: dict, old: dict, total: int) -> None:
    """Raise unless a full download plausibly holds every post."""
    if len(posts) < total:
        raise IncompleteDownload(f"The blog has {total} posts but only {len(posts)} arrived. Nothing was changed; try again.")
    lost = len(old.keys() - posts.keys())
    if lost > max(5, MAX_LOSS * len(old)):
        raise IncompleteDownload(f"{lost} of {len(old)} saved posts are missing from the blog's reply. Nothing was changed. "
                                 f"If the blog really was cleared, delete {RAW.name} and sync again.")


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
        batch = r.json()
        if not isinstance(batch, list) or not {"X-WP-Total", "X-WP-TotalPages"} <= r.headers.keys():
            raise IncompleteDownload("The blog's reply was not a list of posts. Nothing was changed; try again.")
        pages, total = int(r.headers["X-WP-TotalPages"]), int(r.headers["X-WP-Total"])
        changed = 0
        for p in batch:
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
    if full:
        check_complete(posts, old, total)
    save_raw(posts)
    return {"new": new, "edited": edited, "total": len(posts),
            "removed": len(old.keys() - posts.keys())}


if __name__ == "__main__":
    import sys
    print(sync(full="--full" in sys.argv))
