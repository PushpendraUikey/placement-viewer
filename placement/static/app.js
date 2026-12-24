"use strict";
/* Routing, loading and syncing. */

// ----------------------------------------------------------------- routing

const nav = document.getElementById("nav");

/** Note the Students or Companies page as it is now, filters included, for the back links. */
function rememberList() {
  const page = location.hash.split(/[/?]/)[1];
  if (Object.hasOwn(lastSeen, page)) lastSeen[page] = { hash: location.hash, id: history.state?.id };
}

function route() {
  hideTip();
  if (!D) return;
  // an entry that already has an id was visited before: Back, Forward, or a refresh after a sync
  let id = history.state?.id;
  if (!id) {
    id = crypto.randomUUID();
    history.replaceState({ id }, "");
    if (restoreFrom && places.has(restoreFrom)) places.set(id, { ...places.get(restoreFrom) });
  }
  restoreFrom = null;
  const known = places.has(id);
  here = known ? places.get(id) : newPlace();
  places.set(id, here);
  rememberList();

  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const [page, arg, part] = path.split("/").map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const params = new URLSearchParams(query || "");
  const pages = { "": overview, students, companies, posts, notes, new: whatsNew, days: () => days(arg), student: () => student((arg || "").toUpperCase()), company: () => company(arg) };
  const name = Object.hasOwn(pages, page) ? page : "";
  document.body.dataset.page = name || "overview";
  view.replaceChildren(...[pages[name](params)].flat(Infinity).filter(Boolean));

  const tab = "#/" + ({ student: "students", company: "companies" }[name] || name);
  for (const a of nav.children) a.getAttribute("href") === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  for (const strip of [nav, view.querySelector(".daypick")]) {   // both scroll sideways on a phone
    const on = strip?.querySelector("[aria-current]");
    if (on) strip.scrollLeft += on.getBoundingClientRect().left - strip.getBoundingClientRect().left - strip.clientWidth / 2 + on.offsetWidth / 2;
  }
  document.title = (view.querySelector("h1")?.textContent || "") + " – Placement viewer";
  if (known) return restorePlace();
  scrollTo(0, 0);
  const target = name === "new" || name === "notes" ? arg : part;
  if (target) jumpTo(target);
  return !!target;
}

/** Opened sections and tables above the fold decide the height, so scrolling is ours to restore. */
history.scrollRestoration = "manual";
addEventListener("hashchange", () => { savePlace(); if (!route()) view.focus({ preventScroll: true }); });
new ResizeObserver(([e]) => document.documentElement.style.setProperty("--head", e.target.offsetHeight + "px")).observe(document.getElementById("top"));

// -------------------------------------------------------------------- sync

const banner = document.getElementById("banner");
const syncLabel = h("span", {}, "Sync"), syncBtn = h("button", { type: "button", id: "sync", class: "btn", onclick: () => startSync() }, icon("sync"), syncLabel);
document.querySelector(".tools").append(h("button", { type: "button", class: "btn search-small", onclick: openSearch, "aria-label": "Search", "aria-haspopup": "dialog", "aria-keyshortcuts": "Control+K Meta+K" },
  icon("search"), h("span", {}, "Search"), h("kbd", {}, KEYS)), syncBtn);

/** Show a message under the header. tone: busy | ok | bad */
function say(tone, ...parts) {
  banner.hidden = false;
  banner.className = "banner " + tone;
  banner.replaceChildren(h("div", {}, h("span", {}, parts.filter(Boolean)), tone !== "busy" && h("button", { type: "button", class: "close", "aria-label": "Dismiss", onclick: () => { banner.hidden = true; syncBtn.focus(); } }, icon("close"))));
}
function busy(on) {
  syncBtn.disabled = on;
  syncBtn.classList.toggle("busy", on);
  syncLabel.textContent = on ? "Syncing…" : "Sync";
}

async function getJson(url, options) {
  const r = await fetch(url, options);
  if (!r.ok && r.status !== 409) throw new Error(`the server answered ${r.status}`);  // 409: a sync is already running
  return r.json();
}

async function startSync(login = false) {
  busy(true);
  say("busy", "Starting…");
  try {
    await getJson("/api/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login }) });
  } catch (e) {
    busy(false);
    say("bad", `Sync could not start: ${e.message}. Check that the local server is running. `, button("Try again", () => startSync(login), "small"));
    return;
  }
  poll();
}

async function poll() {
  let s;
  try { s = await getJson("/api/status"); }
  catch { busy(false); say("bad", "The local server is not answering. Start it again, then ", button("Check again", poll, "small")); return; }
  busy(s.running);
  if (s.running) { say("busy", s.step || "Working…"); setTimeout(poll, 1000); }
  else if (s.need_login) say("bad", s.error + " ", button("Sign in with IITB SSO", () => startSync(true), "small"));
  else if (s.error) say("bad", "Sync failed. " + s.error + " ", button("Try again", () => startSync(), "small"));
  else if (s.result && await load()) say("ok", syncSummary(s.result), s.result.changed && h("a", { href: "#/new" }, " See what changed"));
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
    const retry = button("Try again", async () => { if (await load()) banner.hidden = true; }, "small");
    if (D) say("bad", `The data could not be loaded: ${e.message}. `, retry);
    else view.replaceChildren(pageHead("Something went wrong"), empty("The data could not be loaded", `Reason: ${e.message}. `, retry));
    return false;
  }
  if (d.empty) {
    view.replaceChildren(pageHead("No data yet"), empty("Sign in once to download the placement blog", "A browser window opens for the IITB login and closes by itself. ", button("Sign in and download", () => startSync(true), "small")));
    return false;
  }
  if (!d.posts.length) {
    view.replaceChildren(pageHead("No posts yet"), empty("The last sync found no posts", "Press Sync to look again."));
    return true;
  }
  N = await getJson("/api/changes").then(c => c.empty ? null : c, () => null);
  if (D) savePlace();
  D = d;
  postById = new Map(D.posts.map(p => [p.id, p]));
  indexForSearch();
  document.getElementById("synced").replaceChildren("Last sync " + when(D.built));
  document.getElementById("foot").replaceChildren(h("span", {}, "Last sync ", when(D.built)), h("span", {}, "Latest blog post ", when(D.posts[D.posts.length - 1].date)), h("span", {}, "Everything stays on this computer"));
  route();
  return true;
}

load().then(async () => {  // the page may have been reloaded in the middle of a sync
  try { if ((await getJson("/api/status")).running) poll(); } catch { /* load() has already said so */ }
});
