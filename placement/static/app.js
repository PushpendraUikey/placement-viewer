"use strict";
/* Plain JavaScript, no build step. Everything from the blog is inserted as
   text nodes (never as HTML), so a post cannot inject anything here. */

let D = null;                      // the dataset from /api/data
let postById = new Map();
let N = null;                      // what the last sync with news changed, from /api/changes
const view = document.getElementById("view");
const tip = document.getElementById("tip");

// ------------------------------------------------------------ small helpers

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const fmt = n => n.toLocaleString("en-IN");
const plural = (n, one, many = one + "s") => `${fmt(n)} ${n === 1 ? one : many}`;
const day = iso => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "–";
const when = iso => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STAGE = { listed: "Shortlist (stage not stated)", test: "Test", assignment: "Assignment", gd: "Group discussion", interview: "Interview" };
const STAGE_ORDER = Object.keys(STAGE);
const KIND = { selection: "Selections", shortlist: "Shortlists", jaf: "JAF opened", jaf_update: "JAF updates", walkin: "Walk-ins", test: "Tests",
  gd: "Group discussions", interview: "Interview updates", schedule: "Day lists and floor plans", ppt: "Pre-placement talks", notice: "Notices" };

const dayName = d => d ? "Day " + d : "Day not given";  // some lists do not say which day they are for
const dayKey = d => !d ? 98 : d.split(".").reduce((a, x, i) => a + Number(x) / (i ? 10 : 1), 0);
const cname = k => D.companies[k] ? D.companies[k].name : k;
const alsoShort = c => c.both ? ` (${fmt(c.both)} also shortlisted)` : "";
const companyLink = k => h("a", { href: "#/company/" + encodeURIComponent(k) }, cname(k));
const studentLink = r => h("a", { href: "#/student/" + r }, D.students[r].name || "(name not given)");
const postLink = id => {
  const p = postById.get(id);
  return h("a", { href: safeUrl(p.link), target: "_blank", rel: "noopener noreferrer" }, "Open post");
};
const safeUrl = u => /^https:\/\/campus\.placements\.iitb\.ac\.in\//.test(u) ? u : "#";
const isSel = s => s.selected.length > 0;
const joinNodes = (nodes, sep = ", ") => nodes.flatMap((n, i) => i ? [sep, n] : [n]);
const interviewed = s => s.events.some(e => e.stage === "interview");

function statusChip(s) {
  return isSel(s) ? h("span", { class: "chip yes" }, "Selected, " + (s.selected[0].day ? "Day " + s.selected.map(x => x.day).join(" and ") : "day not given"))
                  : h("span", { class: "chip" }, "Not on a selection list");
}

/** No day list names this company, so its interview day is a guess from when its lists were posted. */
const dayIsGuess = k => !D.companies[k].days.length;
const guessMark = k => dayIsGuess(k) && h("span", { class: "muted" }, " (estimated day)");

/** The inferred employer, always worded as an inference. */
function likelyCell(s, all = false) {
  if (!isSel(s)) return "–";
  if (!s.likely.length) return h("span", { class: "muted" }, "Cannot tell");
  const shown = all ? s.likely : s.likely.slice(0, 3);
  return h("span", {}, s.likely.length === 1 ? "Only match: " : "One of ", joinNodes(shown.map(k => h("span", {}, companyLink(k), guessMark(k)))),
    s.likely.length > shown.length ? ` and ${s.likely.length - shown.length} more` : "");
}

function hover(el, text) {
  const show = e => {
    tip.textContent = text;
    tip.hidden = false;
    const box = el.getBoundingClientRect();
    const x = e.clientX ?? box.left + box.width / 2, y = e.clientY ?? box.top;
    tip.style.left = Math.max(6, Math.min(x + 12, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = Math.max(y - tip.offsetHeight - 10, 8) + "px";
  };
  const hide = () => { tip.hidden = true; };
  el.addEventListener("pointermove", show); el.addEventListener("pointerleave", hide);
  el.addEventListener("focus", show); el.addEventListener("blur", hide);
  return el;
}

/** Sortable table that renders 100 rows at a time. cols: {t, cell, sort, num} */
function table(cols, rows, start) {
  let by = start ?? -1, down = start !== undefined && cols[start].num, shown = 100;
  const head = h("tr"), body = h("tbody"), foot = h("div", { class: "more" });
  function draw() {
    const list = by < 0 ? rows : [...rows].sort((a, b) => {
      const x = cols[by].sort(a), y = cols[by].sort(b);
      const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y));
      return down ? -c : c;
    });
    head.replaceChildren(...cols.map((c, i) => h("th", { class: c.num && "num", "aria-sort": i === by ? (down ? "descending" : "ascending") : null },
      c.sort ? h("button", { type: "button", onclick: () => { down = i === by ? !down : !!c.num; by = i; draw();
        head.children[i].firstChild.focus(); } },  // the buttons were redrawn
        c.t + (i === by ? (down ? " ↓" : " ↑") : "")) : c.t)));
    body.replaceChildren(...list.slice(0, shown).map(r => h("tr", {}, cols.map(c => h("td", { class: c.num && "num" }, c.cell(r))))));
    foot.replaceChildren();
    if (list.length > shown) foot.append(
      h("button", { type: "button", onclick: () => { shown += 200; draw(); } }, "Show more"),
      h("span", { class: "muted small" }, `Showing ${fmt(shown)} of ${fmt(list.length)}`));
  }
  draw();
  if (!rows.length) return h("p", { class: "muted" }, "Nothing matches these filters.");
  return h("div", {}, h("div", { class: "scroll" }, h("table", {}, h("thead", {}, head), body)), foot);
}

const studentCols = () => [
  { t: "Roll number", cell: r => h("span", { class: "roll" }, r), sort: r => r },
  { t: "Name", cell: studentLink, sort: r => D.students[r].name.toLowerCase() },
  { t: "Status", cell: r => statusChip(D.students[r]), sort: r => isSel(D.students[r]) ? dayKey(D.students[r].selected[0].day) : 99 },
  { t: "Company (inferred)", cell: r => likelyCell(D.students[r]) },
];

// ------------------------------------------------------------------ charts

function panel(title, note, chart, head, rows) {
  const tbl = h("div", { class: "scroll", hidden: true }, h("table", {},
    h("thead", {}, h("tr", {}, head.map((t, i) => h("th", { class: i && "num" }, t)))),
    h("tbody", {}, rows.map(r => h("tr", {}, r.map((c, i) => h("td", { class: i && "num" }, String(c))))))));
  const btn = h("button", { class: "link small", type: "button", onclick: () => {
    tbl.hidden = !tbl.hidden; chart.hidden = !tbl.hidden; btn.textContent = tbl.hidden ? "Show as table" : "Show as chart";
  } }, "Show as table");
  return h("section", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", {}, title), btn), h("p", {}, note), chart, tbl);
}

/** items: {label, value, text, tip} */
function columns(items, axisName) {
  const max = Math.max(...items.map(i => i.value), 1);
  return h("div", {},
    h("div", { class: "cols" }, items.map(i => hover(h("div", { class: "c", tabindex: 0, "aria-label": i.tip },
      h("em", {}, i.text ?? String(i.value)), h("i", { style: { height: (i.value / max * 88) + "%" } })), i.tip))),
    h("div", { class: "axis", "aria-hidden": "true" }, items.map(i => h("span", {}, i.label))),
    h("p", { class: "axis-name" }, axisName));
}

// ------------------------------------------------------------------- pages

function overview() {
  const all = Object.entries(D.students), sel = all.filter(([, s]) => isSel(s));
  const intv = all.filter(([, s]) => interviewed(s)), open = intv.filter(([, s]) => !isSel(s));
  const firms = Object.values(D.companies);
  const last = D.posts[D.posts.length - 1];

  const byDay = D.days.filter(d => d.selected.length).map(d => ({ label: d.day || "?", value: d.first, tip: `${dayName(d.day)}: ${plural(d.first, "student")}` }));
  const progs = ["B.Tech / DD", "Master's", "M.Sc", "PhD"].map(p => {
    const g = intv.filter(([, s]) => s.programme === p);
    return { p, n: g.length, y: g.filter(([, s]) => isSel(s)).length };
  });
  const pmax = Math.max(...progs.map(x => x.n), 1);
  const buckets = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 6], [7, 9], [10, 14], [15, 999]].map(([a, b]) => {
    const g = all.filter(([, s]) => {
      const n = new Set(s.events.filter(e => e.stage === "interview" && e.status === "shortlist").map(e => e.company)).size;
      return n >= a && n <= b;
    });
    const y = g.filter(([, s]) => isSel(s)).length;
    return { label: b === 999 ? a + "+" : a === b ? String(a) : `${a}–${b}`, n: g.length, y, pct: g.length ? Math.round(100 * y / g.length) : 0 };
  });
  const top = Object.entries(D.companies).sort((a, b) => b[1].interview - a[1].interview).slice(0, 12);
  const tmax = top.length ? top[0][1].interview : 1;

  return [
    h("h1", {}, "Placement season 2026–27"),
    h("p", { class: "muted" }, `From ${fmt(D.posts.length)} blog posts, up to ${when(last.date)}.`),
    lookup(),
    h("div", { class: "tiles" },
      h("a", { class: "tile", href: "#/students?status=yes" }, h("b", {}, fmt(sel.length)), h("span", {}, "students on a selection list")),
      h("a", { class: "tile", href: "#/students?status=no&stage=interview" }, h("b", {}, fmt(open.length)), h("span", {}, "had an interview list, not selected yet")),
      h("a", { class: "tile", href: "#/students?status=no" }, h("b", {}, fmt(all.length - sel.length)), h("span", {}, "on any list, not selected yet")),
      h("a", { class: "tile", href: "#/companies" }, h("b", {}, fmt(firms.length)), h("span", {}, "companies on the blog")),
      h("a", { class: "tile", href: "#/companies?show=interview" }, h("b", {}, fmt(firms.filter(c => c.interview + c.waitlist).length)), h("span", {}, "companies with a readable interview list"))),
    h("div", { class: "grid" },
      panel("Students selected, by placement day", "Each student is counted once, on the first day they were listed for.",
        columns(byDay, "Placement day (2.1 is Day 2, slot 1)" + (D.days.some(d => !d.day) ? "; ? is a list that gives no day" : "")), ["Day", "Students"], byDay.map(x => [x.label, x.value])),
      panel("Selection share by number of interview shortlists", "Share of students selected, by how many companies shortlisted them for interview.",
        columns(buckets.map(b => ({ label: b.label, value: b.pct, text: b.pct + "%", tip: `${b.label} shortlist(s): ${b.y} of ${b.n} students selected` })), "Companies that shortlisted the student"),
        ["Companies", "Students", "Selected", "Share"], buckets.map(b => [b.label, b.n, b.y, b.pct + "%"])),
      panel("Selected, by programme", "Students who were on at least one interview list. Programme is read from the roll number.",
        h("div", {}, h("div", { class: "legend" }, h("span", {}, h("i"), "Selected"), h("span", {}, h("i", { class: "rest" }), "Not selected yet")),
          progs.map(x => hover(h("div", { class: "hbar", tabindex: 0 }, h("span", {}, x.p), h("div", { class: "track" },
            h("i", { class: "joined", style: { width: x.y / pmax * 80 + "%" } }), h("i", { class: "rest", style: { width: (x.n - x.y) / pmax * 80 + "%" } }),
            h("em", {}, x.n ? Math.round(100 * x.y / x.n) + "%" : "–"))), `${x.p}: ${x.y} selected, ${x.n - x.y} not yet, ${x.n} in all`))),
        ["Programme", "On an interview list", "Selected"], progs.map(x => [x.p, x.n, x.y])),
      panel("Longest interview shortlists", "Students shortlisted for interview, waitlists not included.",
        h("div", {}, top.map(([k, c]) => hover(h("a", { class: "hbar", href: "#/company/" + encodeURIComponent(k) }, h("span", {}, c.name),
          h("div", { class: "track" }, h("i", { style: { width: c.interview / tmax * 86 + "%" } }), h("em", {}, String(c.interview)))),
          `${c.name}: ${c.interview} shortlisted, ${c.waitlist} waitlisted${alsoShort(c)}`))),
        ["Company", "Shortlisted", "Waitlisted"], top.map(([, c]) => [c.name, c.interview, c.waitlist]))),
  ];
}

function lookup() {
  const hits = h("div", { class: "hits", hidden: true });
  const input = h("input", { id: "find", type: "search", autocomplete: "off", placeholder: "23B9991 or a name", oninput: draw,
    onkeydown: e => { const a = hits.querySelector("a"); if (e.key === "Enter" && a) location.hash = a.getAttribute("href"); } });
  function draw() {
    const q = input.value.trim().toLowerCase();
    hits.hidden = q.length < 2;
    if (hits.hidden) return hits.replaceChildren();  // or Enter would open an old result
    const found = Object.entries(D.students).filter(([r, s]) => r.toLowerCase().startsWith(q) || s.name.toLowerCase().includes(q)).slice(0, 8);
    hits.replaceChildren(...(found.length ? found.map(([r, s]) => h("a", { href: "#/student/" + r },
      h("span", {}, h("span", { class: "roll" }, r), "  ", s.name), statusChip(s)))
      : [h("p", { class: "muted" }, "Not on any list the blog has published so far.")]));
  }
  return h("div", { class: "lookup" }, h("label", { for: "find" }, "Look up a roll number or name"), input, hits);
}

/** The Students and Companies pages as last seen, filters included, for the back links. */
const lastSeen = { students: "#/students", companies: "#/companies" };
function remember(page) { if (page in lastSeen) lastSeen[page] = location.hash; }

/** Filter bar whose state lives in the address, so a view can be bookmarked. */
function filterBar(params, defs, onchange) {
  return h("div", { class: "filters" }, defs.map(f => {
    const set = e => { e.target.value ? params.set(f.key, e.target.value) : params.delete(f.key);
      history.replaceState(null, "", location.hash.split("?")[0] + (params.size ? "?" + params : ""));
      remember(location.hash.split(/[/?]/)[1]); onchange(); };
    const el = f.options ? h("select", { onchange: set }, f.options.map(([v, t]) => h("option", { value: v, selected: (params.get(f.key) || "") === v }, t)))
                         : h("input", { type: "search", placeholder: f.hint, value: params.get(f.key) || "", oninput: set });
    return h("label", {}, f.label, el);
  }));
}

function students(params) {
  const out = h("div"), count = h("p", { class: "muted" });
  const years = [...new Set(Object.values(D.students).map(s => s.year))].sort().reverse();
  const draw = () => {
    const q = (params.get("q") || "").toLowerCase();
    const rows = Object.entries(D.students).filter(([r, s]) =>
      (!q || r.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)) &&
      (!params.get("status") || (params.get("status") === "yes") === isSel(s)) &&
      (!params.get("stage") || s.events.some(e => e.stage === params.get("stage"))) &&
      (!params.get("prog") || s.programme === params.get("prog")) &&
      (!params.get("year") || s.year === params.get("year"))).map(([r]) => r);
    count.textContent = `${plural(rows.length, "student")}, ${fmt(rows.filter(r => isSel(D.students[r])).length)} selected`;
    const n = (r, st) => new Set(D.students[r].events.filter(e => e.stage === st).map(e => e.company)).size;
    out.replaceChildren(table([...studentCols(),
      { t: "Tests", num: true, cell: r => String(n(r, "test")), sort: r => n(r, "test") },
      { t: "Interview lists", num: true, cell: r => String(n(r, "interview")), sort: r => n(r, "interview") }], rows, 0));
  };
  const bar = filterBar(params, [
    { key: "q", label: "Roll number or name", hint: "23B9991 or a name" },
    { key: "status", label: "Status", options: [["", "All"], ["yes", "Selected"], ["no", "Not on a selection list"]] },
    { key: "stage", label: "Was on a list for", options: [["", "Any stage"], ["interview", "Interview"], ["gd", "Group discussion"], ["assignment", "Assignment"], ["test", "Test"], ["listed", "Stage not stated"]] },
    { key: "prog", label: "Programme", options: [["", "All"], ...["B.Tech / DD", "Master's", "M.Sc", "PhD"].map(x => [x, x])] },
    { key: "year", label: "Joined in", options: [["", "Any year"], ...years.map(y => [y, y])] }], draw);
  draw();
  return [h("h1", {}, "Students"),
    h("p", { class: "muted" }, "Everyone whose roll number appears on a list. “Not on a selection list” does not prove someone is unplaced: they may have a pre-placement offer, have opted out, or their result may not be posted yet."),
    bar, count, out];
}

function student(roll) {
  const s = D.students[roll];
  if (!s) return [h("h1", {}, roll), h("p", {}, "This roll number is not on any list the blog has published so far.")];
  const tests = s.events.filter(e => e.stage !== "interview"), ints = s.events.filter(e => e.stage === "interview");
  const cols = [
    { t: "Date", cell: e => when(e.date), sort: e => e.date },
    { t: "Company", cell: e => companyLink(e.company), sort: e => cname(e.company) },
    { t: "Stage", cell: e => STAGE[e.stage], sort: e => STAGE_ORDER.indexOf(e.stage) },
    { t: "List", cell: e => e.status === "waitlist" ? "Waitlist" : "Shortlist", sort: e => e.status },
    { t: "Role", cell: e => e.jobs.length ? e.jobs.map(j => /^\d/.test(j) ? "Job " + j : j).join("; ") : "–" },
    { t: "Source", cell: e => postLink(e.post) }];
  const nc = l => new Set(l.map(e => e.company)).size;
  return [
    h("p", {}, h("a", { href: lastSeen.students }, "← Students")),
    h("h1", {}, s.name || "(name not given)"),
    h("p", { class: "muted" }, h("span", { class: "roll" }, roll), ` · ${s.programme}, joined ${s.year}`),
    h("section", { class: "panel" },
      h("p", { class: "verdict", style: { color: "var(--ink)" } }, statusChip(s)),
      isSel(s) ? [
        s.selected.map(x => h("p", { style: { fontSize: "15px", color: "var(--ink)" } }, `Listed in the ${x.day ? `Day ${x.day} ` : ""}${x.final ? "final" : "interim"} selections on ${when(x.date)}${x.day ? "" : ", which do not say for which day"}. `, postLink(x.post))),
        h("p", {}, "Company: ", likelyCell(s, true), ". The blog does not name it. This is worked out from which companies interviewed that day and had this student on an interview list.",
          s.likely.some(dayIsGuess) && " “Estimated day” means the blog never gave that company’s interview day, so it was guessed from when its lists were posted, give or take a day.")]
        : h("p", {}, "No selection list on the blog names this student so far.")),
    h("h2", {}, `Interview lists: ${plural(nc(ints), "company", "companies")}`),
    ints.length ? table(cols, ints, 0) : h("p", { class: "muted" }, "None."),
    h("h2", {}, `Earlier rounds: ${plural(nc(tests), "company", "companies")}`),
    tests.length ? table(cols, tests, 0) : h("p", { class: "muted" }, "None.")];
}

function companies(params) {
  const out = h("div"), count = h("p", { class: "muted" });
  const draw = () => {
    const q = (params.get("q") || "").toLowerCase(), d = params.get("day"), show = params.get("show");
    const rows = Object.entries(D.companies).filter(([, c]) =>
      (!q || (c.name + " " + c.variants.join(" ")).toLowerCase().includes(q)) && (!d || c.days.some(x => x === d || x.startsWith(d + "."))) &&
      (!show || (show === "interview" ? c.interview + c.waitlist > 0 : c.jaf && !(c.interview + c.waitlist))));
    count.textContent = plural(rows.length, "company", "companies");
    const num = (t, k) => ({ t, num: true, cell: ([, c]) => c[k] ? fmt(c[k]) : "–", sort: ([, c]) => c[k] });
    out.replaceChildren(table([
      { t: "Company", cell: ([k]) => companyLink(k), sort: ([, c]) => c.name.toLowerCase() },
      { t: "Interview day", cell: ([, c]) => c.days.join(", ") || "–", sort: ([, c]) => c.days.length ? dayKey(c.days[0]) : 99 },
      { t: "JAF opened", cell: ([, c]) => day(c.jaf), sort: ([, c]) => c.jaf || "9" },
      { t: "CPI cutoff", cell: ([, c]) => c.cpi || "–", sort: ([, c]) => parseFloat(c.cpi) || 0 },
      num("Test list", "test"), num("GD list", "gd"), num("Interview shortlist", "interview"), num("Interview waitlist", "waitlist"), num("Posts", "posts"),
    ], rows, 6));
  };
  // "1" as well as "1.1" and "1.2", so a whole day can be picked
  const days = [...new Set(Object.values(D.companies).flatMap(c => c.days.flatMap(d => [d.split(".")[0], d])))].sort((a, b) => dayKey(a) - dayKey(b));
  const bar = filterBar(params, [
    { key: "q", label: "Company", hint: "Name" },
    { key: "day", label: "Interview day", options: [["", "Any day"], ...days.map(d => [d, "Day " + d])] },
    { key: "show", label: "Show", options: [["", "All"], ["interview", "With an interview list"], ["none", "JAF opened, no interview list"]] }], draw);
  draw();
  return [h("h1", {}, "Companies"),
    h("p", { class: "muted" }, "Counts are the students named on each company’s lists. The blog says who was invited to interview, not how many interviews took place. A student can be on both the shortlist and the waitlist, for example for different roles."), bar, count, out];
}

function company(key) {
  const c = D.companies[key];
  if (!c) return [h("h1", {}, "Company not found")];
  const groups = new Map();
  for (const [r, s] of Object.entries(D.students)) for (const e of s.events) if (e.company === key) {
    const g = e.stage + "|" + e.status;
    groups.has(g) || groups.set(g, new Set()); groups.get(g).add(r);
  }
  const order = [...groups].sort((a, b) => STAGE_ORDER.indexOf(b[0].split("|")[0]) - STAGE_ORDER.indexOf(a[0].split("|")[0]) || a[0].localeCompare(b[0]));
  const sole = Object.keys(D.students).filter(r => D.students[r].likely.length === 1 && D.students[r].likely[0] === key);
  const some = Object.keys(D.students).filter(r => D.students[r].likely.length > 1 && D.students[r].likely.includes(key));
  const fact = (t, v) => h("div", {}, h("dt", {}, t), h("dd", {}, v));
  const names = l => h("ul", { class: "namelist" }, l.map(r => h("li", {}, h("span", { class: "roll" }, r), " ", studentLink(r))));
  return [
    h("p", {}, h("a", { href: lastSeen.companies }, "← Companies")),
    h("h1", {}, c.name),
    c.variants.length > 1 && h("p", { class: "muted small" }, "Also written as: " + c.variants.filter(v => v !== c.name).join("; ")),
    h("dl", { class: "facts" }, fact("Interview day", c.days.map(d => "Day " + d).join(", ") || (c.likely_any ? "Not posted, estimated" : "Not posted")), fact("JAF opened", day(c.jaf)),
      fact("JAF deadline", c.deadline || "Not mentioned"),
      fact("CPI cutoff", c.cpi || "Not mentioned"), fact("Interview shortlist", fmt(c.interview)), fact("Interview waitlist", fmt(c.waitlist) + alsoShort(c)), fact("Test list", fmt(c.test))),
    c.jobs.length > 0 && h("section", { class: "panel" }, h("h2", {}, "Roles"), h("ul", {}, c.jobs.map(j => h("li", {}, (j.code ? `Job ${j.code}: ` : "") + j.role)))),
    sole.length + some.length > 0 && h("section", { class: "panel" }, h("h2", {}, "Who may have been selected here"),
      h("p", {}, "Worked out, not stated by the blog: students selected for a day this company interviewed, who were on its interview list.",
        dayIsGuess(key) && " Its interview day was never posted, so it is estimated from when its lists were posted, give or take a day."),
      sole.length > 0 && [h("h2", {}, `Only this company fits: ${sole.length}`), names(sole)],
      some.length > 0 && h("details", { style: { marginTop: "14px" } }, h("summary", {}, `This is one of several that fit: ${some.length}`), names(some))),
    order.map(([g, set]) => {
      const [st, status] = g.split("|"), rows = [...set], y = rows.filter(r => isSel(D.students[r])).length;
      return h("details", { class: "panel", open: st === "interview" && status !== "waitlist" },
        h("summary", {}, h("b", {}, `${STAGE[st]} ${status}`), ` · ${plural(rows.length, "student")}, ${y} selected somewhere`), h("div", { style: { marginTop: "12px" } }, table(studentCols(), rows, 0)));
    }),
    h("h2", {}, "Posts"), postList(D.posts.filter(p => p.companies.includes(key)).reverse())];
}

function days(which) {
  const d = D.days.find(x => (x.day || "none") === which) || D.days[0];
  if (!d) return [h("h1", {}, "Days"), h("p", {}, "No selection lists have been posted yet.")];
  return [h("h1", {}, dayName(d.day)),
    h("p", { class: "muted" }, d.selected.length
      ? `${plural(d.selected.length, "student")} on the ${d.day ? `Day ${d.day} selection lists, including later extensions` : "selection lists that do not give a day, and on no other"}.`
      : `No Day ${d.day} selection list has been posted yet.`),
    h("div", { class: "daypick" }, D.days.map(x => h("a", { href: "#/days/" + (x.day || "none"), "aria-current": x === d ? "page" : null }, dayName(x.day)))),
    d.day && h("section", { class: "panel" }, h("h2", {}, `Companies interviewing: ${d.companies.length || "not posted"}`),
      d.companies.length ? h("p", { style: { color: "var(--ink)", maxWidth: "none" } }, joinNodes(d.companies.map(companyLink), " · "))
                         : h("p", {}, "The blog has no day list or floor plan for this day.")),
    d.selected.length > 0 && table(studentCols(), d.selected, 1)];
}

function postList(list) {
  let drawn = 0;
  const box = h("div"), more = h("div", { class: "more" });
  const draw = shown => {  // only adds, so posts already open stay open
    box.append(...list.slice(drawn, shown).map(p => {
      const d = h("details", { class: "post", ontoggle: () => {
        if (d.open && d.children.length === 1) d.append(h("div", { class: "body" }, p.text || "(no text)", "\n\n", postLink(p.id)));
      } }, h("summary", {}, h("time", {}, when(p.date)), h("b", {}, p.title || "(untitled)"), h("span", { class: "chip" }, KIND[p.kind])));
      return d;
    }));
    drawn = shown;
    more.replaceChildren(...(list.length > shown ? [h("button", { type: "button", onclick: () => draw(shown + 100) }, "Show more"),
      h("span", { class: "muted small" }, `Showing ${shown} of ${fmt(list.length)}`)] : []));
  };
  draw(40);
  return h("div", {}, box, more);
}

function posts(params) {
  const out = h("div"), count = h("p", { class: "muted" });
  const draw = () => {
    const q = (params.get("q") || "").toLowerCase(), k = params.get("kind");
    const list = D.posts.filter(p => (!k || p.kind === k) && (!q || (p.title + "\n" + p.text).toLowerCase().includes(q))).reverse();
    count.textContent = plural(list.length, "post");
    out.replaceChildren(list.length ? postList(list) : h("p", { class: "muted" }, "Nothing matches these filters."));
  };
  const bar = filterBar(params, [{ key: "q", label: "Search titles and text", hint: "Company, venue, roll number" },
    { key: "kind", label: "Type", options: [["", "All"], ...Object.entries(KIND)] }], draw);
  draw();
  return [h("h1", {}, "Posts"), bar, count, out];
}

function notes() {
  const sel = Object.values(D.students).filter(isSel), n = k => sel.filter(s => k(s.likely.length)).length;
  const li = (b, t) => h("p", {}, h("b", {}, b + " "), t);
  return [h("h1", {}, "Data notes"),
    h("section", { class: "panel" }, h("h2", {}, "How to read the numbers"), h("div", { style: { marginTop: "10px" } },
      li("Selected", "is stated by the blog, in its Interim and Final Selections posts."),
      li("Company", `is inferred, because those posts never name it. Of ${sel.length} selected students, exactly one company fits for ${n(x => x === 1)}, several fit for ${n(x => x > 1)}, and none fits for ${n(x => x === 0)}. For ${sel.filter(s => s.likely.length === 1 && dayIsGuess(s.likely[0])).length} of the single matches, the company’s interview day is itself an estimate. Even a single match can be wrong, for example after a walk-in that was never posted. These guesses have not been checked against real offers.`),
      li("Not on a selection list", "is not the same as unplaced. Pre-placement offers, opting out and late results are not visible here. Students who never appeared on any list are missing entirely."),
      li("Interview day", "comes from day lists and floor plans. For companies in neither, the inference uses the dates of their interview lists, give or take a day."),
      li("Unlabelled shortlists", "posted after interviews began are counted as interview shortlists."),
      li("Programme and joining year", "are read from the roll number’s format."))),
    h("h2", {}, `Problems found in the posts: ${D.issues.length}`),
    table([{ t: "Post", cell: i => postById.get(i.post).title, sort: i => postById.get(i.post).title },
      { t: "What happened", cell: i => i.text, sort: i => i.kind }, { t: "Source", cell: i => postLink(i.post) }], D.issues, 1)];
}

const FACT = { days: "Interview day", deadline: "JAF deadline", cpi: "CPI cutoff" };

function whatsNew() {
  const title = h("h1", {}, "What’s new");
  if (!N) return [title, h("p", {}, "Nothing to compare yet. This page fills in the first time a sync finds something new.")];
  const has = l => l.filter(x => D.students[x.roll]);
  const people = l => l.map(r => D.students[r] ? h("span", {}, h("span", { class: "roll" }, r), " ", studentLink(r)) : r);
  const firm = k => D.companies[k] ? companyLink(k) : k;
  const section = (t, n, ...body) => n > 0 && h("section", {}, h("h2", { style: { marginTop: "26px" } }, `${t}: ${fmt(n)}`), body);
  const text = v => (Array.isArray(v) ? v.join(", ") : v) || "not mentioned";
  const lists = [...N.lists].sort((a, b) => STAGE_ORDER.indexOf(b.stage) - STAGE_ORDER.indexOf(a.stage) || cname(a.company).localeCompare(cname(b.company)));
  const picked = has(N.selected), postsOf = ids => D.posts.filter(p => ids.includes(p.id)).reverse();
  return [title,
    h("p", { class: "muted" }, `Found on ${when(N.found)}, compared with the data that ended at ${when(N.since)}.`),
    section("Newly on a selection list", picked.length, table([
      { t: "Roll number", cell: x => h("span", { class: "roll" }, x.roll), sort: x => x.roll },
      { t: "Name", cell: x => studentLink(x.roll), sort: x => D.students[x.roll].name.toLowerCase() },
      { t: "Day", cell: x => dayName(x.day), sort: x => dayKey(x.day) },
      { t: "Company (inferred)", cell: x => likelyCell(D.students[x.roll]) }], picked, 2)),
    section("No longer on a selection list", N.unselected.length, h("ul", {}, N.unselected.map(x => h("li", {}, people([x.roll]), `, ${dayName(x.day)}`)))),
    section("New companies", N.companies_new.length, h("p", { style: { maxWidth: "none" } }, joinNodes(N.companies_new.map(firm), " · "))),
    section("Lists that changed", lists.length, lists.map(x => h("details", { class: "post" },
      h("summary", {}, h("b", {}, firm(x.company), `, ${STAGE[x.stage].toLowerCase()} ${x.status}`), x.new && h("span", { class: "chip yes" }, "New list"),
        h("span", { class: "muted small" }, [x.added.length && `${x.added.length} added`, x.removed.length && `${x.removed.length} removed`].filter(Boolean).join(", "))),
      h("div", { class: "body" }, [["Added", x.added], ["Removed", x.removed]].map(([t, l]) => l.length > 0 && [h("b", {}, t),
        h("ul", { class: "namelist" }, people(l).map(p => h("li", {}, p)))]))))),
    section("Company details that changed", N.facts.length, table([
      { t: "Company", cell: x => firm(x.company), sort: x => cname(x.company).toLowerCase() },
      { t: "Detail", cell: x => FACT[x.fact], sort: x => x.fact },
      { t: "Before", cell: x => text(x.before) }, { t: "Now", cell: x => text(x.after) }], N.facts, 0)),
    section("New posts", N.posts_new.length, postList(postsOf(N.posts_new))),
    section("Edited posts", N.posts_edited.length, postList(postsOf(N.posts_edited))),
    section("Removed posts", N.posts_removed.length, h("ul", {}, N.posts_removed.map(p => h("li", {}, `${p.title}, posted ${day(p.date)}`))))];
}

// ----------------------------------------------------------------- routing

function route() {
  tip.hidden = true;
  if (!D) return;
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const [page, arg] = path.split("/").map(decodeURIComponent);
  const params = new URLSearchParams(query || "");
  remember(page);
  const pages = { "": overview, students, companies, posts, notes, new: whatsNew, days: () => days(arg), student: () => student((arg || "").toUpperCase()), company: () => company(arg) };
  view.replaceChildren(...(pages[page] || overview)(params).flat(Infinity).filter(Boolean));
  const tab = { student: "students", company: "companies" }[page] || page;
  for (const a of document.querySelectorAll("#nav a"))
    a.getAttribute("href") === "#/" + tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  const tabs = document.getElementById("nav"), on = tabs.querySelector("[aria-current]");
  if (on) tabs.scrollLeft = on.offsetLeft - tabs.offsetLeft - 40;  // on a phone the tabs scroll sideways
  document.title = (view.querySelector("h1")?.textContent || "") + " – Placement viewer";
  scrollTo(0, 0);
}

// -------------------------------------------------------------------- sync

const banner = document.getElementById("banner"), syncBtn = document.getElementById("sync");

const button = (text, onclick) => h("button", { type: "button", onclick }, text);

/** Show a message under the header, optionally with a button or link. */
function say(...parts) {
  banner.hidden = false;
  banner.replaceChildren(...parts.filter(Boolean));
}

async function getJson(url, options) {
  const r = await fetch(url, options);
  if (!r.ok && r.status !== 409) throw new Error(`the server answered ${r.status}`);  // 409: a sync is already running
  return r.json();
}

async function startSync(login = false) {
  syncBtn.disabled = true;
  say("Starting…");
  try {
    await getJson("/api/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login }) });
  } catch (e) {
    syncBtn.disabled = false;
    say(`Sync could not start: ${e.message}. Check that the local server is running. `, button("Try again", () => startSync(login)));
    return;
  }
  poll();
}

async function poll() {
  let s;
  try { s = await getJson("/api/status"); }
  catch { syncBtn.disabled = false; say("The local server is not answering. Start it again, then ", button("check again", poll)); return; }
  syncBtn.disabled = s.running;
  if (s.running) { say(s.step); setTimeout(poll, 1000); }
  else if (s.need_login) say(s.error + " ", button("Sign in with IITB SSO", () => startSync(true)));
  else if (s.error) say("Sync failed. " + s.error + " ", button("Try again", () => startSync()));
  else if (s.result && await load()) say(syncSummary(s.result), s.result.changed && h("a", { href: "#/new" }, " See what changed"));
}

function syncSummary(r) {
  const news = [r.new && plural(r.new, "new post"), r.edited && `${r.edited} edited`, r.removed && `${r.removed} removed`].filter(Boolean);
  const f = r.files || {};
  return (news.length ? `Synced: ${news.join(", ")}.` : "Synced. Nothing new on the blog.") +
    (f.new_failed ? ` ${plural(f.new_failed, "linked file")} could not be downloaded; see Data notes.` : "");
}

/** Fetch the dataset and draw it. On failure the page already shown stays. */
async function load() {
  let d;
  try {
    d = await getJson("/api/data");
    if (!d.empty && !Array.isArray(d.posts)) throw new Error("the saved data is damaged");
  } catch (e) {
    const parts = [`The data could not be loaded: ${e.message}. `, button("Try again", async () => { if (await load()) banner.hidden = true; })];
    if (D) say(...parts); else view.replaceChildren(h("h1", {}, "Something went wrong"), h("p", {}, ...parts));
    return false;
  }
  if (d.empty) {
    view.replaceChildren(h("h1", {}, "No data yet"), h("p", {}, "Sign in once to download the placement blog. A browser window opens for the IITB login and closes by itself."),
      button("Sign in and download", () => startSync(true)));
    return false;
  }
  if (!d.posts.length) {
    view.replaceChildren(h("h1", {}, "No posts yet"), h("p", {}, "The last sync found no posts on the placement blog. Press Sync to look again."));
    return true;
  }
  D = d;
  N = await getJson("/api/changes").then(c => c.empty ? null : c, () => null);
  postById = new Map(D.posts.map(p => [p.id, p]));
  document.getElementById("synced").textContent = "Updated " + when(D.built);
  route();
  return true;
}

syncBtn.addEventListener("click", () => startSync());
addEventListener("hashchange", () => { route(); view.focus({ preventScroll: true }); });
load().then(async () => {  // the page may have been reloaded in the middle of a sync
  try { if ((await getJson("/api/status")).running) poll(); } catch { /* load() has already said so */ }
});
