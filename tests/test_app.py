from placement.app import app


def test_other_websites_cannot_start_a_sync_or_read_data():
    c = app.test_client()
    assert c.post("/api/sync", headers={"Origin": "https://evil.example"}).status_code == 403
    assert c.post("/api/sync").status_code == 403
    assert c.get("/api/data", headers={"Host": "evil.example"}).status_code == 403
