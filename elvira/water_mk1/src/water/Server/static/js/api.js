// The only file that talks to the server. Endpoints: see Server/app.py.

async function get(path, params = {}) {
  let res;
  try {
    res = await fetch(`api/${path}?${new URLSearchParams(params)}`);
  } catch {
    throw new Error("Il server non risponde. Controlla che sia acceso.");
  }
  const body = await res.json().catch(() => null);
  if (res.ok && body !== null) return body;

  // FastAPI sends a string for our errors, a list for its own validation
  const detail = Array.isArray(body?.detail) ? body.detail.map((d) => d.msg).join("; ") : body?.detail;
  const err = new Error(detail || `Errore del server (${res.status})`);
  err.status = res.status;
  throw err;
}

export const getHistory = (zone) => get(`zones/${zone}/history`, { days: 400 });

export const getDecision = (zone, { low, high }, day) =>
  get(`zones/${zone}/decision`, { wp_low: low, wp_high: high, ...(day && { day }) });

export const getSimulation = ({ start, liters, every, low }) =>
  get("simulate", { start, liters, every, wp_low: low });
