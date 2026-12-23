// Line and bar charts in plain SVG, drawn in real pixels and redrawn on resize.
import { el, num, shortDay } from "./format.js";

const PAD = { top: 12, right: 14, bottom: 26, left: 40 };
const tooltip = document.getElementById("tooltip");
let nextId = 0;

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

function niceStep(span, count) {
  const raw = span / count, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].find((m) => m * p >= raw) * p;
}

/** Runs of consecutive points: a missing day breaks the line. */
function segments(values, x, y) {
  const out = [];
  let run = null;
  values.forEach((v, i) => {
    if (v == null) { run = null; return; }
    if (!run) out.push((run = []));
    run.push([x(i), y(v)]);
  });
  return out;
}
const line = (pts) => "M" + pts.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L");

/** Calls draw(width, height) now and at every resize. A new call replaces the old one. */
function mount(box, draw) {
  box.redraw = () => {
    const { clientWidth: w, clientHeight: h } = box;
    if (w && h) box.replaceChildren(draw(w, h)); // hidden tab: it will resize when shown
  };
  if (!box.observer) {
    box.observer = new ResizeObserver(() => box.redraw());
    box.observer.observe(box);
  }
  tooltip.hidden = true;
  box.redraw();
}

function showTooltip(clientX, clientY, title, rows) {
  tooltip.replaceChildren(el("strong", {}, title), ...rows.map(([color, text]) => {
    const mark = el("i");
    mark.style.borderColor = color;
    return el("p", {}, mark, text);
  }));
  tooltip.hidden = false;
  const { width, height } = tooltip.getBoundingClientRect();
  const left = clientX + 16 + width > innerWidth ? clientX - width - 16 : clientX + 16;
  tooltip.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, clientY - height - 12)}px)`;
}

/** Pointer and arrow keys pick a day; `mark` draws the highlight, `rows` fills the tooltip. */
function interact(root, { days, indexAt, x, mark, rows }) {
  let i = days.length - 1;
  const show = (clientY) => {
    const r = root.getBoundingClientRect();
    mark(i);
    showTooltip(r.left + x(i), clientY ?? r.top + r.height / 2, shortDay(days[i]), rows(i));
  };
  const hide = () => { mark(null); tooltip.hidden = true; };
  const point = (e) => { i = indexAt(e.clientX - root.getBoundingClientRect().left); show(e.clientY); };
  root.addEventListener("pointermove", point);
  root.addEventListener("pointerdown", point);
  root.addEventListener("pointerleave", hide);
  root.addEventListener("focus", () => root.matches(":focus-visible") && show());
  root.addEventListener("blur", hide);
  root.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    i = Math.max(0, Math.min(days.length - 1, i + step));
    show();
  });
}

function xLabels(days, x, h, width) {
  const every = Math.ceil(days.length / Math.max(2, Math.floor(width / 90)));
  return days.flatMap((d, i) => {
    if ((days.length - 1 - i) % every) return [];
    const anchor = i === days.length - 1 ? "end" : x(i) < PAD.left + 20 ? "start" : "middle";
    return [svg("text", { x: x(i), y: h - 6, "text-anchor": anchor }, shortDay(d))];
  });
}

/**
 * days:   ["2026-07-01", ...]
 * series: [{ name, color, values, dash, dot }], null = missing
 * min:    lower end of the axis is at most this value
 * range:  { low, high } draws the limits; `area` fills the first series around them
 * down:   true = 0 on top and positive values going down
 * cursor: index after which the lines fade (simulation player)
 */
export function lineChart(box, { days, series, label, min = -1, range, area, down = false, cursor, digits = 2 }) {
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  const extreme = down ? Math.max(1, ...all) : Math.min(min, ...all, range?.low ?? 0);
  const step = niceStep(Math.abs(extreme), 5);
  const count = Math.ceil(Math.abs(extreme) / step - 1e-9);
  const end = Math.sign(extreme) * count * step;

  mount(box, (w, h) => {
    const id = `c${nextId++}`;
    const right = w - PAD.right, bottom = h - PAD.bottom;
    const x = (i) => PAD.left + (days.length > 1 ? i / (days.length - 1) : 0.5) * (right - PAD.left);
    const y = (v) => PAD.top + (v / end) * (bottom - PAD.top);
    const root = svg("svg", { role: "img", "aria-label": label, tabindex: 0 });

    for (let n = 0; n <= count; n++) {
      const v = Math.sign(end) * n * step;
      root.append(
        svg("path", { d: `M${PAD.left} ${y(v)}H${right}`, stroke: "#fff", "stroke-opacity": 0.1 }),
        svg("text", { x: PAD.left - 8, y: y(v) + 4, "text-anchor": "end" }, num(v, step < 1 ? 1 : 0)));
    }
    root.append(...xLabels(days, x, h, right - PAD.left));

    if (range) {
      const yl = y(range.low), yh = y(range.high);
      if (area) {
        const zones = [["wet", 0, yh, 0.3], ["good", yh, yl, 0.6], ["bad", yl, h, 0.45]];
        const d = segments(series[0].values, x, y)
          .map((p) => `${line(p)}L${p.at(-1)[0]} ${yl}L${p[0][0]} ${yl}Z`).join("");
        for (const [name, from, to, opacity] of zones) {
          root.append(
            svg("clipPath", { id: id + name }, svg("rect", { x: 0, y: from, width: w, height: Math.max(0, to - from) })),
            svg("path", { d, fill: `var(--${name})`, "fill-opacity": opacity, "clip-path": `url(#${id + name})` }));
        }
      }
      for (const v of [yl, yh]) {
        root.append(svg("path", { d: `M${PAD.left} ${v}H${right}`, stroke: "var(--yellow)", "stroke-width": 1.5, "stroke-dasharray": "7 6" }));
      }
    }

    const drawn = svg("g", { fill: "none", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" });
    for (const s of series) {
      const parts = segments(s.values, x, y);
      const d = parts.filter((p) => p.length > 1).map(line).join("");
      if (d) drawn.append(svg("path", { d, stroke: s.color, ...(s.dash && { "stroke-dasharray": "2 6" }) }));
      // an isolated day has no line to belong to: show it as a dot
      for (const [[cx, cy]] of parts.filter((p) => p.length === 1)) {
        drawn.append(svg("circle", { cx, cy, r: s.dot ? 6 : 2.5, fill: s.color, ...(s.dot && { stroke: "#15172e", "stroke-width": 2 }) }));
      }
    }
    if (cursor != null) {
      const past = drawn.cloneNode(true);
      drawn.setAttribute("opacity", 0.3);
      past.setAttribute("clip-path", `url(#${id}past)`);
      root.append(svg("clipPath", { id: `${id}past` }, svg("rect", { x: 0, y: 0, width: x(cursor) + 1, height: h })),
        drawn, past, svg("path", { d: `M${x(cursor)} ${PAD.top}V${bottom}`, stroke: "#fff", "stroke-width": 1.5 }));
    } else {
      root.append(drawn);
    }

    const hover = svg("g");
    root.append(hover);
    interact(root, {
      days, x,
      indexAt: (px) => Math.max(0, Math.min(days.length - 1, Math.round(((px - PAD.left) / (right - PAD.left)) * (days.length - 1)))),
      mark: (i) => hover.replaceChildren(...(i == null ? [] : [
        svg("path", { d: `M${x(i)} ${PAD.top}V${bottom}`, stroke: "#fff", "stroke-opacity": 0.5 }),
        ...series.filter((s) => s.values[i] != null).map((s) =>
          svg("circle", { cx: x(i), cy: y(s.values[i]), r: 5, fill: s.color, stroke: "#15172e", "stroke-width": 2 })),
      ])),
      rows: (i) => {
        const found = series.filter((s) => s.values[i] != null).map((s) => [s.color, `${s.name}: ${num(s.values[i], digits)}`]);
        return found.length ? found : [["transparent", "Nessuna misura"]];
      },
    });
    return root;
  });
}

export function barChart(box, { days, values, label, unit }) {
  const top = Math.max(1, ...values.filter((v) => v != null));
  mount(box, (w, h) => {
    const bottom = h - PAD.bottom, slot = w / days.length;
    const x = (i) => (i + 0.5) * slot;
    const width = Math.min(24, slot - 2);
    const root = svg("svg", { role: "img", "aria-label": label, tabindex: 0 });
    const bars = values.map((v, i) => {
      const height = v ? Math.max(4, (v / top) * (bottom - 24)) : 2;
      const r = Math.min(4, height, width / 2), left = x(i) - width / 2, right = left + width, y = bottom - height;
      return svg("path", {
        d: `M${left} ${bottom}V${y + r}Q${left} ${y} ${left + r} ${y}H${right - r}Q${right} ${y} ${right} ${y + r}V${bottom}Z`,
        fill: "var(--cyan)", opacity: v ? 0.85 : 0.3,
      });
    });
    root.append(...bars, ...xLabels(days, x, h, w));
    const max = values.indexOf(top);
    if (max >= 0) {
      const anchor = x(max) < 40 ? "start" : x(max) > w - 40 ? "end" : "middle";
      root.append(svg("text", { class: "value", x: x(max), y: 16, "text-anchor": anchor }, num(top)));
    }
    interact(root, {
      days, x,
      indexAt: (px) => Math.max(0, Math.min(days.length - 1, Math.floor(px / slot))),
      mark: (i) => bars.forEach((b, n) => b.setAttribute("opacity", n === i ? 1 : values[n] ? 0.85 : 0.3)),
      rows: (i) => [["var(--cyan)", `${num(values[i])} ${unit}`]],
    });
    return root;
  });
}
