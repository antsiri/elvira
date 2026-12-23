// PREVIEW: a pretend valve that lives in the browser. Nothing reaches Solem.
// To connect the real one, keep the same methods and call the server inside them:
// the pages only use what is public here and redraw on every "change" event.

import { num } from "./format.js";

const LITERS_PER_HOUR = 1640; // example flow rate
const PREVIEW_SECONDS = 15; // an irrigation is played back in this time

class PreviewValve extends EventTarget {
  status = "closed"; // closed | planned | open
  liters = 0;
  done = 0;
  time = "";
  mode = "confirm"; // manual | confirm | auto: only shown, for now
  limits = { liters: 15000, hours: 10, rain: 5 }; // example values
  log = [];
  #timer;

  get rate() { return this.status === "open" ? LITERS_PER_HOUR : 0; }

  minutes(liters) { return Math.round((liters / LITERS_PER_HOUR) * 60); }

  /** Why these litres cannot be given, or "" when they can. */
  problem(liters) {
    if (!(liters > 0)) return "Scegli quanti litri dare.";
    if (liters > this.limits.liters) return `Supera il limite di ${num(this.limits.liters)} L per notte.`;
    if (this.minutes(liters) > this.limits.hours * 60) return `Supera il limite di ${this.limits.hours} ore di apertura.`;
    return "";
  }

  plan(liters, time) {
    if (this.status !== "closed" || this.problem(liters)) return;
    this.#set({ status: "planned", liters, time, done: 0 }, `Programmati ${num(liters)} L alle ${time}`);
  }

  cancel() {
    if (this.status === "planned") this.#set({ status: "closed" }, "Programma annullato");
  }

  open(liters) {
    if (this.status !== "closed" || this.problem(liters)) return;
    this.#set({ status: "open", liters, done: 0 }, `Aperta per ${num(liters)} L`);
    this.#timer = setInterval(() => {
      const done = Math.min(liters, this.done + liters / (PREVIEW_SECONDS * 10));
      if (done < liters) return this.#set({ done });
      clearInterval(this.#timer);
      this.#set({ done, status: "closed" }, "Chiusa a fine volume");
    }, 100);
  }

  stop() {
    if (this.status !== "open") return;
    clearInterval(this.#timer);
    this.#set({ status: "closed" }, `Fermata a ${num(this.done)} L`);
  }

  setMode(mode) { this.#set({ mode }); }
  setLimits(limits) { this.#set({ limits: { ...this.limits, ...limits } }); }

  #set(changes, message) {
    Object.assign(this, changes);
    if (message) {
      const time = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
      this.log = [{ time, message }, ...this.log].slice(0, 6);
    }
    this.dispatchEvent(new Event("change"));
  }
}

export const valve = new PreviewValve();
