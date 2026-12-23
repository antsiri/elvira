// Numbers and dates in Italian, plus small helpers for the page.

export const $ = (id) => document.getElementById(id);

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);

export function num(v, digits = 0) {
  if (!isNumber(v)) return "–";
  const text = v.toLocaleString("it-IT", {
    minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always",
  });
  return text.replace(/^-(?=[0,]+$)/, "").replace("-", "−"); // no "−0"
}
export const wp = (v) => num(v, 2);

// "2026-07-13" is a calendar day: UTC everywhere, so the time zone cannot shift it
const asDate = (day) => new Date(`${day}T00:00:00Z`);
const dateText = (day, options) => asDate(day).toLocaleDateString("it-IT", { timeZone: "UTC", ...options });
export const shortDay = (day) => dateText(day, { day: "numeric", month: "short" });
export const longDay = (day) => dateText(day, { day: "numeric", month: "long" });
export const fullDay = (day) => dateText(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function addDays(day, n) {
  const d = asDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** el("p", {className: "soft"}, "text", child). Text is never read as HTML. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function table(head, rows) {
  return el("table", {},
    el("thead", {}, el("tr", {}, ...head.map((t) => el("th", { scope: "col" }, t)))),
    el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((t) => el("td", {}, t))))));
}

/** items: [text, colour, kind], kind = "" | "dash" | "dot" | "fill" */
export function legend(items) {
  return items.map(([text, color, kind = ""]) => {
    const mark = el("i", { className: kind });
    mark.style[kind === "dot" || kind === "fill" ? "background" : "borderColor"] = color;
    return el("li", {}, mark, text);
  });
}
