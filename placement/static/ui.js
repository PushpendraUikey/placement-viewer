"use strict";
/* Shared state and small building blocks. Plain JavaScript, no build step: the
   files listed in index.html share one scope.
   Everything from the blog is inserted as text nodes (never as HTML), so a post
   cannot inject anything here. */

let D = null;                      // the dataset from /api/data
let N = null;                      // what the last sync with news changed, from /api/changes
let postById = new Map();
const view = document.getElementById("view");
const tip = document.getElementById("tip");

// ---------------------------------------------------------------- elements

function fill(el, kids) {
  el.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
function props(el, p) {
  for (const [k, v] of Object.entries(p || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") for (const [name, value] of Object.entries(v)) el.style.setProperty(name, value);
    else el.setAttribute(k, v === true ? "" : v);
  }
  return el;
}
const h = (tag, p, ...kids) => fill(props(document.createElement(tag), p), kids);

const ICONS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16.2 16.2 21 21",
  sync: "M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.3l1.7-1.8M20 20v-4.5h-4.5",
  check: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8.5 12.2l2.4 2.4 4.6-4.8",
  list: "M4 6h16M4 12h9M4 18h7M15 17l2 2 4-4.5",
  building: "M5 21V4h10v17M15 10h4v11M3 21h18M8.5 8h3M8.5 12h3M8.5 16h3",
  post: "M6 3h8l4 4v14H6ZM14 3v4h4M9 12h6M9 16h6",
  right: "M9 5l7 7-7 7", down: "M5 9l7 7 7-7", arrow: "M4 12h16M14 6l6 6-6 6", left: "M20 12H4M10 6l-6 6 6 6",
  out: "M7 17 17 7M8 7h9v9", close: "M6 6l12 12M18 6 6 18",
};
function icon(name, cls = "") {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  props(svg, { viewBox: "0 0 24 24", class: "icon " + cls, "aria-hidden": "true" });
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}
const button = (label, onclick, cls = "") => h("button", { type: "button", class: "btn " + cls, onclick }, label);
const sr = text => h("span", { class: "sr" }, text);           // for screen readers only
const muted = (...kids) => h("span", { class: "muted" }, kids);

// ------------------------------------------------------------- text helpers

const fmt = n => n.toLocaleString("en-IN");
const plural = (n, one, many = one + "s") => `${fmt(n)} ${n === 1 ? one : many}`;
const day = iso => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "–";
const longDay = iso => new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const time = iso => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const when = iso => iso ? `${day(iso)}, ${time(iso)}` : "–";
const joinNodes = (nodes, sep = ", ") => nodes.flatMap((n, i) => i ? [sep, n] : [n]);

const STAGE = { listed: "Shortlist (stage not stated)", test: "Test", assignment: "Assignment", gd: "Group discussion", interview: "Interview" };
const STAGE_ORDER = Object.keys(STAGE);
const PROGRAMMES = ["B.Tech / DD", "Master's", "M.Sc", "PhD"];
const KIND = { selection: "Selections", shortlist: "Shortlists", jaf: "JAF opened", jaf_update: "JAF updates", walkin: "Walk-ins", test: "Tests",
  gd: "Group discussions", interview: "Interview updates", schedule: "Day lists and floor plans", ppt: "Pre-placement talks", notice: "Notices" };
const KIND_COLOR = { selection: "mint", shortlist: "blue", jaf: "amber", jaf_update: "amber", walkin: "amber", test: "violet", gd: "violet", interview: "violet" };

const dayName = d => d ? "Day " + d : "Day not given";          // some lists do not say which day they are for
const slotName = d => !d ? "The list does not say which day it is for" : d.includes(".") ? `Day ${d.split(".")[0]}, slot ${d.split(".")[1]}` : "Day " + d;
const dayKey = d => !d ? 98 : d.split(".").reduce((a, x, i) => a + Number(x) / (i ? 10 : 1), 0);
const cpiText = c => c.cpi ? c.cpi.replace("None", "No cutoff") : "";   // "" means the blog does not mention one

// ----------------------------------------------------- students and companies

const isSel = s => s.selected.length > 0;
const interviewed = s => s.events.some(e => e.stage === "interview");
const cname = k => D.companies[k] ? D.companies[k].name : k;
const companyUrl = k => "#/company/" + encodeURIComponent(k);
const companyLink = k => D.companies[k] ? h("a", { href: companyUrl(k) }, cname(k)) : k;
const studentLink = r => h("a", { href: "#/student/" + r }, D.students[r].name || "(name not given)");
const roll = r => h("span", { class: "roll" }, r);
const alsoShort = c => c.both ? ` (${fmt(c.both)} also shortlisted)` : "";

const safeUrl = u => /^https:\/\/campus\.placements\.iitb\.ac\.in\//.test(u) ? u : "#";
const external = (p, cls, ...kids) => h("a", { class: cls, href: safeUrl(p.link), target: "_blank", rel: "noopener noreferrer" }, kids);
/** Link to the original post on the blog. */
const postLink = (id, label = "Open post") => {
  const p = postById.get(id);
  return p ? external(p, "source", label, icon("out"), sr(`: ${p.title}, on the blog, in a new tab`)) : muted("Post removed");
};

const chip = (text, color = "") => h("span", { class: "chip " + color }, text);
const kindChip = k => chip(KIND[k], KIND_COLOR[k]);
const inferredTag = () => h("span", { class: "tag" }, "Inferred");

/** What the blog states. Never says anything about a company. */
function statusChip(s) {
  return isSel(s) ? chip("Selected · " + (s.selected[0].day ? "Day " + s.selected.map(x => x.day).join(" and ") : "Day not given"), "mint")
                  : chip("Not on a selection list", "quiet");
}

/** No day list names this company, so its interview day is a guess from when its lists were posted. */
const dayIsGuess = k => !D.companies[k].days.length;
const guessMark = k => dayIsGuess(k) && [" ", h("span", { class: "tag amber", title: "The blog never gave this company’s interview day. It was estimated from when its lists were posted, give or take a day." }, "Estimated day")];

/** Companies that could have made the offer, always worded as an inference. */
function matchesCell(r) {
  const s = D.students[r], n = s.likely.length;
  if (!isSel(s)) return muted("–");
  if (!n) return muted(s.selected.some(x => x.day) ? "No match in the lists" : "Cannot tell without a day");
  const name = k => h("span", { class: "match" }, companyLink(k), guessMark(k));
  const names = h("span", {}), draw = all => names.replaceChildren(...joinNodes(s.likely.slice(0, all ? n : 2).map(name)),
    ...(all || n <= 2 ? [] : [" ", h("button", { type: "button", class: "link", onclick: () => { draw(true); names.querySelector("a").focus(); } }, `+${n - 2} more`)]),
    ...(all ? [" · ", h("a", { href: `#/student/${r}/matches` }, "Why these?")] : []));
  draw(false);
  return h("span", { class: "matches" }, muted(plural(n, "possible match", "possible matches") + ": "), names);
}

// ---------------------------------------------------------------- tooltips

let tipFor = null, touch = false;
function hideTip() { tip.hidden = true; tipFor = null; }
/** Explain `el` on hover, keyboard focus and tap. A tap on a link explains first and opens on the second tap. */
function hover(el, text) {
  const show = e => {
    tip.textContent = text + (touch && el.href ? " Tap again to open." : "");
    tip.hidden = false; tipFor = el;
    const box = el.getBoundingClientRect(), mouse = e.type === "pointermove";
    const x = mouse ? e.clientX + 12 : box.left + box.width / 2 - tip.offsetWidth / 2, y = mouse ? e.clientY : box.top;
    tip.style.left = Math.max(8, Math.min(x, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = (y - tip.offsetHeight - 10 < 8 ? box.bottom + 10 : y - tip.offsetHeight - 10) + "px";
  };
  el.addEventListener("pointerdown", e => { touch = e.pointerType === "touch"; el.wasShown = tipFor === el; });
  el.addEventListener("pointermove", e => { if (e.pointerType !== "touch") { touch = false; show(e); } });
  el.addEventListener("pointerleave", e => { if (e.pointerType !== "touch") hideTip(); });
  el.addEventListener("click", e => { if (touch && !el.wasShown) { e.preventDefault(); show(e); } else if (!el.href) show(e); });
  el.addEventListener("focus", e => { if (el.matches(":focus-visible")) show(e); });
  el.addEventListener("blur", hideTip);
  return el;
}
/** A small "i" beside a value that is easy to misread. */
const hint = text => hover(h("button", { type: "button", class: "hint", "aria-label": "Explanation: " + text }, "i"), text);
addEventListener("keydown", e => { if (e.key === "Escape") hideTip(); });
addEventListener("scroll", hideTip, { passive: true });

// ------------------------------------------------------------ page sections

const pageHead = (title, sub, ...side) => h("div", { class: "page-head" }, h("div", {}, h("h1", {}, title), sub && h("p", { class: "sub" }, sub)), side);
const empty = (title, ...body) => h("div", { class: "empty" }, h("h2", {}, title), body.length > 0 && h("p", {}, body));
const backLink = page => h("a", { class: "back", href: lastSeen[page].hash, onclick: () => { restoreFrom = lastSeen[page].id; } },
  icon("left"), { students: "Students", companies: "Companies" }[page]);

/** Links that jump to a section of this page. items: [id, label, count] */
function jumps(base, items) {
  return h("nav", { class: "jumps", "aria-label": "Sections of this page" }, items.filter(Boolean).map(([id, label, n]) =>
    h("a", { href: `${base}/${id}`, onclick: e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); jumpTo(id); } } },
      label, n !== undefined && h("b", {}, fmt(n)))));
}
function jumpTo(id) {
  const el = document.getElementById("s-" + id);
  if (!el) return;
  if (el.tagName === "DETAILS") el.open = true;
  el.scrollIntoView();
  (el.querySelector("summary") || el).focus({ preventScroll: true });
}

/** A section that opens and closes; its body is only made when first opened. */
function fold(id, summary, body, { open = false, cls = "panel" } = {}) {
  const was = here.open.get(id);
  const el = h("details", { class: cls, id: "s-" + id, open: was ?? open }, h("summary", {}, summary));
  const make = () => { if (el.children.length === 1) fill(el, [h("div", { class: "fold-body" }, body())]); };
  if (el.open) make();
  el.addEventListener("toggle", () => { if (el.open) make(); if (el.isConnected) here.open.set(id, el.open); });
  return el;
}
const section = (id, title, ...body) => h("section", { class: "section", id: "s-" + id, tabindex: -1 }, h("h2", {}, title), body);

// ------------------------------------------------------- where the reader was

/* Kept in memory only, one record per entry in the tab's history: sort order,
   rows loaded, open sections, scroll position and the focused link. */
const places = new Map();
const newPlace = () => ({ tables: {}, open: new Map(), scroll: 0, focus: null });
let here = newPlace();             // the record of the page being shown
let restoreFrom = null;            // set by a back link: reopen the list as it was
const lastSeen = { students: { hash: "#/students" }, companies: { hash: "#/companies" } };

function savePlace() {
  here.scroll = scrollY;
  const a = document.activeElement, href = view.contains(a) && a.getAttribute("href");
  if (href) here.focus = { href, i: [...view.querySelectorAll("a")].filter(x => x.getAttribute("href") === href).indexOf(a) };
}
function restorePlace() {
  const f = here.focus, link = f && [...view.querySelectorAll("a")].filter(x => x.getAttribute("href") === f.href)[f.i];
  if (link) link.focus({ preventScroll: true });
  scrollTo(0, here.scroll);
  return !!link;
}
