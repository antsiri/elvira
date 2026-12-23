import { $, el, num } from "./format.js";
import { advice } from "./today.js";
import { valve } from "./valve.js";

let liters = 5000;
let confirming = false;
let shownActions = "";

export function initCommands() {
  $("liters").addEventListener("input", (e) => { liters = e.target.valueAsNumber; render(); });
  $("start").addEventListener("input", render);
  $("use-advice").addEventListener("click", () => { liters = advice(); render(); });
  $("stop").addEventListener("click", () => valve.stop());
  $("modes").addEventListener("click", (e) => {
    const mode = e.target.closest("[data-mode]")?.dataset.mode;
    if (mode) valve.setMode(mode);
  });
  for (const [id, key] of [["max-liters", "liters"], ["max-hours", "hours"], ["max-rain", "rain"]]) {
    $(id).value = valve.limits[key];
    $(id).addEventListener("change", (e) => {
      if (e.target.value && e.target.validity.valid) valve.setLimits({ [key]: e.target.valueAsNumber });
      else e.target.value = valve.limits[key];
    });
  }
  valve.addEventListener("change", render);
  render();
}

/** Called when the tab opens: the advice may have changed meanwhile. */
export function render() {
  const { status } = valve, open = status === "open", busy = status !== "closed" || confirming;
  $("valve-title").textContent = open ? "Aperta" : "Chiusa";
  $("valve-sub").textContent = open ? "Tempo accelerato per l’anteprima"
    : status === "planned" ? `Programmata alle ${valve.time} per ${num(valve.liters)} L` : "Nessuna irrigazione in programma";
  $("stop").disabled = !open;
  $("pipe").classList.toggle("open", open);
  $("valve-progress").value = valve.liters ? valve.done / valve.liters : 0;
  $("valve-done").textContent = valve.liters ? `${num(valve.done)} di ${num(valve.liters)} L` : "0 L";
  $("valve-rate").textContent = `Contatore: ${num(valve.rate)} L/h`;

  const minutes = valve.minutes(liters), tip = advice(), problem = valve.problem(liters);
  $("plan-liters").textContent = num(liters);
  $("plan-time").textContent = `Circa ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  $("liters").value = liters;
  $("liters").disabled = $("start").disabled = busy;
  $("use-advice").disabled = busy || !tip;
  $("use-advice").textContent = tip ? `Usa il consiglio: ${num(tip)} L` : "Nessun volume consigliato";
  $("over").textContent = busy ? "" : problem;
  renderActions(Boolean(problem) || !$("start").value, Boolean(problem));

  for (const b of $("modes").children) b.setAttribute("aria-pressed", b.dataset.mode === valve.mode);
  $("log").replaceChildren(...(valve.log.length
    ? valve.log.map((e) => el("li", {}, el("time", {}, e.time), el("span", {}, e.message)))
    : [el("li", { className: "soft" }, "Ancora nessun comando.")]));
}

function renderActions(noPlan, noOpen) {
  // While the valve runs this is called ten times a second: replacing the buttons would lose clicks
  const key = [valve.status, confirming, noPlan, noOpen, confirming && liters].join();
  if (key === shownActions) return;
  shownActions = key;

  const button = (text, onclick, className = "", disabled = false) => el("button", { className: `btn ${className}`, onclick, disabled }, text);
  const confirm = (value) => () => { confirming = value; render(); };
  const box = $("plan-actions");
  if (valve.status === "planned") {
    box.replaceChildren(button("Annulla il programma", () => valve.cancel()));
  } else if (valve.status === "open") {
    box.replaceChildren(el("p", { className: "soft" }, "Irrigazione in corso."));
  } else if (confirming) {
    box.replaceChildren(el("p", {}, `Aprire la valvola 01 per ${num(liters)} L?`),
      button("Sì, apri", () => { confirming = false; valve.open(liters); }, "primary"), button("Annulla", confirm(false)));
  } else {
    box.replaceChildren(button("Programma", () => valve.plan(liters, $("start").value), "primary", noPlan),
      button("Apri ora", confirm(true), "", noOpen));
  }
}
