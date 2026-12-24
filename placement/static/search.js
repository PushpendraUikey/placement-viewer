"use strict";
/* The search window: Ctrl/Cmd + K, or any search button. Nothing typed here is stored. */

const MAX_HITS = 6, KEYS = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";
let searchIndex = { students: [], companies: [] };
const flat = t => t.toLowerCase().replace(/\s+/g, " ").trim();

function indexForSearch() {
  searchIndex = {
    students: Object.entries(D.students).map(([r, s]) => ({ id: r, words: [flat(r), flat(s.name)].filter(Boolean) })),
    companies: Object.entries(D.companies).map(([k, c]) => ({ id: k, words: [c.name, ...c.variants].map(flat) })),
  };
}

/** 0 exact, 1 starts with it, 2 a later word starts with it, 3 contains it; Infinity if not at all. */
function rank(words, q) {
  return Math.min(Infinity, ...words.map(w => w === q ? 0 : w.startsWith(q) ? 1 : w.includes(" " + q) ? 2 : w.includes(q) ? 3 : Infinity));
}
function find(list, q) {
  return list.map(x => ({ ...x, rank: rank(x.words, q) })).filter(x => x.rank < Infinity)
    .sort((a, b) => a.rank - b.rank || a.words.at(-1).localeCompare(b.words.at(-1)));
}

const palette = h("dialog", { class: "palette", "aria-label": "Search" });
const box = h("input", { type: "text", role: "combobox", "aria-expanded": "true", "aria-controls": "hits", "aria-autocomplete": "list", "aria-label": "Search by name, roll number or company",
  autocomplete: "off", spellcheck: "false", placeholder: "Search by name, roll number or company", oninput: () => drawHits() });
const hits = h("div", { id: "hits", role: "listbox", "aria-label": "Results" }), said = h("p", { class: "sr", role: "status" });
let active = 0;
palette.append(h("div", { class: "palette-box" }, icon("search"), box, button("Esc", () => palette.close(), "key")), hits, said,
  h("div", { class: "palette-foot" }, h("span", {}, h("kbd", {}, "↑"), h("kbd", {}, "↓"), " to move"), h("span", {}, h("kbd", {}, "Enter"), " to open"), h("span", {}, h("kbd", {}, "Esc"), " to close")));
document.body.append(palette);

const options = () => [...hits.querySelectorAll("[role=option]")];
function activate(i) {
  const all = options();
  active = all.length ? (i + all.length) % all.length : 0;
  all.forEach((o, j) => o.setAttribute("aria-selected", String(j === active)));
  if (all.length) { box.setAttribute("aria-activedescendant", all[active].id); all[active].scrollIntoView({ block: "nearest" }); }
  else box.removeAttribute("aria-activedescendant");
}

function drawHits() {
  const q = flat(box.value);
  if (!D || q.length < 2) {
    hits.replaceChildren(h("p", { class: "muted" }, D ? "Type at least two letters or digits." : "No data yet. Sync first, then search."));
    said.textContent = "";
    return activate(0);
  }
  const groups = [
    { t: "Students", all: find(searchIndex.students, q), url: "#/students?q=", row: x => ["#/student/" + x.id, [h("span", {}, D.students[x.id].name || "(name not given)", " ", roll(x.id)), statusChip(D.students[x.id])]] },
    { t: "Companies", all: find(searchIndex.companies, q), url: "#/companies?q=", row: x => [companyUrl(x.id), [h("span", {}, cname(x.id)),
      muted(D.companies[x.id].days.length ? D.companies[x.id].days.map(dayName).join(", ") : "Interview day not posted")]] },
  ].filter(g => g.all.length).sort((a, b) => a.all[0].rank - b.all[0].rank);  // the closest match decides which group is first
  let id = 0;
  const option = (href, kids, cls = "") => h("a", { role: "option", id: "hit-" + id++, class: "hit " + cls, href, tabindex: -1, onclick: () => palette.close(),
    onpointermove: e => activate(options().indexOf(e.currentTarget)) }, kids);
  hits.replaceChildren(...groups.map(g => h("div", { role: "group", "aria-label": g.t }, h("h3", { "aria-hidden": "true" }, g.t, h("span", {}, fmt(g.all.length))),
    g.all.slice(0, MAX_HITS).map(x => option(...g.row(x))),
    g.all.length > MAX_HITS && option(g.url + encodeURIComponent(box.value.trim()), `See all ${fmt(g.all.length)} in ${g.t}`, "all"))),
    ...(groups.length ? [] : [h("p", { class: "muted" }, "No student or company on the blog’s lists matches. Someone missing here may still have been placed.")]));
  said.textContent = groups.length ? groups.map(g => plural(g.all.length, g.t.toLowerCase().replace(/ies$/, "y").replace(/s$/, ""), g.t.toLowerCase())).join(", ") : "No results";
  activate(0);
}

box.addEventListener("keydown", e => {
  if (e.isComposing) return;
  if (e.key === "ArrowDown") { e.preventDefault(); activate(active + 1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); activate(active - 1); }
  else if (e.key === "Enter") { e.preventDefault(); options()[active]?.click(); }
});
palette.addEventListener("click", e => { if (e.target === palette) palette.close(); });   // a click outside the box

/** The browser gives focus back to the element that opened the window when it closes. */
function openSearch() {
  if (palette.open) return;
  hideTip();
  box.value = "";
  drawHits();
  palette.showModal();
  box.focus();
}
addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); }
});
const searchField = () => h("button", { type: "button", class: "search-field", onclick: openSearch, "aria-haspopup": "dialog", "aria-keyshortcuts": "Control+K Meta+K" },
  icon("search"), h("span", {}, "Search by name, roll number or company"), h("kbd", {}, KEYS));
