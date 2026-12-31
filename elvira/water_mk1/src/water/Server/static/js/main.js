import { initCommands, render as renderCommands } from "./commands.js";
import { $ } from "./format.js";
import { initRange } from "./range.js";
import { initStatus } from "./status.js";
import { initSimulation, loadSimulation, pause } from "./simulation.js";
import { initToday, loadDecision, loadToday } from "./today.js";

const VIEWS = ["oggi", "comandi", "simulazione"];
let loaded = false; // first data arrived
let simulationStale = true; // it is computed only when its tab is open

function fail(err) {
  console.error(err);
  $("error-text").textContent = err.message;
  $("error").hidden = false;
  if (!loaded) $("subtitle").textContent = "Dati non disponibili";
}

async function start() {
  $("error").hidden = true;
  try {
    await loadToday();
    loaded = true;
    renderCommands();
  } catch (err) {
    fail(err);
  }
}

const currentView = () => (VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : VIEWS[0]);

function showView() {
  const view = currentView();
  for (const name of VIEWS) $(name).hidden = name !== view;
  for (const a of document.querySelectorAll(".tabs a")) {
    if (a.hash === `#${view}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("range").hidden = view === "comandi";
  scrollTo(0, 0);
  if (view === "comandi") renderCommands();
  if (view !== "simulazione") pause();
  else if (simulationStale) {
    simulationStale = false;
    loadSimulation();
  }
}

initRange(() => {
  simulationStale = true;
  if (loaded) loadDecision().catch(fail);
  if (currentView() === "simulazione") showView();
});
initStatus();
initToday(fail);
initCommands();
initSimulation();
$("retry").addEventListener("click", () => {
  start();
  if (currentView() === "simulazione") loadSimulation();
});
addEventListener("hashchange", showView);
showView();
start();
