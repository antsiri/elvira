// INVENTED data, used by api.js while the Python server is incomplete. No real measure is in here.
// Same shape as the server answers; the soil follows the formulas of Simulation/bucket.py.

import { addDays } from "./format.js";

const FIRST = "2026-04-20", DAYS = 100;
const SOIL = {
  0: { taw: 90, kc: 0.6, start: 30 },
  1: { taw: 120, kc: 0.5, start: 45 },
};
const LITERS_PER_MM = 1100, WP_FULL = -0.1, WP_DRY = -6;

const round = (v, digits) => Number(v.toFixed(digits));
const noise = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }; // 0..1, always the same

const WEATHER = Array.from({ length: DAYS }, (_, i) => {
  const rain = noise(i) > 0.88 ? round(3 + 14 * noise(i + 500), 1) : 0;
  return {
    day: addDays(FIRST, i),
    rain_mm: rain,
    et_mm: round((rain ? 2 : 3.6) + (2 * i) / DAYS + noise(i + 900), 1),
    humidity: Math.round((rain ? 74 : 52) + 12 * noise(i + 300)),
  };
});

function nextDepletion(d, w, liters, { taw, kc }) {
  const stress = d <= taw / 2 ? 1 : Math.max(0, (taw - d) / (taw / 2));
  const rain = w.rain_mm >= 2 ? w.rain_mm : 0;
  return Math.min(taw, Math.max(0, d + stress * kc * w.et_mm - rain - liters / LITERS_PER_MM));
}
const potential = (d, { taw }) => WP_FULL + (WP_DRY - WP_FULL) * (d / taw) ** 2;

function build(zone) {
  const soil = SOIL[zone];
  let d = soil.start;
  return WEATHER.map((w, i) => {
    const liters = zone === 1 && d > 55 && i % 4 === 0 ? 7000 : 0;
    const row = { ...w, wp: round(Math.min(0, potential(d, soil) + 0.12 * (noise(i + 40 * zone + 70) - 0.5)), 2), liters };
    d = nextDepletion(d, w, liters, soil);
    return { row, after: d };
  });
}
const ZONES = { 0: build(0), 1: build(1) };

export const history = (zone) => ZONES[zone].map((z) => z.row);

export function decision(zone, { low }, day) {
  day ??= WEATHER.at(-1).day; // the page sends null for "the last one"
  const now = ZONES[zone].find((z) => z.row.day === day);
  if (!now) throw Object.assign(new Error(`nessun dato di esempio per il ${day}`), { status: 404 });
  const after = (liters) => round(potential(Math.max(0, now.after - liters / LITERS_PER_MM), SOIL[zone]), 2);
  const base = after(0);
  let liters = 0;
  while (after(liters) < low && liters < 15000) liters += 500;
  const status = !liters ? "no_irrigation" : after(liters) >= low ? "irrigate" : "insufficient";
  return { zone, day, status, liters, wp_no_irrigation: base, wp_expected: after(liters), threshold: low, note: "" };
}

export function simulation({ start, liters, every, low }) {
  const first = WEATHER.findIndex((w) => w.day === start);
  if (first < 0 || first === DAYS - 1) {
    throw Object.assign(new Error(`I dati di esempio vanno dal ${FIRST} al ${WEATHER.at(-2).day}.`), { status: 422 });
  }
  const run = (volume) => {
    let d = 0;
    const points = [];
    for (let i = first; i < DAYS - 1; i++) {
      const given = (i - first) % every === 0 ? volume : 0;
      d = nextDepletion(d, WEATHER[i], given, SOIL[1]);
      const wp = round(Math.min(0, potential(d, SOIL[1]) + 0.12 * (noise(i + 200) - 0.5)), 2);
      points.push({ day: WEATHER[i + 1].day, wp, depletion_mm: round(d, 1), liters: given, below: wp < low });
    }
    return { days_below: points.filter((p) => p.below).length, liters: points.reduce((s, p) => s + p.liters, 0), points };
  };
  return { none: run(0), calendar: run(liters) };
}
