// The only file that talks to the Python server. The contract is in README.md.
// A part of the server that is not written yet is replaced by js/demo.js, and the page says so.
// A server that is off or broken is an error: invented data never hide a fault.

import * as demo from "./demo.js";

const ROW = ["day", "wp", "et_mm", "rain_mm", "humidity", "liters"];
const DECISION = ["day", "status", "liters", "wp_no_irrigation", "wp_expected", "threshold", "note"];
const POINT = ["day", "wp", "depletion_mm", "liters", "below"];

/** Where each part comes from: "wait" | "live" | "demo" | "missing" | "error" */
export const sources = { history: "wait", decision: "wait", simulation: "wait" };
export const link = new EventTarget(); // "change" when a source changes

function mark(part, source) {
  if (sources[part] === source) return;
  sources[part] = source;
  link.dispatchEvent(new Event("change"));
}

function failure(message, props = {}) {
  return Object.assign(new Error(message), props);
}

async function get(path, params) {
  let res;
  try {
    res = await fetch(`api/${path}?${new URLSearchParams(params)}`);
  } catch {
    throw failure("Il server non risponde. Controlla che sia acceso.");
  }
  const body = await res.json().catch(() => null);
  if (res.ok && body !== null) return body;

  // No such endpoint: FastAPI says exactly "Not Found", a plain file server sends no JSON.
  // Our own 404 ("zone 3 not found") has another text and stays an error.
  const missing = res.status === 501 || (res.status === 404 && (body === null || body.detail === "Not Found"));
  // FastAPI sends a string for our errors, a list for its own validation
  const detail = Array.isArray(body?.detail) ? body.detail.map((d) => d.msg).join("; ") : body?.detail;
  throw failure(detail || `Errore del server (${res.status})`, { status: res.status, missing });
}

/** A misspelled field would show up as an empty number: better to say which one it is. */
function check(path, item, fields) {
  const absent = fields.filter((f) => item?.[f] === undefined);
  if (absent.length) throw failure(`La risposta di ${path} non ha: ${absent.join(", ")}.`);
}

function checkList(path, list, fields) {
  if (!Array.isArray(list) || !list.length) throw failure(`La risposta di ${path} deve essere una lista non vuota.`);
  for (const item of list) check(path, item, fields);
}

async function ask(part, load, fallback) {
  try {
    const body = await load();
    mark(part, "live");
    return body;
  } catch (err) {
    if (err.missing && fallback) {
      mark(part, "demo");
      return fallback();
    }
    // 4xx is an answer of a working server ("no data on that day")
    mark(part, err.missing ? "missing" : err.status >= 400 && err.status < 500 ? "live" : "error");
    throw err;
  }
}

/** Both zones together, so real and invented data are never side by side. */
export const getHistory = () =>
  ask("history", () => Promise.all([0, 1].map(async (zone) => {
    const path = `zones/${zone}/history`;
    const rows = await get(path, { days: 400 });
    checkList(path, rows, ROW);
    return rows;
  })), () => [demo.history(0), demo.history(1)]);

export async function getDecision(zone, { low, high }, day) {
  if (sources.history === "demo") {
    mark("decision", "demo");
    return demo.decision(zone, { low, high }, day);
  }
  // Real measures: an invented advice next to them could be taken for a real one
  const path = `zones/${zone}/decision`;
  return ask("decision", async () => {
    const body = await get(path, { wp_low: low, wp_high: high, ...(day && { day }) });
    check(path, body, DECISION);
    return body;
  });
}

export const getSimulation = ({ start, liters, every, low }) =>
  ask("simulation", async () => {
    const body = await get("simulate", { start, liters, every, wp_low: low });
    for (const policy of ["none", "calendar"]) checkList(`simulate (${policy})`, body[policy]?.points, POINT);
    return body;
  }, () => demo.simulation({ start, liters: Number(liters), every: Number(every), low }));
