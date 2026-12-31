// Which parts of the page come from Python and which are still invented.
import { link, sources } from "./api.js";
import { $, el } from "./format.js";

const PARTS = { history: "Misure e meteo", decision: "Decisione", simulation: "Simulazione" };
const LABELS = { wait: "non ancora chiesta", live: "da Python", demo: "esempio", missing: "da scrivere", error: "errore" };

export function initStatus() {
  link.addEventListener("change", render);
  render();
}

function render() {
  $("sources").replaceChildren(...Object.entries(PARTS).map(([part, name]) =>
    el("li", { className: sources[part] }, el("i"), `${name}: ${LABELS[sources[part]]}`)));
  $("demo-today").hidden = sources.history !== "demo";
  $("demo-sim").hidden = sources.simulation !== "demo";
  $("sim-source").textContent = sources.simulation === "demo" ? "Meteo inventato" : "Meteo reale";
}
