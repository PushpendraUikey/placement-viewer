from types import SimpleNamespace

from placement import app as app_module
from placement.app import app


def test_other_websites_cannot_start_a_sync_or_read_data():
    c = app.test_client()
    assert c.post("/api/sync", headers={"Origin": "https://evil.example"}).status_code == 403
    assert c.post("/api/sync").status_code == 403
    assert c.get("/api/data", headers={"Host": "evil.example"}).status_code == 403


def test_a_bad_sync_request_does_not_block_the_next_one(monkeypatch):
    started = []
    monkeypatch.setattr(app_module.threading, "Thread", lambda **kw: SimpleNamespace(start=lambda: started.append(kw["args"])))
    monkeypatch.setattr(app_module, "job", dict(app_module.job))
    c, mine = app.test_client(), {"Origin": "http://localhost"}
    for bad in ([1], {"login": "yes"}, None):
        assert c.post("/api/sync", json=bad, headers=mine).status_code == 400
    assert c.post("/api/sync", json={"login": True}, headers=mine).status_code == 202
    assert c.post("/api/sync", json={}, headers=mine).status_code == 409   # one at a time
    assert started == [(True, False)]


def test_sync_can_start_again_when_the_system_refuses_a_thread(monkeypatch):
    def refuse():
        raise RuntimeError("can't start new thread")
    monkeypatch.setattr(app_module.threading, "Thread", lambda **kw: SimpleNamespace(start=refuse))
    monkeypatch.setattr(app_module, "job", dict(app_module.job))
    assert app.test_client().post("/api/sync", json={}, headers={"Origin": "http://localhost"}).status_code == 500
    assert not app_module.job["running"]
