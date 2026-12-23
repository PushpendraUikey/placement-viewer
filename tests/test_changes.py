from placement import changes


def data(students, posts=(), companies=()):
    return {"posts": [{"id": i, "title": t, "text": "", "date": "2026-12-01"} for i, t in posts],
            "companies": {k: {"days": d, "deadline": "", "cpi": ""} for k, d in companies},
            "students": {r: {"selected": [{"day": d} for d in days],
                             "events": [{"company": c, "stage": "interview", "status": "shortlist"} for c in cos]}
                         for r, days, cos in students}}


OLD = data([("23B9991", [], ["labs"]), ("23B9992", ["1"], ["labs"])], [(1, "a"), (2, "b")], [("labs", ["1"])])
NEW = data([("23B9991", ["2.1"], ["labs", "works"]), ("23B9992", [], [])], [(2, "b!"), (3, "c")], [("labs", ["2.1"]), ("works", [])])


def test_every_kind_of_change_is_found():
    d = changes.diff(OLD, NEW)
    assert (d["posts_new"], d["posts_edited"], [p["title"] for p in d["posts_removed"]]) == ([3], [2], ["a"])
    assert d["selected"] == [{"roll": "23B9991", "day": "2.1"}] and d["unselected"] == [{"roll": "23B9992", "day": "1"}]
    assert d["companies_new"] == ["works"]
    assert [(x["company"], x["new"], x["added"], x["removed"]) for x in d["lists"]] == [
        ("labs", False, [], ["23B9992"]), ("works", True, ["23B9991"], [])]
    assert d["facts"] == [{"company": "labs", "fact": "days", "before": ["1"], "after": ["2.1"]}]


def test_a_sync_without_news_keeps_the_last_news(monkeypatch, tmp_path):
    monkeypatch.setattr(changes, "CHANGES", tmp_path / "changes.json")
    assert changes.save(OLD, NEW)
    before = changes.CHANGES.read_text()
    assert not changes.save(NEW, NEW) and changes.CHANGES.read_text() == before
