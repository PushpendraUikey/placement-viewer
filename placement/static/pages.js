"use strict";
/* Overview, What's new, Days, Posts and Data notes. */

// ---------------------------------------------------------------- overview

function overview() {
  const all = Object.values(D.students), sel = all.filter(isSel), intv = all.filter(interviewed), open = intv.filter(s => !isSel(s));
  const firms = Object.values(D.companies), last = D.posts[D.posts.length - 1];
  const stat = (label, n, href, note, color = "") => h("div", { class: "stat" }, h("a", { href }, h("span", {}, label), h("b", { class: color }, fmt(n))), h("p", {}, note));

  return [
    h("div", { class: "page-head hero" }, h("div", {}, h("h1", {}, "Placement season 2026–27"),
      h("p", { class: "sub" }, `${plural(D.posts.length, "blog post")} · Latest post on ${day(last.date)} at ${time(last.date)}`)), searchField()),
    h("section", { class: "panel stats", "aria-label": "Summary" },
      stat("Students on any list", all.length, "#/students", "Unique roll numbers"),
      stat("On selection lists", sel.length, "#/students?status=yes", "Interim and final lists", "mint-text"),
      stat("No selection listed", all.length - sel.length, "#/students?status=no",
        ["Includes ", h("a", { href: "#/students?status=no&stage=interview" }, `${fmt(open.length)} on interview lists`), " ", hint("Not the same as unplaced. Pre-placement offers, opting out and late results do not show on the blog’s lists.")]),
      stat("Companies on the blog", firms.length, "#/companies",
        h("a", { href: "#/companies?show=interview" }, `${fmt(firms.filter(c => c.interview + c.waitlist).length)} with readable interview lists`), "blue-text")),
    h("div", { class: "split" }, selectionsByDay(), newsPanel()),
    h("section", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", {}, "Latest posts"), h("a", { class: "go", href: "#/posts" }, "All posts", icon("arrow"))),
      h("ul", { class: "rows latest" }, D.posts.slice(-4).reverse().map(p => h("li", {}, external(p, "", h("time", { datetime: p.date }, when(p.date)), kindChip(p.kind), h("span", { class: "grow" }, p.title || "(untitled)"),
        icon("out"), sr("Opens the original post in a new tab")))))),
    h("div", { class: "trio" }, shareByShortlists(all), byProgramme(intv), longestShortlists()),
  ];
}

function selectionsByDay() {
  const list = D.days.filter(d => d.selected.length), unknown = list.some(d => !d.day), slot = list.find(d => d.day.includes("."));
  const url = d => "#/days/" + (d.day || "none");
  return chartPanel("days", "Selections by placement day", "Each student counts once, on the first day they appeared.",
    list.length ? columns(list.map(d => ({ label: d.day || "—", value: d.first, href: url(d), unknown: !d.day, tip: `${slotName(d.day)}: ${plural(d.first, "student")}.` })),
      { axis: slot ? `${slot.day} means ${slotName(slot.day)}` : "Placement day", foot: unknown && h("span", { class: "key" }, h("i", { class: "hatch" }), "Day not specified") })
      : h("p", { class: "muted" }, "No selection list has been posted yet."),
    ["Placement day", "Students, counted once"], list.map(d => [h("a", { href: url(d) }, d.day ? dayName(d.day) : "Day not specified"), fmt(d.first)]));
}

/** The two moments being compared. The first is the newest post the earlier data held. */
const interval = () => [h("time", { datetime: N.since }, when(N.since)), " → ", h("time", { datetime: N.found }, when(N.found))];

function newsPanel() {
  const row = (id, ic, color, label, n) => h("li", {}, h(n ? "a" : "div", { href: n ? "#/new/" + id : null }, h("span", { class: "badge " + color }, icon(ic)), h("span", { class: "grow" }, label), h("b", {}, fmt(n)), n > 0 && icon("right")));
  return h("section", { class: "panel news" }, h("div", { class: "panel-head" }, h("h2", {}, "What’s new"), N && h("a", { class: "go", href: "#/new" }, "View all", icon("arrow")),
      N && h("p", {}, interval(), " ", hint(`Compares what the sync on ${when(N.found)} found with the data saved before it, whose newest post was from ${when(N.since)}. Later syncs that find nothing leave this as it is.`))),
    N ? h("ul", { class: "rows" },
      row("selected", "check", "mint", "Newly on selection lists", new Set(N.selected.map(x => x.roll)).size),
      row("lists", "list", "blue", "Lists changed", N.lists.length),
      row("companies", "building", "violet", "New companies", N.companies_new.length),
      row("posts", "post", "amber", "New posts", N.posts_new.length))
      : h("p", { class: "muted" }, "There is no earlier sync to compare with yet. This fills in the first time a sync finds something new."));
}

function shareByShortlists(all) {
  const rows = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 6], [7, 9], [10, 14], [15, 999]].map(([a, b]) => {
    const g = all.filter(s => {
      const n = new Set(s.events.filter(e => e.stage === "interview" && e.status === "shortlist").map(e => e.company)).size;
      return n >= a && n <= b;
    });
    const y = g.filter(isSel).length;
    return { label: b === 999 ? a + "+" : a === b ? String(a) : `${a}–${b}`, n: g.length, y, pct: g.length ? Math.round(100 * y / g.length) : 0 };
  });
  return chartPanel("share", "Selection share by interview shortlists", "Share of students on a selection list, by how many companies shortlisted them for interview.",
    columns(rows.map(b => ({ label: b.label, sub: "of " + b.n, value: b.pct, text: b.pct + "%", tip: `${b.label} ${b.label === "1" ? "shortlist" : "shortlists"}: ${b.y} of ${plural(b.n, "student")} on a selection list.` })),
      { unit: "%", axis: "Companies that shortlisted the student" }),
    ["Companies", "Students", "Selected", "Share"], rows.map(b => [b.label, fmt(b.n), fmt(b.y), b.pct + "%"]));
}

function byProgramme(intv) {
  const rows = PROGRAMMES.map(p => { const g = intv.filter(s => s.programme === p); return { p, n: g.length, y: g.filter(isSel).length }; });
  const share = x => x.n ? Math.round(100 * x.y / x.n) + "%" : "–";
  return chartPanel("programme", "Selected, by programme", "Students on at least one interview list. Programme is read from the roll number.",
    h("div", {}, hbars(rows.map(x => ({ label: x.p, parts: [[x.y, "on"], [x.n - x.y, "rest"]], text: [share(x), h("small", {}, `${fmt(x.y)} of ${fmt(x.n)}`)],
      tip: `${x.p}: ${x.y} on a selection list, ${x.n - x.y} not on one, ${x.n} in all.` })), "roomy"),
      h("div", { class: "chart-foot" }, h("span", { class: "key" }, h("i", { class: "on" }), "On a selection list"), h("span", { class: "key" }, h("i", { class: "rest" }), "Not on one"))),
    ["Programme", "On an interview list", "Selected", "Share"], rows.map(x => [x.p, fmt(x.n), fmt(x.y), share(x)]));
}

function longestShortlists() {
  const top = Object.entries(D.companies).sort((a, b) => b[1].interview - a[1].interview).slice(0, 12).filter(([, c]) => c.interview);
  return chartPanel("longest", "Longest interview shortlists", "Students shortlisted for interview. Waitlists are not included.",
    hbars(top.map(([k, c]) => ({ label: c.name, parts: [[c.interview, "blue"]], text: fmt(c.interview), href: companyUrl(k), tip: `${c.name}: ${c.interview} shortlisted, ${c.waitlist} waitlisted${alsoShort(c)}.` }))),
    ["Company", "Shortlisted", "Waitlisted"], top.map(([k, c]) => [companyLink(k), fmt(c.interview), fmt(c.waitlist)]));
}

// -------------------------------------------------------------- what's new

const FACT = { days: "Interview day", deadline: "JAF deadline", cpi: "CPI cutoff" };

function whatsNew() {
  if (!N) return [pageHead("What’s new"), empty("Nothing to compare yet", "This page fills in the first time a sync finds something new.")];
  const people = l => h("ul", { class: "names" }, l.map(r => h("li", {}, roll(r), " ", D.students[r] ? studentLink(r) : muted("no longer on any list"))));
  const text = v => (Array.isArray(v) ? v.map(dayName).join(", ") : v) || muted("Not mentioned");
  const lists = [...N.lists].sort((a, b) => STAGE_ORDER.indexOf(b.stage) - STAGE_ORDER.indexOf(a.stage) || cname(a.company).localeCompare(cname(b.company)));
  const picked = N.selected.filter(x => D.students[x.roll]), postsOf = ids => D.posts.filter(p => ids.includes(p.id)).reverse();
  const parts = [
    ["selected", "Newly on selection lists", picked, () => [h("p", { class: "note" }, "The day is stated by the blog. The companies are inferred."), table([
      { t: "Roll number", at: "b", cell: x => roll(x.roll), sort: x => x.roll },
      { t: "Name", at: "a", cell: x => studentLink(x.roll), sort: x => D.students[x.roll].name.toLowerCase() },
      { t: "Selected on", at: "s", cell: x => chip(dayName(x.day), "mint"), sort: x => dayKey(x.day) },
      { t: "Possible company · Inferred", cell: x => matchesCell(x.roll) }], picked, 2, "selected")]],
    ["unselected", "No longer on a selection list", N.unselected, () => h("ul", { class: "panel plain-list" }, N.unselected.map(x => h("li", {}, roll(x.roll), " ", D.students[x.roll] && studentLink(x.roll), muted(`, was ${dayName(x.day)}`))))],
    ["lists", "Lists changed", lists, () => h("div", { class: "stack" }, lists.map(x => fold(`${x.company}|${x.stage}|${x.status}`,
      [h("b", {}, cname(x.company)), muted(`${STAGE[x.stage]} ${x.status}`), x.new && chip("New list", "blue"),
        h("span", { class: "end" }, [x.added.length && `${x.added.length} added`, x.removed.length && `${x.removed.length} removed`].filter(Boolean).join(", "))],
      () => [h("p", {}, "Open ", companyLink(x.company)), [["Added", x.added], ["Removed", x.removed]].map(([t, l]) => l.length > 0 && [h("h3", {}, t), people(l)])])))],
    ["companies", "New companies", N.companies_new, () => h("ul", { class: "panel link-list" }, N.companies_new.map(k => h("li", {}, companyLink(k))))],
    ["facts", "Company details changed", N.facts, () => table([
      { t: "Company", at: "a", cell: x => companyLink(x.company), sort: x => cname(x.company).toLowerCase() },
      { t: "Detail", at: "b", cell: x => FACT[x.fact], sort: x => x.fact },
      { t: "Before", cell: x => text(x.before) }, { t: "Now", at: "s", cell: x => text(x.after) }], N.facts, 0, "facts")],
    ["posts", "New posts", N.posts_new, () => postList(postsOf(N.posts_new), "new")],
    ["edited", "Edited posts", N.posts_edited, () => postList(postsOf(N.posts_edited), "edited")],
    ["removed", "Removed posts", N.posts_removed, () => h("ul", { class: "panel plain-list" }, N.posts_removed.map(p => h("li", {}, p.title, muted(`, posted ${day(p.date)}`))))],
  ].filter(([, , l]) => l.length);
  return [pageHead("What’s new", ["Compared ", interval(), " ", hint("The first time is the newest post in the data saved before that sync; the second is when the sync found the changes. Later syncs that find nothing leave this page as it is.")]),
    jumps("#/new", parts.map(([id, t, l]) => [id, t, l.length])),
    parts.map(([id, t, l, body]) => section(id, `${t} (${fmt(l.length)})`, body()))];
}

// -------------------------------------------------------------------- days

function days(which) {
  const d = D.days.find(x => (x.day || "none") === which) || D.days[0];
  if (!d) return [pageHead("Days"), empty("No days yet", "No day list or selection list has been posted.")];
  const groups = new Map();        // "2" -> [2.1, 2.2]
  for (const x of D.days) { const g = x.day.split(".")[0]; groups.has(g) || groups.set(g, []); groups.get(g).push(x); }
  const pick = x => h("a", { href: "#/days/" + (x.day || "none"), "aria-current": x === d ? "page" : null, "aria-label": `${slotName(x.day)}, ${x.selected.length ? plural(x.selected.length, "student") : "no list yet"}` },
    x.day.includes(".") ? "Slot " + x.day.split(".")[1] + " " : dayName(x.day), h("small", {}, x.selected.length ? fmt(x.selected.length) : "–"));
  const firms = d.companies.length;
  return [
    pageHead(d.day.includes(".") ? slotName(d.day) : dayName(d.day), d.selected.length
      ? `${plural(d.selected.length, "student")} on the ${d.day ? `Day ${d.day} selection lists, including later extensions` : "selection lists that do not give a day, and on no other"}.`
      : `No Day ${d.day} selection list has been posted yet.`),
    h("nav", { class: "daypick", "aria-label": "Placement days" }, [...groups].map(([g, list]) => list[0].day.includes(".") ? h("div", { class: "slots" }, h("span", {}, "Day " + g), h("div", {}, list.map(pick))) : pick(list[0]))),
    d.day && (firms ? fold("firms", [h("b", {}, plural(firms, "company", "companies") + " interviewing"), muted("From day lists and floor plans")],
      () => h("ul", { class: "link-list" }, d.companies.map(k => h("li", {}, companyLink(k), muted(D.companies[k].interview ? `${fmt(D.companies[k].interview)} shortlisted` : "no readable shortlist")))), { open: !d.selected.length })
      : h("p", { class: "note" }, "The blog has no day list or floor plan for this day, so its companies are not known.")),
    d.selected.length > 0 && section("students", "Students selected", table(studentCols(), d.selected, 1, "day")),
    !d.selected.length && empty("Waiting for results", "The blog has posted this day’s companies, but no selection list so far.")];
}

// ------------------------------------------------------------------- posts

/** Posts under a heading per date; each opens to show its text. */
function postList(list, key = "posts") {
  const rows = h("div", { class: "posts" }), note = h("span", { class: "muted small" });
  const more = button("Show more", () => { const next = drawn; draw(drawn + 100); if (more.hidden) rows.querySelectorAll("summary")[next]?.focus(); });
  let drawn = 0, date = "", group;
  const draw = upTo => {           // only adds, so posts already open stay open
    for (const p of list.slice(drawn, upTo)) {
      if (p.date.slice(0, 10) !== date) {
        date = p.date.slice(0, 10);
        rows.append(h("h3", {}, longDay(p.date)), group = h("div", { class: "group" }));
      }
      group.append(h("div", { class: "post" }, fold("post-" + p.id, [h("time", { datetime: p.date }, time(p.date)), kindChip(p.kind), h("b", {}, p.title || "(untitled)")],
        () => h("div", { class: "text" }, p.text || "(no text)"), { cls: "" }), postLink(p.id, "Source")));
    }
    drawn = Math.min(upTo, list.length);
    here.tables["posts-" + key] = { shown: drawn };
    more.hidden = drawn >= list.length;
    note.textContent = list.length > 40 ? `Showing ${fmt(drawn)} of ${fmt(list.length)}` : "";
  };
  draw(Math.max(40, here.tables["posts-" + key]?.shown || 0));
  return h("div", {}, rows, h("div", { class: "more" }, more, note));
}

function posts(params) {
  const out = h("div"), count = resultCount();
  const draw = () => {
    const q = (params.get("q") || "").toLowerCase(), k = params.get("kind");
    const list = D.posts.filter(p => (!k || p.kind === k) && (!q || (p.title + "\n" + p.text).toLowerCase().includes(q))).reverse();
    count.textContent = plural(list.length, "post");
    out.replaceChildren(list.length ? postList(list) : empty("Nothing matches", "Try removing a filter."));
  };
  const bar = filterBar(params, [{ key: "q", label: "Search titles and text", hint: "Company, venue, roll number" },
    { key: "kind", label: "Type", options: [["", "All"], ...Object.entries(KIND)] }], count, draw);
  draw();
  return [pageHead("Posts", "Every post from the placement blog, newest first. Open one to read its text here."), bar, out];
}

// -------------------------------------------------------------- data notes

const ISSUE = { "missing file": "Missing file", "unreadable file": "Unreadable file", "damaged roll": "Damaged roll number", corrected: "Corrected", retracted: "Withdrawn",
  "unclear correction": "Unclear correction", "empty selection": "Empty selection post" };

function notes() {
  const sel = Object.values(D.students).filter(isSel), n = k => fmt(sel.filter(s => k(s.likely.length)).length);
  const def = (t, ...b) => h("div", {}, h("dt", {}, t), h("dd", {}, b));
  const issues = D.issues.filter(i => postById.has(i.post));
  return [pageHead("Data notes", "What the numbers mean, and where the posts could not be read properly."),
    jumps("#/notes", [["meaning", "How to read the numbers"], ["problems", "Problems in the posts", issues.length]]),
    section("meaning", "How to read the numbers", h("dl", { class: "panel defs" },
      def("Selected", "Stated by the blog, in its Interim and Final Selections posts."),
      def(["Possible company ", inferredTag()], `Those posts never name the company, so it is worked out: a company fits if it interviewed on the day the student was selected and had them on an interview list. Of ${fmt(sel.length)} selected students, exactly one company fits for ${n(x => x === 1)}, several fit for ${n(x => x > 1)}, and none fits for ${n(x => x === 0)}. For ${fmt(sel.filter(s => s.likely.length === 1 && dayIsGuess(s.likely[0])).length)} of the single matches, the company’s interview day is itself an estimate. Even a single match can be wrong, for example after a walk-in that was never posted. These guesses have not been checked against real offers.`),
      def("Not on a selection list", "Not the same as unplaced. Pre-placement offers, opting out and late results are not visible here. Students who never appeared on any list are missing entirely."),
      def("Interview day", "Comes from day lists and floor plans. For companies in neither, the inference uses the dates of their interview lists, give or take a day, and is marked “Estimated day”."),
      def("Day not given", "Some selection posts do not say which day they are for. A student listed there and also under a day counts for that day only."),
      def("Shortlist and waitlist", "The students a company invited, not the interviews that took place. A student can be on both, for example for different roles."),
      def("Unlabelled shortlists", "Posted after interviews began, these are counted as interview shortlists."),
      def("CPI cutoff", "“No cutoff” means the post says there is none. “Not mentioned” means the posts say nothing about it."),
      def("Programme and joining year", "Read from the roll number’s format."))),
    section("problems", `Problems found in the posts (${fmt(issues.length)})`, table([
      { t: "Type", at: "b", cell: i => ISSUE[i.kind] || i.kind, sort: i => i.kind },
      { t: "Post", at: "a", cell: i => postById.get(i.post).title, sort: i => postById.get(i.post).title },
      { t: "What happened", cell: i => i.text }, { t: "Source", at: "s", cell: i => postLink(i.post) }], issues, 0, "issues"))];
}
