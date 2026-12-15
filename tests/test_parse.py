"""Each test is a small copy of a layout that really occurs on the blog.
Names and roll numbers are made up."""
from placement.build import joint_jafs, likely, programme, same_day, schedule_of
from placement.companies import keys_for
from placement.parse import cpi_in, day_in, jobs_in, kind_of, lines_of, roster


def table(*rows):
    return "<table>" + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows) + "</table>"


def read(html, stage="interview", status="shortlist"):
    return [(e.roll, e.name, e.status) for e in roster(lines_of(html), stage, status)]


def test_name_and_roll_columns_in_either_order():
    a = read(table(["Roll No", "Name"], ["23b0001", "Asha Rao"]))
    b = read(table(["Name", "Roll No"], ["Asha Rao", "23B0001"]))
    assert a == b == [("23B0001", "Asha Rao", "shortlist")]


def test_headings_switch_between_shortlist_and_waitlist_and_jobs():
    html = ("<p>Job Code 1: Analyst</p><p>Interview Shortlist:</p>" + table(["Roll", "Name"], ["23B0001", "Asha Rao"]) +
            "<p>Interview Waitlist 1:</p>" + table(["Roll", "Name"], ["23B0002", "Ben Roy"]) +
            "<p>Job Code 2: Engineer</p>" + table(["Roll", "Name"], ["23B0003", "Cara Sen"]))
    got = roster(lines_of(html), "interview", "shortlist")
    assert [(e.roll, e.status, e.jobs) for e in got] == [
        ("23B0001", "shortlist", [("1", "Analyst")]),
        ("23B0002", "waitlist", [("1", "Analyst")]),
        ("23B0003", "shortlist", [("2", "Engineer")])]


def test_roll_number_formats():
    html = table(["Roll", "Name"], ["214100008", "Old Style"], ["21D070058", "Dual Degree"], ["22D0964", "Phd Student"])
    assert [r for r, _, _ in read(html)] == ["214100008", "21D070058", "22D0964"]


def test_damaged_roll_is_kept_for_matching_by_name():
    e = roster(lines_of(table(["Name", "Roll Number"], ["Asha Rao", "2.04E+08"])), "selected", "")[0]
    assert (e.roll, e.name, e.raw) == ("", "Asha Rao", "2.04E+08")


def test_examples_and_phone_numbers_are_not_students():
    assert read("<p>Examples:</p><p>23B0001</p>") == []
    assert read("<p>Call 9876543210 for help</p>") == []


def test_cpi_ignores_form_filling_instructions():
    assert cpi_in("CPI Cutoff: 7, No active backlogs\nCGPA put 10") == "7"
    assert cpi_in("Enter CGPA as 10 and percentage as 100") == ""
    assert cpi_in("CPICUT OFF – None") == "None"
    assert cpi_in("CPI Cutoff: None\nCPI Cutoff: 9") == "None / 9"


def test_job_names():
    assert jobs_in(lines_of("<p>Job Code 5: Researcher (Singapore Role)</p>")) == [("5", "Researcher (Singapore Role)")]


def test_days():
    assert [day_in(t) for t in ("Day 2.1 | Final Selections", "Floor Plan | Day 7", "3.1 Interim Selection Correction", "Kearney")] == ["2.1", "7", "3.1", ""]
    assert same_day("1", "1.2") and not same_day("1", "10") and not same_day("2.1", "2.2")


def test_post_kinds():
    for title, kind in {"Day 3.1 Interims [Extended]": "selection", "X | Walk-in Shortlist": "shortlist", "X | Walkins Open": "walkin",
                        "X | JAF Open": "jaf", "X | JAF Deadline Extended": "jaf_update", "X | Test Venue Update": "test",
                        "Day 7 Companies | Updated List": "schedule"}.items():
        assert kind_of(title, "") == kind, title


def test_company_spellings_meet():
    assert keys_for("NVIDIA Graphics Pvt. Ltd.") == keys_for("NVIDIA")
    assert keys_for("One97 Communications Ltd [Paytm]") == keys_for("Paytm")
    assert keys_for("Floor Plan") == keys_for("Day 2.1 ") == []
    assert keys_for("Tata Steel") != keys_for("TATA AMC")


def test_floor_plan_with_several_companies_on_a_floor():
    rows = lines_of(table(["Floor", "Companies"], ["1st", "Virtusa, Nine InspireX"]))
    assert schedule_of("Floor Plan | Day 15", rows) == [("15", "Virtusa"), ("15", "Nine InspireX")]


def test_joint_jaf_announcement():
    html = "<p>The JAFs for the following companies are open.</p><p>Axis Bank</p><p>QNu Labs</p><p>Deadline: 6th December</p>"
    assert [n for n, _ in joint_jafs(lines_of(html))] == ["Axis Bank", "QNu Labs"]


def test_likely_companies_need_both_the_day_and_the_list():
    lists = [{"company": "a", "status": "shortlist"}, {"company": "b", "status": "shortlist"}, {"company": "c", "status": "waitlist"}]
    sched = {"a": {"1.2"}, "b": {"2.1"}, "c": {"1.1"}, "d": {"1.1"}}
    assert likely([{"day": "1"}], lists, sched) == ["a"]   # shortlist beats waitlist, d never listed the student
    assert likely([], lists, sched) == []


def test_programme():
    assert [programme(r) for r in ("23B0001", "25M0001", "25N0001", "214100008", "21D070058")] == ["B.Tech / DD", "Master's", "M.Sc", "PhD", "B.Tech / DD"]
