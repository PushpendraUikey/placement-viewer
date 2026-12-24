"""Opens the pages in Chrome with made-up students. No sync ever starts: the
tests answer /api/sync and /api/status themselves. Skipped without Chrome."""
import json
import re
import threading

import pytest
from werkzeug.serving import make_server

from placement import build, changes
from placement.app import app

sync_api = pytest.importorskip("playwright.sync_api")
expect = sync_api.expect
expect.set_options(timeout=8000)


def table(rolls):
    return "<table><tr><td>Roll No</td><td>Name</td></tr>" + "".join(f"<tr><td>{r}</td><td>{n}</td></tr>" for r, n in rolls) + "</table>"


def name(i):
    """Student 012 is called "Student ABC": the parser does not take digits for a name."""
    return "Student " + "".join("ABCDEFGHIJ"[int(c)] for c in f"{i:03}")


def dataset():
    """150 students and 41 companies. Ann is the only one selected without a day."""
    people = [(f"23B9{i:03}", name(i)) for i in range(1, 150)] + [("23B9150", "Ann")]
    posts = [("Example Labs | Test Shortlist", table(people)), ("Example Labs | JAF Open", "<p>CPI Cutoff: 7</p><p>Job Code 1: Analyst</p>"),
             ("Example Labs | Interview Shortlist", table(people[:90])), ("Example Labs | Interview Waitlist", table(people[85:95])),
             ("Sample Works | Interview Shortlist", table(people[:40])), ("Day 1 Companies", "<p>Example Labs</p><p>Job Code 1: Analyst</p>"),
             ("Day 2.1 Companies", "<p>Sample Works</p><p>Job Code 1: Analyst</p>")]
    posts += [(f"Company {i:02} | Interview Shortlist", table(people[:1])) for i in range(39)]
    posts += [("Day 1 Interim Selections", table(people[:60])), ("Day 2.1 Final Selections", table(people[58:70])), ("Extended Interim Selections", table(people[-1:]))]
    return {i: {"id": i, "date": f"2026-12-{1 + i // 40:02}T10:{i % 60:02}:00", "modified": "", "title": t, "content": c,
                "link": f"https://campus.placements.iitb.ac.in/blog/placement/?p={i}"} for i, (t, c) in enumerate(posts, 1)}


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    tmp, patch = tmp_path_factory.mktemp("site"), pytest.MonkeyPatch()
    raw = dataset()
    patch.setattr(build, "DERIVED", tmp / "derived.json")
    patch.setattr(changes, "CHANGES", tmp / "changes.json")
    before = build.build({k: v for k, v in raw.items() if k <= len(raw) - 2}, {}, save=False)
    changes.save(before, build.build(raw, {}))
    server = make_server("127.0.0.1", 0, app, threaded=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}/"
    server.shutdown()
    patch.undo()


@pytest.fixture(scope="module")
def chrome():
    with sync_api.sync_playwright() as p:
        try:
            b = p.chromium.launch(channel="chrome")
        except sync_api.Error:
            pytest.skip("Google Chrome is not installed")
        yield b
        b.close()


@pytest.fixture
def page(site, chrome):
    ctx = chrome.new_context(base_url=site, viewport={"width": 1366, "height": 800})
    g, errors = ctx.new_page(), []
    g.set_default_timeout(8000)
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.route("**/api/sync", lambda r: r.fulfill(status=202, json={}))
    yield g
    ctx.close()
    assert not errors


def go(page, address):
    page.goto("about:blank")          # a change after "#" alone would not load the page again
    page.goto("/" + address)
    page.wait_for_selector("#view h1")


def test_overview_counts_lead_to_lists_of_the_same_size(page):
    go(page, "")
    stats = {a.get_attribute("href"): int(re.search(r"\d+", a.locator("b").inner_text() if a.locator("b").count() else a.inner_text()).group())
             for a in page.locator(".stat a").all()}
    assert len(stats) == 6 and stats["#/students"] == 150 and stats["#/students?status=yes"] == 71
    for href, n in stats.items():
        go(page, href)
        expect(page.locator(".count")).to_have_text(re.compile(rf"^{n} "))


def test_day_chart_and_table_agree_and_open_the_day(page):
    go(page, "")
    panel = page.locator(".panel", has_text="Selections by placement day")
    bars = [(b.get_attribute("href"), b.locator("em").inner_text()) for b in panel.locator(".bar").all()]
    panel.get_by_role("button", name="Table").click()
    rows = [(r.locator("a").get_attribute("href"), r.locator("td").last.inner_text()) for r in panel.locator("tbody tr").all()]
    assert bars == rows == [("#/days/1", "60"), ("#/days/2.1", "10"), ("#/days/none", "1")]
    panel.get_by_role("button", name="Chart").click()
    panel.locator(".bar").last.click()
    expect(page.locator("h1")).to_have_text("Day not given")


def test_search_puts_exact_matches_first_and_works_from_the_keyboard(page):
    go(page, "#/posts")
    opener = page.locator(".search-small")
    opener.focus()
    page.keyboard.press("Control+k")
    box = page.get_by_role("combobox", name="Search by name")
    box.fill("ann")                                    # also inside no other name, but "Ann" is exact
    expect(page.locator("[role=option]").first).to_contain_text("23B9150")
    box.fill("23b9001")
    expect(page.locator("[role=option]").first).to_contain_text(name(1))
    box.fill("labs")
    expect(page.locator("[role=option][aria-selected=true]")).to_contain_text("Example Labs")
    page.keyboard.press("Escape")
    expect(opener).to_be_focused()
    page.keyboard.press("Control+k")
    box.fill("23B9")
    page.keyboard.press("ArrowDown")               # "Ann" sorts first
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    expect(page.locator("h1")).to_have_text(name(2))


def test_going_back_returns_to_the_same_row(page):
    go(page, "#/students?stage=interview")
    page.get_by_role("button", name="Name").click()
    page.evaluate("document.querySelector('.tbl').scrollIntoView()")
    row = page.get_by_role("link", name=name(80))
    row.scroll_into_view_if_needed()
    y = page.evaluate("scrollY")
    for back in (lambda: page.go_back(), lambda: page.locator(".back").click()):
        row.click()
        expect(page.locator("h1")).to_have_text(name(80))
        back()
        expect(row).to_be_focused()
        assert abs(page.evaluate("scrollY") - y) < 2 and page.url.endswith("?stage=interview")
        expect(page.locator("th[aria-sort]")).to_contain_text("Name")


def test_loaded_rows_survive_a_visit_elsewhere(page):
    go(page, "#/students")
    page.get_by_role("button", name="Show more").click()
    last = page.get_by_role("link", name=name(149))
    last.click()
    page.go_back()
    expect(last).to_be_focused()
    expect(last).to_be_in_viewport()


def test_filters_can_be_removed_one_by_one_or_all_together(page):
    go(page, "#/students?status=yes&stage=interview")
    page.get_by_role("button", name="Status: Selected").click()
    expect(page.locator(".filters").get_by_label("Status")).to_have_value("")
    assert page.url.endswith("#/students?stage=interview")
    page.get_by_role("button", name="Clear all").click()
    expect(page.locator(".count")).to_contain_text("150 students")


def test_column_headings_stay_under_the_header(page):
    go(page, "#/companies")
    page.evaluate("scrollTo(0, 900)")
    page.wait_for_timeout(100)
    head = page.locator("th").first.bounding_box()
    assert abs(head["y"] - page.locator("#top").bounding_box()["height"]) < 2


def test_a_company_shortlist_is_not_presented_as_hiring(page):
    go(page, "#/company/example%20labs")
    fold = page.locator("#s-interview-shortlist")
    expect(fold.locator("summary")).to_contain_text("90 shortlisted · 70 appeared on a selection list somewhere")
    expect(fold.locator("th").nth(2)).to_contain_text("Selection status across all companies")
    expect(page.locator("#s-matches summary")).to_contain_text("Inferred")


def test_phones_show_name_and_status_and_keep_the_rest_one_tap_away(page):
    page.set_viewport_size({"width": 390, "height": 800})
    for address in ("", "#/new", "#/students", "#/student/23B9001", "#/companies", "#/company/example%20labs", "#/days/2.1", "#/posts", "#/notes"):
        go(page, address)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), address
    go(page, "#/students?status=yes")
    row = page.locator("tbody tr").first
    expect(row.get_by_text("Selected ·")).to_be_visible()
    expect(row.get_by_text("possible match")).to_be_hidden()
    row.get_by_role("button", name="More details").click()
    expect(row.get_by_text("possible match")).to_be_visible()


@pytest.mark.parametrize("status, text", [
    ({"running": False, "error": "", "need_login": False, "result": {"new": 0, "edited": 0, "files": {"new_failed": 2}}}, "Nothing new on the blog. 2 linked files could not"),
    ({"running": False, "error": "Session expired.", "need_login": True, "result": None}, "Sign in with IITB SSO"),
    ({"running": False, "error": "Timeout", "need_login": False, "result": None}, "Sync failed. Timeout"),
])
def test_sync_says_how_it_ended(page, status, text):
    go(page, "#/posts")
    page.route("**/api/status", lambda r: r.fulfill(json=status))
    page.get_by_role("button", name="Sync").click()
    expect(page.locator("#banner")).to_contain_text(text)


@pytest.mark.parametrize("answer, text", [
    (dict(status=500, body="oops"), "The data could not be loaded"),
    (dict(json={"empty": True}), "Sign in and download"),
    (dict(json={"posts": []}), "No posts yet"),
])
def test_loading_always_ends_in_something_useful(page, answer, text):
    page.route("**/api/data", lambda r: r.fulfill(**answer))
    go(page, "")
    expect(page.locator("#view")).to_contain_text(text)


def test_no_earlier_sync_is_said_plainly(page):
    page.route("**/api/changes", lambda r: r.fulfill(json={"empty": True}))
    go(page, "")
    expect(page.locator(".news")).to_contain_text("no earlier sync to compare with")
