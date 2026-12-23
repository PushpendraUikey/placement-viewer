"""Builds a whole dataset from a few made-up posts."""
from placement import build


def table(*rolls):
    return "<table><tr><td>Roll No</td><td>Name</td></tr>" + "".join(f"<tr><td>{r}</td><td>{n}</td></tr>" for r, n in rolls) + "</table>"


def build_from(monkeypatch, tmp_path, *posts):
    raw = {i: {"id": i, "date": f"2026-12-01T10:00:{i:02}", "modified": "", "link": "", "title": t, "content": c}
           for i, (t, c) in enumerate(posts, 1)}
    monkeypatch.setattr(build, "load_raw", lambda: raw)
    monkeypatch.setattr(build, "load_index", dict)
    monkeypatch.setattr(build, "DERIVED", tmp_path / "derived.json")
    return build.build()


def test_waitlist_count_is_everyone_named_on_the_waitlist(monkeypatch, tmp_path):
    asha, ben = ("23B9991", "Asha Rao"), ("23B9992", "Ben Roy")
    d = build_from(monkeypatch, tmp_path,
                   ("Example Labs | Interview Shortlist", "<p>Job Code 1: Analyst</p>" + table(asha)),
                   ("Example Labs | Interview Waitlist", "<p>Job Code 2: Engineer</p>" + table(asha, ben)))
    [c] = d["companies"].values()
    assert (c["interview"], c["waitlist"], c["both"]) == (1, 2, 1)


def test_final_lists_are_preferred_and_days_are_in_order(monkeypatch, tmp_path):
    asha = ("23B9991", "Asha Rao")
    d = build_from(monkeypatch, tmp_path,
                   ("Day 2.1 Interim Selections", table(asha)), ("Day 1 Interim Selections", table(asha)),
                   ("Day 2.1 Final Selections", table(asha)))
    assert [(x["day"], x["post"], x["final"]) for x in d["students"]["23B9991"]["selected"]] == [("1", 2, False), ("2.1", 3, True)]
    assert [(x["day"], x["first"]) for x in d["days"]] == [("1", 1), ("2.1", 0)]
