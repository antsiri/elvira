// Optimal wp range, shared by "Oggi" and "Simulazione". Kept in this browser.
import { $ } from "./format.js";

const KEY = "elvira.range";
const DEFAULT = { low: -1.4, high: -1.2 }; // MPa, stem
const valid = (r) => Number.isFinite(r?.low) && Number.isFinite(r?.high) && r.low < r.high && r.high <= 0;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return valid(saved) ? saved : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export let range = load();

export function initRange(onChange) {
  const low = $("low"), high = $("high");
  low.value = range.low;
  high.value = range.high;
  $("range").addEventListener("submit", (e) => e.preventDefault());
  $("range").addEventListener("change", () => {
    const next = { low: low.valueAsNumber, high: high.valueAsNumber };
    const ok = valid(next);
    $("range-error").textContent = ok ? "" : "Il minimo deve essere più basso del massimo, e nessuno dei due sopra 0.";
    if (!ok) return;
    range = next;
    try { localStorage.setItem(KEY, JSON.stringify(range)); } catch { /* private mode: not saved */ }
    onChange();
  });
}
