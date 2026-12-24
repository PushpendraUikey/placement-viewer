"use strict";
/* Charts drawn with HTML and CSS. Each has a table with the same numbers. */

/** A panel with a Chart / Table switch. rows may hold text or elements. */
function chartPanel(id, title, note, chart, head, rows, cls = "") {
  const tbl = h("div", { class: "tbl plain" }, h("table", {},
    h("thead", {}, h("tr", {}, head.map((t, i) => h("th", { scope: "col", class: i && "num" }, t)))),
    h("tbody", {}, rows.map(r => h("tr", {}, r.map((c, i) => h("td", { class: i && "num" }, c)))))));
  const key = "chart-" + id;
  const show = asTable => {
    here.open.set(key, asTable);
    tbl.hidden = !asTable; chart.hidden = asTable;
    a.setAttribute("aria-pressed", String(!asTable)); b.setAttribute("aria-pressed", String(asTable));
  };
  const a = h("button", { type: "button", onclick: () => show(false) }, "Chart"), b = h("button", { type: "button", onclick: () => show(true) }, "Table");
  show(!!here.open.get(key));
  return h("section", { class: "panel " + cls }, h("div", { class: "panel-head" }, h("h2", {}, title),
    h("div", { class: "segmented", role: "group", "aria-label": `Show “${title}” as` }, a, b), h("p", {}, note)), chart, tbl);
}

function niceMax(v) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find(s => v / s <= 4) || Math.ceil(v / 4);
  return { step, top: Math.max(step, Math.ceil(v / step) * step) };
}

/** Upright bars. items: {label, sub, value, text, tip, href, unknown} */
function columns(items, { unit = "", axis, foot } = {}) {
  const { step, top } = unit === "%" ? { step: 25, top: 100 } : niceMax(Math.max(...items.map(i => i.value), 1));
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  return h("div", { class: "columns" }, h("div", { class: "sideways", tabindex: 0, role: "group", "aria-label": axis },
    h("div", { class: "plot", style: { "--n": items.length } },
      h("div", { class: "ticks", "aria-hidden": "true" }, ticks.map(t => h("span", { style: { bottom: t / top * 100 + "%" } }, fmt(t) + unit))),
      h("div", { class: "bars" }, items.map(i => hover(h(i.href ? "a" : "div", { class: "bar" + (i.unknown ? " unknown" : ""), href: i.href, tabindex: i.href ? null : 0, "aria-label": i.tip, role: i.href ? null : "img" },
        h("span", { class: "fill", style: { height: i.value / top * 100 + "%" } }, h("em", {}, i.text ?? fmt(i.value)))), i.tip))),
      h("div", { class: "labels", "aria-hidden": "true" }, items.map(i => h("span", {}, i.label, i.sub && h("small", {}, i.sub)))))),
    h("div", { class: "chart-foot" }, h("span", {}, axis), foot));
}

/** Lying bars. items: {label, parts: [[value, class]], text, tip, href} */
function hbars(items, cls = "") {
  const max = Math.max(...items.map(i => i.parts.reduce((a, [v]) => a + v, 0)), 1);
  return h("div", { class: "hbars " + cls }, items.map(i => hover(h(i.href ? "a" : "div", { class: "hbar", href: i.href, tabindex: i.href ? null : 0, role: i.href ? null : "img", "aria-label": i.tip },
    h("span", { class: "name" }, i.label),
    h("span", { class: "track" }, i.parts.map(([v, cls]) => v > 0 && h("i", { class: cls, style: { width: v / max * 100 + "%" } }))),
    h("span", { class: "value" }, i.text)), i.tip)));
}
