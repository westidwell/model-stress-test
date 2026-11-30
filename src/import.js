// Brings in results from a test that was run somewhere else with the handoff
// package (the .json file in its results folder).
//
// The file comes from outside, so nothing in it is trusted as-is. Only known
// fields are copied, sizes are capped, every answer is graded again here with
// this tool's own answer key, and every cost is worked out again here from the
// token counts and the prices in the file.
import crypto from "node:crypto";
import { loadTask, taskByHash, VERSION } from "./config.js";
import { computeCost } from "./cost.js";
import { scoreOutput } from "./scorer.js";
import { saveSession } from "./store.js";
import { logEvent } from "./usage_log.js";

const text = (v, max) => String(v ?? "").slice(0, max);
const count = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
const STATUSES = ["ok", "error", "refused", "truncated", "skipped"];
const MODES = ["api", "meter", "paste", "handoff"];

export function importSession(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.setups) || !Array.isArray(raw.runs)) {
    throw new Error("That file is not a results file. Pick the .json file from the handoff package's results folder.");
  }
  if (raw.setups.length === 0 || raw.runs.length === 0) throw new Error("That results file has no runs in it.");
  if (raw.setups.length > 24 || raw.runs.length > 200) throw new Error("That results file is too big to import.");
  // Grade with the answer key of the task the file was made with (standard or
  // hard). If the file's task is not one this tool knows, use the current one
  // and say so in the notes.
  const known = taskByHash(text(raw.task?.hash, 40));
  const task = known || loadTask();
  const now = new Date().toISOString();

  const setups = raw.setups.map((s, i) => ({ id: `s${i + 1}`, from: text(s?.id, 40), model: text(s?.model, 100), effort: text(s?.effort, 60) || "default" }));
  if (setups.some((s) => !s.model)) throw new Error("A setup in that file has no model name.");

  const prices = {};
  for (const s of setups) {
    const p = raw.prices?.models?.[s.model];
    const inP = Number(p?.input_per_mtok), outP = Number(p?.output_per_mtok);
    if (!p || !Number.isFinite(inP) || !Number.isFinite(outP) || inP < 0 || outP < 0) continue;
    prices[s.model] = { input_per_mtok: inP, output_per_mtok: outP, pulled_on: text(p.pulled_on, 20) };
    const cacheP = Number(p.cache_read_per_mtok);
    if (Number.isFinite(cacheP) && cacheP >= 0) prices[s.model].cache_read_per_mtok = cacheP;
  }

  const runs = [];
  for (const r of raw.runs) {
    const setup = setups.find((s) => s.from === text(r?.setupId, 40));
    if (!setup) throw new Error("A run in that file does not belong to any setup.");
    const status = STATUSES.includes(r.status) ? r.status : "error";
    const run = {
      id: `${setup.id}-r${runs.filter((x) => x.setupId === setup.id).length + 1}`, setupId: setup.id,
      model: setup.model, effort: setup.effort, runIndex: runs.filter((x) => x.setupId === setup.id).length + 1,
      mode: "handoff", status, startedAt: now, finishedAt: now, output: text(r.output, 200_000), effortApplied: null,
    };
    if (Number.isFinite(Number(r.durationMs)) && Number(r.durationMs) >= 0) run.durationMs = Number(r.durationMs);
    if (r.error) run.error = text(r.error, 300);
    if (r.usage && typeof r.usage === "object") {
      run.usage = {
        input_tokens: count(r.usage.input_tokens), output_tokens: count(r.usage.output_tokens),
        cache_creation_input_tokens: 0, cache_creation_1h_input_tokens: 0,
        cache_read_input_tokens: count(r.usage.cache_read_input_tokens), thinking_tokens: count(r.usage.thinking_tokens),
      };
      if (prices[setup.model]) run.costUsd = computeCost(run.usage, prices[setup.model]);
      else { run.costUsd = null; run.priceMissing = true; }
    }
    const before = Number(r.meter?.beforePct), after = Number(r.meter?.afterPct);
    if (r.meter && Number.isFinite(before) && Number.isFinite(after)) {
      run.meter = { window: "typed", beforePct: before, afterPct: after, deltaPct: Math.max(0, after - before), source: "typed" };
    }
    if (status !== "error" && status !== "skipped") run.score = scoreOutput(run.output, task.answerKey);
    runs.push(run);
  }

  const sameTask = Boolean(known);
  const session = {
    id: `${now.replace(/[-:T]/g, "").slice(0, 14)}-import-${crypto.randomBytes(3).toString("hex")}`,
    appVersion: VERSION, mode: MODES.includes(raw.mode) ? raw.mode : "handoff", meterSource: runs.some((r) => r.meter) ? "typed" : null,
    startedAt: now, finishedAt: now, status: "done", statusNote: null,
    task: { id: task.id, name: task.name, hash: task.hash },
    runsPerSetup: Math.max(...setups.map((s) => runs.filter((r) => r.setupId === s.id).length)),
    autoScoring: true, meterGuardPct: 0,
    prices: { source: text(raw.prices?.source, 300), models: prices },
    setups: setups.map(({ from, ...s }) => s), runs, meterReadings: [],
    notes: [
      "Imported from a results file. Answers were graded again here, and costs were worked out again from the token counts and the prices in the file.",
      ...(sameTask ? [] : ["The file was made with a version of the task this tool does not have. It was graded with the current task. Compare with care."]),
      ...(Array.isArray(raw.notes) ? raw.notes.slice(0, 8).map((n) => text(n, 300)) : []),
    ],
  };
  saveSession(session);
  logEvent("import", { session: session.id, setups: setups.length, runs: runs.length });
  return session;
}
