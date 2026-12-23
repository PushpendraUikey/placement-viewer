import json
import os
from types import SimpleNamespace

import pytest
from urllib3.exceptions import ReadTimeoutError

from placement import build, files

TOKEN = "madeUpToken1"
POSTS = [{"content": f"https://bighome.iitb.ac.in/index.php/s/{TOKEN}"}]
CSV = b"Roll No,Name\n23B9991,Asha Rao\n"
ROWS = [["Roll No", "Name"], ["23B9991", "Asha Rao"]]


@pytest.fixture
def share(monkeypatch, tmp_path):
    """Points everything at an empty folder; the returned object is what the share answers."""
    monkeypatch.setattr(files, "FILES", tmp_path)
    monkeypatch.setattr(build, "FILES", tmp_path)
    monkeypatch.setattr(files, "INDEX", tmp_path / "index.json")
    reply = SimpleNamespace(ok=True, status_code=200, headers={"content-disposition": 'attachment; filename="list.csv"'},
                            raw=SimpleNamespace(read=lambda *a, **kw: CSV))
    monkeypatch.setattr(files.requests.Session, "get", lambda *a, **kw: reply)
    return reply


def sync():
    r = files.sync_files(POSTS, delay=0, log=lambda m: None)
    return r["downloaded"], r["failed"], r["new_failed"]


def rows():
    return build.cached_rows(TOKEN, files.load_index()[TOKEN])


def test_file_names_in_both_header_styles():
    assert files.filename_in("attachment; filename*=UTF-8''a%20b.pdf; filename=\"x.pdf\"") == "a b.pdf"
    assert files.filename_in('attachment; filename="a b.pdf"') == "a b.pdf"
    assert files.filename_in("inline") == ""


def test_a_deleted_file_is_downloaded_again(share, tmp_path):
    assert sync() == (1, 0, 0)
    assert sync() == (0, 0, 0)      # already here
    (tmp_path / f"{TOKEN}.csv").unlink()
    assert sync() == (1, 0, 0)


def test_a_dead_link_counts_as_new_only_once(share):
    share.ok, share.status_code = False, 404
    assert sync() == (0, 1, 1)
    assert sync() == (0, 1, 0)


def test_a_cut_off_download_does_not_stop_the_sync(share):
    def cut(*a, **kw):
        raise ReadTimeoutError(None, None, "cut off")
    share.raw.read = cut
    assert sync() == (0, 1, 1)


def test_remembered_rows_are_repaired(share, tmp_path):
    sync()
    cache = tmp_path / f"{TOKEN}.rows.json"
    assert rows() == ROWS
    cache.write_text('[["half a li')                 # damaged
    assert rows() == ROWS
    cache.write_text("null")                         # older than the file
    os.utime(cache, (0, 0))
    assert rows() == ROWS and json.loads(cache.read_text()) == ROWS
