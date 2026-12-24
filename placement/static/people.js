"use strict";
/* Students, Companies, and the page of one student or company. */

const studentCols = (statusTitle = "Status", cap) => [
  { t: "Roll number", at: "b", cell: roll, sort: r => r },
  { t: "Name", at: "a", cell: studentLink, sort: r => D.students[r].name.toLowerCase() },
  { t: statusTitle, at: "s", cap, cell: r => statusChip(D.students[r]), sort: r => isSel(D.students[r]) ? dayKey(D.students[r].selected[0].day) : 99 },
  { t: "Possible company · Inferred", cell: matchesCell },
];

function students(params) {
  const out = h("div"), count = resultCount();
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
      { t: "Test lists", num: true, cell: r => String(n(r, "test")), sort: r => n(r, "test") },
      { t: "Interview lists", num: true, cell: r => String(n(r, "interview")), sort: r => n(r, "interview") }], rows, 0));
  };
  const bar = filterBar(params, [
    { key: "q", label: "Roll number or name", hint: "23B9991 or a name" },
    { key: "status", label: "Status", options: [["", "All"], ["yes", "Selected"], ["no", "Not on a selection list"]] },
    { key: "stage", label: "Was on a list for", options: [["", "Any stage"], ["interview", "Interview"], ["gd", "Group discussion"], ["assignment", "Assignment"], ["test", "Test"], ["listed", "Stage not stated"]] },
    { key: "prog", label: "Programme", options: [["", "All"], ...PROGRAMMES.map(x => [x, x])] },
    { key: "year", label: "Joined in", options: [["", "Any year"], ...years.map(y => [y, y])] }], count, draw);
  draw();
  return [pageHead("Students", ["Everyone whose roll number appears on a list. “Not on a selection list” does not mean unplaced. ",
    hint("They may have a pre-placement offer, have opted out, or their result may not be posted yet.")]), bar, out];
}

/** Why one company fits, from the lists the student was on. */
function matchCard(s, key) {
  const c = D.companies[key], lists = s.events.filter(e => e.company === key && e.stage === "interview");
  return h("li", {}, h("h3", {}, companyLink(key), guessMark(key)), h("ul", {},
    h("li", {}, c.days.length ? `Interviews on ${c.days.map(dayName).join(", ")}, from a day list or floor plan` : "Interview day was never posted; estimated from when its lists were posted, give or take a day"),
    lists.map(e => h("li", {}, `${e.status === "waitlist" ? "Waitlisted" : "Shortlisted"} for interview${e.jobs.length ? ", " + e.jobs.map(jobText).join("; ") : ""} · ${when(e.date)} `, postLink(e.post)))));
}
const jobText = j => /^\d/.test(j) ? "Job " + j : j;

function student(id) {
  const s = D.students[id];
  if (!s) return [backLink("students"), pageHead(id), empty("Not on any list", "This roll number is not on any list the blog has published so far.")];
  const early = s.events.filter(e => e.stage !== "interview"), ints = s.events.filter(e => e.stage === "interview");
  const cols = stage => [
    { t: "Date", at: "b", cell: e => when(e.date), sort: e => e.date },
    { t: "Company", at: "a", cell: e => companyLink(e.company), sort: e => cname(e.company) },
    ...(stage ? [{ t: "Stage", cell: e => STAGE[e.stage], sort: e => STAGE_ORDER.indexOf(e.stage) }] : []),
    { t: "List", at: "s", cell: e => e.status === "waitlist" ? chip("Waitlist", "amber") : chip("Shortlist", "blue"), sort: e => e.status },
    { t: "Role", cell: e => e.jobs.length ? e.jobs.map(jobText).join("; ") : muted("Not stated") },
    { t: "Source", cell: e => postLink(e.post) }];
  const nc = l => plural(new Set(l.map(e => e.company)).size, "company", "companies"), n = s.likely.length;
  const why = [
    "The selection posts do not name a company. These companies interviewed around the day of selection and had this student on an interview list. ",
    s.likely.some(dayIsGuess) && "“Estimated day” means the blog never gave that company’s interview day. "];
  return [
    backLink("students"),
    pageHead(s.name || "(name not given)", [roll(id), ` · ${s.programme} · Joined ${s.year}`]),
    h("div", { class: "pair" },
      h("section", { class: "panel" }, h("h2", {}, "Selection"), h("p", { class: "note" }, "Stated by the blog"), statusChip(s),
        isSel(s) ? h("ul", { class: "evidence" }, s.selected.map(x => h("li", {}, h("b", {}, slotName(x.day)), h("span", {}, `${x.final ? "Final" : "Interim"} list · ${when(x.date)}`), postLink(x.post, "Open original post"))))
          : h("p", { class: "muted" }, "No selection list on the blog names this student so far. That does not mean unplaced: a pre-placement offer, opting out or a late result would not show here.")),
      h("section", { class: "panel inferred", id: "s-matches", tabindex: -1 }, h("h2", {}, "Possible company ", inferredTag()), h("p", { class: "note" }, isSel(s) && n ? why : "Worked out here, not stated by the blog"),
        !isSel(s) ? h("p", { class: "muted" }, "Nothing to match without a selection.")
          : !n ? h("p", { class: "muted" }, s.selected.some(x => x.day) ? "No company that interviewed on that day had this student on a readable interview list." : "The selection list gives no day, so companies cannot be matched to it.")
          : [h("p", {}, h("b", {}, plural(n, "possible match", "possible matches"))), h("ul", { class: "match-list" }, s.likely.slice(0, 3).map(k => matchCard(s, k))),
            n > 3 && fold("more-matches", `${n - 3} more`, () => h("ul", { class: "match-list" }, s.likely.slice(3).map(k => matchCard(s, k))), { cls: "bare" })])),
    section("interviews", `Interview lists: ${nc(ints)}`, ints.length ? table(cols(false), ints, 0, "interviews") : h("p", { class: "muted" }, "On no readable interview list.")),
    section("earlier", `Earlier rounds: ${nc(early)}`, early.length ? table(cols(true), early, 0, "earlier") : h("p", { class: "muted" }, "On no readable list for an earlier round."))];
}

function companies(params) {
  const out = h("div"), count = resultCount();
  const draw = () => {
    const q = (params.get("q") || "").toLowerCase(), d = params.get("day"), show = params.get("show");
    const rows = Object.entries(D.companies).filter(([, c]) =>
      (!q || (c.name + " " + c.variants.join(" ")).toLowerCase().includes(q)) && (!d || c.days.some(x => x === d || x.startsWith(d + "."))) &&
      (!show || (show === "interview" ? c.interview + c.waitlist > 0 : c.jaf && !(c.interview + c.waitlist))));
    count.textContent = plural(rows.length, "company", "companies");
    const num = (t, k, more) => ({ t, num: true, cell: ([, c]) => c[k] ? fmt(c[k]) : muted("–"), sort: ([, c]) => c[k], ...more });
    out.replaceChildren(table([
      { t: "Company", at: "a", cell: ([k]) => companyLink(k), sort: ([, c]) => c.name.toLowerCase() },
      { t: "Interview day", at: "b", cell: ([k, c]) => c.days.length ? c.days.map(dayName).join(", ") : c.likely_any ? guessMark(k) : muted("Not posted"), sort: ([, c]) => c.days.length ? dayKey(c.days[0]) : 99 },
      { t: "JAF opened", cell: ([, c]) => c.jaf ? day(c.jaf) : muted("–"), sort: ([, c]) => c.jaf || "9" },
      { t: "CPI cutoff", cell: ([, c]) => cpiText(c) || muted("–"), sort: ([, c]) => parseFloat(c.cpi) || 0, hint: "“No cutoff” is stated in the post. A dash means the posts do not mention one." },
      num("Test list", "test"), num("GD list", "gd"), num("Interview shortlist", "interview", { at: "s", hint: "Students named on the list. A dash means no readable list, not zero invitations." }), num("Interview waitlist", "waitlist"), num("Posts", "posts"),
    ], rows, 6));
  };
  // "1" as well as "1.1" and "1.2", so a whole day can be picked
  const days = [...new Set(Object.values(D.companies).flatMap(c => c.days.flatMap(d => [d.split(".")[0], d])))].sort((a, b) => dayKey(a) - dayKey(b));
  const bar = filterBar(params, [
    { key: "q", label: "Company", hint: "Name" },
    { key: "day", label: "Interview day", options: [["", "Any day"], ...days.map(d => [d, slotName(d)])] },
    { key: "show", label: "Show", options: [["", "All"], ["interview", "With an interview list"], ["none", "JAF opened, no interview list"]] }], count, draw);
  draw();
  return [pageHead("Companies", ["Counts are the students named on each company’s lists, not how many interviews took place. ",
    hint("A student can be on both the shortlist and the waitlist, for example for different roles.")]), bar, out];
}

function company(key) {
  const c = D.companies[key];
  if (!c) return [backLink("companies"), pageHead("Company not found"), empty("Not on the blog", "No post in the saved data names this company.")];
  const lists = new Map();         // "interview|shortlist" -> rolls
  for (const [r, s] of Object.entries(D.students)) for (const e of s.events) if (e.company === key) {
    const g = e.stage + "|" + e.status;
    lists.has(g) || lists.set(g, new Set()); lists.get(g).add(r);
  }
  const order = [...lists].sort((a, b) => STAGE_ORDER.indexOf(b[0].split("|")[0]) - STAGE_ORDER.indexOf(a[0].split("|")[0]) || a[0].localeCompare(b[0]));
  const fits = Object.keys(D.students).filter(r => D.students[r].likely.includes(key));
  const sole = fits.filter(r => D.students[r].likely.length === 1), some = fits.filter(r => D.students[r].likely.length > 1);
  const mine = D.posts.filter(p => p.companies.includes(key)).reverse(), ids = new Set(mine.map(p => p.id));
  const unread = D.issues.some(i => ids.has(i.post) && /file$/.test(i.kind));
  const fact = (t, ...v) => h("div", {}, h("dt", {}, t), h("dd", {}, v));
  const size = (n, more = "") => n ? fmt(n) + more : muted(unread ? "None readable" : "None posted");
  const names = l => h("ul", { class: "names" }, l.map(r => h("li", {}, roll(r), " ", studentLink(r))));
  const other = c.variants.filter(v => v !== c.name);

  const listFold = ([g, set]) => {
    const [st, status] = g.split("|"), rows = [...set], y = rows.filter(r => isSel(D.students[r])).length;
    return fold(g.replace("|", "-"), [h("b", {}, `${STAGE[st]} ${st === "listed" ? "· " : ""}${status}`), muted(`${fmt(rows.length)} ${status === "waitlist" ? "waitlisted" : "shortlisted"} · ${fmt(y)} appeared on a selection list somewhere`)],
      () => [h("p", { class: "note" }, "“Somewhere” means for any company. The blog does not say who was selected here."),
        table(studentCols("Selection status across all companies", "Any company"), rows, 0, g)], { open: st === "interview" && status === "shortlist" });
  };
  const late = order.filter(([g]) => g.startsWith("interview|")), early = order.filter(([g]) => !g.startsWith("interview|"));
  const label = g => g.replace("interview|", "Interview ").replace("gd|", "GD ").replace("test|", "Test ").replace("assignment|", "Assignment ").replace("listed|", "Other ");
  return [
    backLink("companies"),
    pageHead(c.name, other.length > 0 && "Also written as " + other.join("; ")),
    h("dl", { class: "panel facts" },
      fact("Interview day", c.days.length ? [c.days.map(dayName).join(", "), " ", c.days.some(d => d.includes(".")) && hint(c.days.map(d => `${d} is ${slotName(d)}.`).join(" "))] : [muted("Not posted"), c.likely_any ? guessMark(key) : ""]),
      fact("JAF opened", c.jaf ? day(c.jaf) : muted("Not posted")), fact("JAF deadline", c.deadline || muted("Not mentioned")),
      fact("CPI cutoff", cpiText(c) || muted("Not mentioned")),
      fact("Interview shortlist", size(c.interview)), fact("Interview waitlist", size(c.waitlist, alsoShort(c))), fact("Test list", size(c.test)), fact("GD list", size(c.gd))),
    jumps(companyUrl(key), [...order.map(([g, set]) => [g.replace("|", "-"), label(g), set.size]), fits.length > 0 && ["matches", "Possible matches", fits.length],
      c.jobs.length > 0 && ["roles", "Roles", c.jobs.length], ["posts", "Posts", mine.length]]),
    late.length ? late.map(listFold) : h("p", { class: "note" }, unread ? "This company’s interview list is in a file that could not be read. See its posts below." : "No interview list has been posted for this company."),
    fits.length > 0 && fold("matches", [h("b", {}, "Possible matches"), inferredTag(), muted(`${fmt(sole.length)} fit only this company · ${fmt(some.length)} also fit others`)], () => [
      h("p", { class: "note" }, "Worked out here, not stated by the blog, and not a list of people hired: students selected for a day this company interviewed, who were on its interview list.",
        dayIsGuess(key) && " Its interview day was never posted, so it is estimated from when its lists were posted, give or take a day."),
      sole.length > 0 && [h("h3", {}, `Only this company fits (${sole.length})`), names(sole)],
      some.length > 0 && [h("h3", {}, `One of several that fit (${some.length})`), names(some)]], { cls: "panel inferred" }),
    early.map(listFold),
    c.jobs.length > 0 && fold("roles", [h("b", {}, "Roles"), muted(fmt(c.jobs.length))], () => h("ul", { class: "roles" }, c.jobs.map(j => h("li", {}, j.code && h("span", { class: "muted" }, `Job ${j.code}`), h("span", {}, j.role))))),
    section("posts", `Posts (${fmt(mine.length)})`, mine.length ? postList(mine, "company") : h("p", { class: "muted" }, "Named only in a day list or floor plan."))];
}
