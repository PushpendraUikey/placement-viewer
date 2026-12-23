import pytest

from placement import fetch


def post(i):
    return {"id": i, "date": "2026-12-01T10:00:00", "modified": "a", "link": "",
            "title": {"rendered": "t"}, "content": {"rendered": "c"}}


class Reply:
    def __init__(self, body, total=None, pages=1):
        self.body = body
        self.headers = {} if total is None else {"X-WP-Total": str(total), "X-WP-TotalPages": str(pages)}

    def json(self):
        return self.body

    def raise_for_status(self):
        pass


@pytest.fixture
def blog(monkeypatch, tmp_path):
    """Saves ten posts, then returns a function that syncs against fake replies."""
    monkeypatch.setattr(fetch, "RAW", tmp_path / "posts.json")
    monkeypatch.setattr(fetch, "http_session", lambda: None)
    fetch.save_raw({i: post(i) for i in range(1, 11)})

    def sync(*replies, full):
        left = iter(replies)
        monkeypatch.setattr(fetch, "get", lambda *a, **kw: next(left))
        return fetch.sync(full=full, delay=0, log=lambda m: None)
    return sync


@pytest.mark.parametrize("replies", [
    [Reply([], 0, 0)],                             # empty
    [Reply([post(1)])],                            # no page count
    [Reply({"code": "error"}, 10)],                # not a list
    [Reply([post(1)], 10)],                        # fewer posts than announced
    [Reply([post(1)], 1)],                         # consistent, but most posts are gone
])
def test_an_incomplete_full_download_keeps_the_saved_posts(blog, replies):
    with pytest.raises(fetch.IncompleteDownload):
        blog(*replies, full=True)
    assert len(fetch.load_raw()) == 10


def test_a_full_download_drops_a_deleted_post(blog):
    half = [post(i) for i in range(2, 7)], [post(i) for i in range(7, 12)]
    r = blog(Reply(half[0], 10, 2), Reply(half[1], 10, 2), full=True)
    assert (r["new"], r["removed"], r["total"]) == (1, 1, 10)


def test_a_normal_sync_stops_when_nothing_is_new(blog):
    r = blog(Reply([post(11)], 1100, 11), Reply([post(10)], 1100, 11), full=False)
    assert (r["new"], r["total"]) == (1, 11)
