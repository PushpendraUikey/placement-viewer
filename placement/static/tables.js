"use strict";
/* Sortable tables and the filter bars above them. */

/** cols: {t, cell, sort, num, hint, at, cap}. `at` places the column on a phone:
    "a" main line, "b" second line, "s" right side; the others open on request.
    `cap` is a caption shown there when the value would mislead without its heading.
    `key` names the table so its sort order and loaded rows survive a visit elsewhere. */
function table(cols, rows, start, key = "table") {
  if (!rows.length) return empty("Nothing matches", "Try removing a filter.");
  const st = here.tables[key] ??= { by: start ?? -1, down: start !== undefined && !!cols[start].num, shown: 100 };
  let list = [], drawn = 0;
  const head = h("tr", { role: "row" }), body = h("tbody", { role: "rowgroup" });
  const more = button("Show more", () => { const from = drawn; st.shown = drawn + 200; add(); if (more.hidden) body.children[from].querySelector("a, button")?.focus(); });
  const note = h("span", { class: "muted small" }), foot = h("div", { class: "more" }, more, note);
  const pick = h("select", { onchange: () => sortBy(Number(pick.value), true) });
  const flip = button("", () => sortBy(st.by, false, true), "small");

  function add() {
    body.append(...list.slice(drawn, st.shown).map(r => {
      const tr = h("tr", { role: "row" }, cols.map(c => h("td", { role: "cell", class: [c.num && "num", c.at ? "at-" + c.at : "lo"].filter(Boolean).join(" "), "data-l": c.t, "data-cap": c.cap }, c.cell(r))));
      if (cols.some(c => !c.at)) {
        const t = h("button", { type: "button", class: "toggle", "aria-expanded": "false", "aria-label": "More details", onclick: () =>
          t.setAttribute("aria-expanded", String(tr.classList.toggle("open"))) }, icon("down"));
        tr.append(h("td", { role: "cell", class: "tog" }, t));
      }
      return tr;
    }));
    drawn = Math.min(st.shown, list.length);
    more.hidden = drawn >= list.length;
    note.textContent = list.length > 100 ? `Showing ${fmt(drawn)} of ${fmt(list.length)}` : "";
    foot.hidden = list.length <= 100;
  }
  function draw() {
    list = st.by < 0 ? rows : [...rows].sort((a, b) => {
      const x = cols[st.by].sort(a), y = cols[st.by].sort(b);
      const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y));
      return st.down ? -c : c;
    });
    head.replaceChildren(...cols.map((c, i) => h("th", { role: "columnheader", scope: "col", class: c.num && "num", "aria-sort": i === st.by ? (st.down ? "descending" : "ascending") : null },
      c.sort ? h("button", { type: "button", onclick: () => { sortBy(i); head.children[i].firstChild.focus(); } },  // the buttons were redrawn
        c.t, h("span", { class: "dir", "aria-hidden": "true" }, i === st.by ? (st.down ? "↓" : "↑") : "↕")) : c.t, c.hint && hint(c.hint))));
    pick.replaceChildren(...cols.flatMap((c, i) => c.sort ? [h("option", { value: i, selected: i === st.by }, c.t)] : []));
    flip.textContent = st.down ? "↓ Descending" : "↑ Ascending";
    body.replaceChildren();
    drawn = 0;
    add();
  }
  function sortBy(i, fresh, keep) {
    st.down = keep ? !st.down : fresh ? !!cols[i].num : i === st.by ? !st.down : !!cols[i].num;
    st.by = i;
    draw();
  }
  draw();
  const wide = h("table", { role: "table" }, h("thead", { role: "rowgroup" }, head), body);
  return h("div", { class: "tbl" }, rows.length > 1 && cols.some(c => c.sort) && h("div", { class: "sortbar" }, h("label", {}, "Sort by ", pick), flip), wide, foot);
}

/** Filters whose state lives in the address, so a view can be bookmarked.
    defs: {key, label, options | hint}; onchange redraws the result. */
function filterBar(params, defs, count, onchange) {
  const controls = new Map(), active = h("div", { class: "active" });
  const label = f => f.options ? f.options.find(([v]) => v === params.get(f.key))?.[1] ?? params.get(f.key) : `“${params.get(f.key)}”`;
  function changed() {
    history.replaceState(history.state, "", location.hash.split("?")[0] + (params.size ? "?" + params : ""));
    rememberList();
    for (const t of Object.values(here.tables)) t.shown = 100;
    here.posts = undefined;
    draw();
    onchange();
  }
  function clear(keys) {
    for (const k of keys) { params.delete(k); controls.get(k).value = ""; }
    changed();
    controls.get(keys[0]).focus();
  }
  function draw() {
    const on = defs.filter(f => params.get(f.key));
    active.replaceChildren(count, ...on.map(f => h("button", { type: "button", class: "filter-on", onclick: () => clear([f.key]) },
      muted(f.label + ": "), label(f), icon("close"), sr("Remove this filter"))),
      ...(on.length ? [h("button", { type: "button", class: "link", onclick: () => clear(on.map(f => f.key)) }, "Clear all")] : []));
  }
  const bar = h("div", { class: "filters", role: "search", "aria-label": "Filters for this page" }, defs.map(f => {
    const set = e => { e.target.value ? params.set(f.key, e.target.value) : params.delete(f.key); changed(); };
    const el = f.options ? h("select", { onchange: set }, f.options.map(([v, t]) => h("option", { value: v, selected: (params.get(f.key) || "") === v }, t)))
                         : h("input", { type: "search", autocomplete: "off", placeholder: f.hint, value: params.get(f.key) || "", oninput: set });
    controls.set(f.key, el);
    return h("label", { class: f.options ? "" : "wide" }, f.label, el);
  }));
  draw();
  return h("div", { class: "filter-box" }, bar, active);
}
const resultCount = () => h("span", { class: "count", role: "status" });
