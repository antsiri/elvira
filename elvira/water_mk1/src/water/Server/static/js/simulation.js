import { getSimulation } from "./api.js";
import { lineChart } from "./chart.js";
import { $, el, legend, num, shortDay, table, wp } from "./format.js";
import { range } from "./range.js";

const POLICIES = [
  { key: "calendar", name: "Calendario", color: "var(--cyan)" },
  { key: "none", name: "Nessuna irrigazione", color: "var(--pink)" },
];
let result = null;
let day = 0;
let timer = null; // player
let delay = null; // waits for the slider to stop
let request = 0;

export function initSimulation() {
  $("sim-form").addEventListener("submit", (e) => e.preventDefault());
  $("sim-form").addEventListener("input", () => {
    labels();
    clearTimeout(delay);
    delay = setTimeout(loadSimulation, 250);
  });
  $("sim-day").addEventListener("input", (e) => { pause(); day = e.target.valueAsNumber; render(); });
  $("play").addEventListener("click", () => (timer ? pause() : play()));
  $("sim-legend").replaceChildren(...legend([...POLICIES.map((p) => [p.name, p.color]), ["Range ottimale", "var(--yellow)", "dash"]]));
  labels();
}

function labels() {
  $("sim-liters-out").textContent = `${num($("sim-liters").valueAsNumber)} L`;
  $("sim-every-out").textContent = $("sim-every").value;
}

export async function loadSimulation() {
  const start = $("sim-start").value;
  if (!start) return;
  const mine = ++request;
  pause();
  let error = "";
  try {
    const next = await getSimulation({ start, liters: $("sim-liters").value, every: $("sim-every").value, low: range.low });
    if (mine !== request) return;
    result = next;
    day = result.none.points.length - 1;
  } catch (err) {
    if (mine !== request) return;
    result = null;
    error = `Simulazione non riuscita. ${err.message}`;
  }
  $("sim-error").hidden = !error;
  $("sim-error").textContent = error;
  $("sim-body").hidden = !result;
  if (result) { renderTable(); render(); }
}

export function pause() {
  clearInterval(timer);
  timer = null;
  $("play").textContent = "Avvia";
}

function play() {
  if (!result) return;
  const last = result.none.points.length - 1;
  if (day >= last) day = 0;
  $("play").textContent = "Pausa";
  timer = setInterval(() => {
    day = Math.min(last, day + 1);
    if (day === last) pause();
    render();
  }, 130);
  render();
}

function render() {
  const points = result.none.points, days = points.map((p) => p.day);
  const series = (field) => POLICIES.map((p) => ({ ...p, values: result[p.key].points.map((q) => q[field]) }));
  Object.assign($("sim-day"), { max: points.length - 1, value: day });
  $("sim-day").setAttribute("aria-valuetext", shortDay(days[day]));
  $("sim-date").textContent = shortDay(days[day]);
  lineChart($("sim-chart"), { days, series: series("wp"), range, cursor: day, label: "Water potential simulato, in MPa: calendario e nessuna irrigazione" });
  lineChart($("soil-chart"), { days, series: series("depletion_mm"), down: true, digits: 1, cursor: day, label: "Acqua che manca nel suolo, in mm: calendario e nessuna irrigazione" });
  for (const p of POLICIES) renderPolicy(p);
}

function renderPolicy({ key, name, color }) {
  const past = result[key].points.slice(0, day + 1);
  const mark = el("i");
  mark.style.borderColor = color;
  const stat = (value, text) => el("div", {}, el("p", { className: "mid" }, value), el("p", { className: "soft" }, text));
  $(`sim-${key}`).replaceChildren(
    el("h2", { className: "legend" }, mark, `${name}, fino al ${shortDay(past.at(-1).day)}`),
    el("div", { className: "stats" },
      stat(num(past.filter((p) => p.below).length), "giorni sotto il range"),
      stat(num(past.filter((p) => p.wp > range.high).length), "giorni sopra il range"),
      stat(num(past.reduce((sum, p) => sum + p.liters, 0)), "litri usati")));
}

function renderTable() {
  $("sim-table").replaceChildren(table(["Giorno", ...POLICIES.map((p) => p.name), "Litri, calendario"],
    result.none.points.map((p, i) => [shortDay(p.day), ...POLICIES.map((q) => wp(result[q.key].points[i].wp)), num(result.calendar.points[i].liters)])));
}
