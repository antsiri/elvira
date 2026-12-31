import { getDecision, getHistory, sources } from "./api.js";
import { barChart, lineChart } from "./chart.js";
import { $, addDays, el, fullDay, legend, longDay, num, shortDay, table, wp } from "./format.js";
import { range } from "./range.js";
import { valve } from "./valve.js";

const CHART_DAYS = 50;
const LITERS_DAYS = 30;
const IRRIGATED = 1; // the only zone with a model

const state = { history: {}, day: null, zone: IRRIGATED, decision: null, error: "", missing: false, busy: false };
let request = 0; // answers that arrive late are ignored

/** Last advised litres, for "Comandi". Null when there is nothing to advise. */
export const advice = () => (state.decision?.liters > 0 ? state.decision.liters : null);

export async function loadToday() {
  const [zone0, zone1] = await getHistory();
  state.history = { 0: zone0, 1: zone1 };
  await loadDecision();
}

export async function loadDecision() {
  const mine = ++request;
  Object.assign(state, { busy: true, decision: null, error: "", missing: false });
  if (state.day) render();
  try {
    const decision = await getDecision(IRRIGATED, range, state.day);
    if (mine !== request) return;
    state.decision = decision;
    state.day ??= decision.day; // first load: the last complete day
  } catch (err) {
    if (mine !== request) return;
    if (!err.status || err.status >= 500) throw err;
    state.error = err.message;
    state.missing = Boolean(err.missing);
    state.day ??= state.history[IRRIGATED].findLast((r) => r.wp != null)?.day ?? state.history[IRRIGATED].at(-1).day;
  } finally {
    if (mine === request) state.busy = false;
  }
  render();
}

export function initToday(onError) {
  $("zones").addEventListener("click", (e) => {
    const zone = e.target.dataset.zone;
    if (zone === undefined) return;
    state.zone = Number(zone);
    if (state.day) renderChart();
  });
  $("day").addEventListener("change", (e) => {
    if (!e.target.value || !e.target.validity.valid) return;
    state.day = e.target.value;
    loadDecision().catch(onError);
  });
  valve.addEventListener("change", () => state.day && renderActions());
}

// RENDER ----------------------------------------------------------------------

const rowOf = (zone, day) => state.history[zone].find((r) => r.day === day);

function lastDays(zone, n) {
  const rows = state.history[zone];
  const end = rows.findIndex((r) => r.day === state.day) + 1;
  return rows.slice(Math.max(0, end - n), end);
}

function render() {
  const rows = state.history[IRRIGATED], last = rows.at(-1).day;
  $("subtitle").textContent = `${fullDay(state.day)}. ${sources.history === "demo" ? "Dati di esempio" : "Dati"} fino al ${longDay(last)} ${last.slice(0, 4)}`;
  Object.assign($("day"), { min: rows[0].day, max: last, value: state.day });
  renderChart();
  renderDecision();
  renderActions();
  renderWhy();
  renderZone(1);
  renderZone(0);
  const today = rowOf(IRRIGATED, state.day);
  const unit = (v, digits, text) => (v == null ? "–" : num(v, digits) + text);
  $("rain").textContent = unit(today?.rain_mm, 1, " mm");
  $("et").textContent = unit(today?.et_mm, 1, " mm");
  $("humidity").textContent = unit(today?.humidity, 0, "%");
  renderLiters();
}

function renderChart() {
  const { zone, decision } = state;
  for (const b of $("zones").children) b.setAttribute("aria-pressed", Number(b.dataset.zone) === zone);

  const rows = lastDays(zone, CHART_DAYS);
  const days = rows.map((r) => r.day);
  const series = [{ name: "Misurato", color: "var(--cyan)", values: rows.map((r) => r.wp) }];
  const items = [["Misurato", "var(--cyan)"]];

  // `wp_pred` is optional: the line appears when the server starts sending it
  if (rows.some((r) => r.wp_pred != null)) {
    series.push({ name: "Previsto il giorno prima", color: "var(--pink)", dash: true, values: rows.map((r) => r.wp_pred ?? null) });
    items.push(["Previsto il giorno prima", "var(--pink)", "dash"]);
  }
  if (zone === IRRIGATED && decision) {
    days.push(addDays(state.day, 1));
    series.forEach((s) => s.values.push(null));
    series.push({ name: "Previsto senz’acqua", color: "var(--violet)", dot: true, values: [...rows.map(() => null), decision.wp_no_irrigation] });
    items.push(["Domani, senz’acqua", "var(--violet)", "dot"]);
  }
  items.push(["Range ottimale", "var(--yellow)", "dash"], ["Troppo secco", "var(--bad)", "fill"],
    ["Nel range", "var(--good)", "fill"], ["Sopra il range", "var(--wet)", "fill"]);

  lineChart($("wp-chart"), { days, series, range, area: true, label: `Water potential della zona ${zone}, in MPa, fino al ${longDay(state.day)}` });
  $("wp-legend").replaceChildren(...legend(items));
  $("wp-table").replaceChildren(table(["Giorno", ...series.map((s) => s.name)],
    days.map((d, i) => [shortDay(d), ...series.map((s) => wp(s.values[i]))]).reverse()));
}

const fact = (name, value) => el("div", {}, el("dt", {}, name), el("dd", {}, value));

function renderDecision() {
  const { decision: d, busy } = state;
  const night = addDays(state.day, 1);
  $("night").textContent = `Notte del ${longDay(night)}, zona ${IRRIGATED}`;
  const water = d?.liters > 0;
  $("verdict").textContent =
    busy ? "Calcolo…" : !d ? "Nessun consiglio" : water ? "Irrigare" : d.liters === 0 ? "Non irrigare" : "Decidi tu i litri";
  $("verdict-liters").hidden = $("verdict-unit").hidden = !water;
  $("verdict-liters").textContent = water ? num(d.liters) : "";

  const facts = [];
  if (d) {
    facts.push(fact("Previsto senz’acqua", wp(d.wp_no_irrigation)));
    if (water && d.wp_expected != null) facts.push(fact("Previsto irrigando", wp(d.wp_expected)));
    facts.push(fact("Soglia", wp(d.threshold)));
    const real = rowOf(IRRIGATED, night)?.liters;
    if (real != null) facts.push(fact(`Dati davvero il ${shortDay(night)}`, `${num(real)} L`));
  }
  $("decision-facts").replaceChildren(...facts);
}

function renderActions() {
  const liters = advice(), box = $("decision-actions");
  const link = (text) => el("a", { className: "btn", href: "#comandi" }, text);
  if (valve.status === "planned") {
    box.replaceChildren(el("p", {}, `Programmati ${num(valve.liters)} L alle ${valve.time}`),
      el("button", { className: "btn", onclick: () => valve.cancel() }, "Annulla"));
  } else if (valve.status === "open") {
    box.replaceChildren(link("Valvola aperta: vedi"));
  } else if (liters) {
    box.replaceChildren(el("button", {
      className: "btn primary",
      disabled: Boolean(valve.problem(liters)),
      title: valve.problem(liters),
      onclick: () => valve.plan(liters, "05:00"),
    }, "Approva"), link("Modifica"));
  } else {
    box.replaceChildren(link("Vai ai comandi"));
  }
}

const REASONS = {
  no_irrigation: (d) => [`Anche senz’acqua domani il valore previsto è ${wp(d.wp_no_irrigation)}, non sotto la soglia di ${wp(d.threshold)}.`],
  irrigate: (d) => [
    `Senz’acqua domani scenderebbe a ${wp(d.wp_no_irrigation)}, sotto la soglia di ${wp(d.threshold)}.`,
    `${num(d.liters)} litri sono il volume più piccolo che, secondo il modello, riporta il valore sopra la soglia (${wp(d.wp_expected)}).`],
  water_balance: (d) => [
    `Senz’acqua domani scenderebbe a ${wp(d.wp_no_irrigation)}, sotto la soglia di ${wp(d.threshold)}.`,
    d.liters > 0
      ? "Il modello non basta per scegliere i litri: il volume viene dal bilancio idrico, cioè dall’acqua persa meno la pioggia e quella già data."
      : "Per il bilancio idrico però l’acqua persa è già stata restituita da pioggia e irrigazione: zero litri."],
  insufficient: (d) => [
    `Senz’acqua domani scenderebbe a ${wp(d.wp_no_irrigation)}, sotto la soglia di ${wp(d.threshold)}.`,
    "Nessun volume già provato riporta il valore sopra la soglia: questo è il massimo dato in passato."],
  insensitive: (d) => [
    `Senz’acqua domani scenderebbe a ${wp(d.wp_no_irrigation)}, sotto la soglia di ${wp(d.threshold)}.`,
    "Il modello quasi non reagisce ai litri, quindi non può consigliare un volume."],
};

function renderWhy() {
  const { decision: d, error, missing, busy } = state;
  const p = (text, className = "") => el("p", { className }, text);
  if (busy) return $("why").replaceChildren(p("Calcolo…", "soft"));
  if (missing) return $("why").replaceChildren(p("Il server Python non calcola ancora la decisione. Comparirà qui appena l’endpoint sarà pronto."));
  if (!d) {
    return $("why").replaceChildren(p("Per questo giorno il server non dà un consiglio: di solito mancano i dati o il giorno non è completo."), p(`Server: ${error}`, "note"));
  }
  const reasons = REASONS[d.status]?.(d) ?? [`Stato della decisione: ${d.status}.`];
  $("why").replaceChildren(...reasons.map((t) => p(t)), ...(d.note ? [p(`Nota del modello: ${d.note}`, "note")] : []));
}

function renderZone(zone) {
  const now = rowOf(zone, state.day)?.wp, before = rowOf(zone, addDays(state.day, -1))?.wp;
  const place = now == null ? "Nessuna misura in questo giorno."
    : now < range.low ? "Sotto il range: troppo secco." : now > range.high ? "Sopra il range." : "Nel range ottimale.";
  $(`wp${zone}`).textContent = wp(now);
  $(`wp${zone}-text`).textContent = `${place}${before == null ? "" : ` Il giorno prima ${wp(before)}.`}`;
}

function renderLiters() {
  const rows = lastDays(IRRIGATED, LITERS_DAYS);
  if (!rows.length) return;
  const days = rows.map((r) => r.day), values = rows.map((r) => r.liters);
  const last = state.history[IRRIGATED].findLast((r) => r.liters > 0);
  const title = `Litri Solem, ${shortDay(days[0])} – ${shortDay(days.at(-1))}`;
  $("liters-title").textContent = title;
  $("liters-total").textContent = `${num(values.reduce((a, b) => a + (b ?? 0), 0))} L`;
  $("liters-last").textContent = last ? `Ultima irrigazione nei dati: ${longDay(last.day)}, ${num(last.liters)} L.` : "Nessuna irrigazione nei dati.";
  barChart($("liters-chart"), { days, values, label: title, unit: "L" });
  $("liters-table").replaceChildren(table(["Giorno", "Litri"], rows.map((r) => [shortDay(r.day), num(r.liters)]).reverse()));
}
