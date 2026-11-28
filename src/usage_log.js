// Local-only usage log. One line per event, saved to data/usage_log.jsonl.
// Nothing in this file talks to the network.
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.js";

const file = () => path.join(DATA_DIR, "usage_log.jsonl");

export function logEvent(event, detail = {}) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(file(), JSON.stringify({ ts: new Date().toISOString(), event, ...detail }) + "\n");
  } catch { /* logging must never break a run */ }
}

export function readUsage() {
  let lines = [];
  try { lines = fs.readFileSync(file(), "utf8").split("\n").filter(Boolean); } catch { /* no log yet */ }
  const events = [];
  for (const l of lines) { try { events.push(JSON.parse(l)); } catch { /* skip a damaged line */ } }
  const counts = {};
  const clicks = {};
  for (const e of events) {
    counts[e.event] = (counts[e.event] || 0) + 1;
    if (e.event === "click" && e.target) clicks[e.target] = (clicks[e.target] || 0) + 1;
  }
  return { file: file(), total: events.length, counts, clicks, recent: events.slice(-30).reverse() };
}
