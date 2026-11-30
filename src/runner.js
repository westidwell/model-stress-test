// Runs a test session: every enabled setup, N times each, one result record per run.
import crypto from "node:crypto";
import { loadFeatures, loadMatrix, loadPrices, loadTask, getApiKey, providerOf, PROVIDERS, VERSION } from "./config.js";
import { computeCost, priceFor } from "./cost.js";
import { scoreOutput } from "./scorer.js";
import { saveSession } from "./store.js";
import { logEvent } from "./usage_log.js";
import { runApi } from "./providers/api.js";
import { runGemini } from "./providers/gemini.js";
import { runClaudeCode, pingMeter } from "./providers/claude_code.js";
import { runDemo } from "./providers/demo.js";

let active = null; // { session, controller, meterWait }

export const isRunning = () => Boolean(active && active.session.status === "running");
export const activeSession = () => active?.session ?? null;
export const pendingMeterPrompt = () => active?.meterWait?.prompt ?? null;

const newId = () => `${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;

function buildSession({ mode, meterSource, features, matrix, prices, task }) {
  let rows = matrix.filter((r) => r.enabled);
  const notes = [];
  // Gemini rows need the Gemini switch on, and they only run with a key (API
  // mode) or as practice (Demo mode). Meter mode reads a Claude plan only.
  const gemini = rows.filter((r) => providerOf(r.model) === "google");
  if (gemini.length && !features.gemini) {
    rows = rows.filter((r) => !gemini.includes(r));
    notes.push(`Skipped ${gemini.length} Gemini setup${gemini.length > 1 ? "s" : ""}: the Gemini models switch is off.`);
  } else if (gemini.length && mode === "meter") {
    rows = rows.filter((r) => !gemini.includes(r));
    notes.push(`Skipped ${gemini.length} Gemini setup${gemini.length > 1 ? "s" : ""}: Meter mode reads a Claude plan. Gemini rows run in API mode.`);
  }
  if (!features.runMatrix) rows = rows.slice(0, 1); // matrix switched off: first row only
  const setups = rows.map((r, i) => ({ id: `s${i + 1}`, model: r.model, effort: r.effort }));
  const runs = [];
  for (const s of setups) {
    for (let i = 1; i <= features.runsPerSetup; i++) {
      runs.push({ id: `${s.id}-r${i}`, setupId: s.id, model: s.model, effort: s.effort, runIndex: i, mode, status: "queued" });
    }
  }
  return {
    id: newId(), appVersion: VERSION, mode, meterSource: mode === "meter" ? meterSource : null,
    startedAt: new Date().toISOString(), finishedAt: null, status: "running", statusNote: null,
    task: { id: task.id, name: task.name, hash: task.hash },
    runsPerSetup: features.runsPerSetup, autoScoring: features.autoScoring, meterGuardPct: features.meterGuardPct,
    prices: { source: prices.source, models: Object.fromEntries(setups.map((s) => [s.model, priceFor(prices, s.model)]).filter(([, p]) => p)) },
    setups, runs, meterReadings: [], notes,
  };
}

// Fill a run record from what a provider returned.
function applyResult(session, run, result, task) {
  run.finishedAt = new Date().toISOString();
  run.durationMs = Date.parse(run.finishedAt) - Date.parse(run.startedAt);
  run.status = result.status;
  if (result.error) run.error = result.error;
  run.effortApplied = result.effortApplied ?? null;
  run.effortNote = result.effortNote ?? null;
  run.stopReason = result.stopReason ?? null;
  run.output = result.output ?? "";
  if (result.usage) {
    run.usage = result.usage;
    const price = session.prices.models[run.model];
    if (price) run.costUsd = computeCost(result.usage, price);
    else { run.costUsd = null; run.priceMissing = true; }
  }
  if (typeof result.reportedCostUsd === "number") run.reportedCostUsd = result.reportedCostUsd;
  if (session.autoScoring && result.status !== "error") run.score = scoreOutput(run.output, task.answerKey);
}

async function runOne(session, run, task, ctx) {
  run.status = "running";
  run.startedAt = new Date().toISOString();
  const common = { model: run.model, effort: run.effort, prompt: task.prompt, signal: ctx.controller.signal };
  let result;
  try {
    if (session.mode === "api" && providerOf(run.model) === "google") result = await runGemini({ ...common, apiKey: ctx.googleKey, baseURL: ctx.googleBaseURL });
    else if (session.mode === "api") result = await runApi({ ...common, apiKey: ctx.apiKey, baseURL: ctx.baseURL });
    else if (session.mode === "meter") result = await runClaudeCode(common);
    else result = await runDemo({ ...common, answerKey: task.answerKey, runIndex: run.runIndex, seed: ctx.demoSeed, delayMs: ctx.demoDelayMs });
  } catch (e) {
    result = { status: "error", error: String(e?.message || e) };
  }
  applyResult(session, run, result, task);
  return result;
}

// Ask the person to type the plan meter percent, and wait for the answer.
function askForMeter(prompt) {
  return new Promise((resolve) => { active.meterWait = { prompt, resolve }; });
}
export function answerMeterPrompt(value) {
  if (!active?.meterWait) return false;
  const { resolve } = active.meterWait;
  active.meterWait = null;
  const n = Number(value);
  resolve(value === null || value === "" || !Number.isFinite(n) ? null : Math.min(100, Math.max(0, n)));
  return true;
}

async function runMeterSession(session, task, ctx) {
  const signal = ctx.controller.signal;
  let manual = session.meterSource === "manual";
  let last = null; // most recent meter reading { window, pct, ... }
  const record = (reading, label) => { if (reading) session.meterReadings.push({ label, ...reading }); };

  if (!manual) {
    const ping = await pingMeter({ signal });
    if (ping.usesPlan === false) session.notes.push("Claude Code is signed in with an API key, not a Claude plan, so there is no plan meter to read.");
    if (ping.meter) { last = ping.meter; record(last, "start"); }
    else {
      manual = true;
      session.notes.push("Could not read the plan meter automatically. Switched to typing it in.");
    }
  }
  const guardHit = () =>
    session.meterGuardPct > 0 && last && (last.pct >= session.meterGuardPct || last.usingOverage);

  for (const setup of session.setups) {
    if (signal.aborted) break;
    if (manual) {
      const v = await askForMeter({ when: "before", setup, text: `Before ${setup.model} at ${setup.effort}: what percent does your plan usage meter show?` });
      if (signal.aborted) break;
      last = v === null ? null : { window: "typed", pct: v, windows: { typed: v }, usingOverage: false, readAt: new Date().toISOString() };
      record(last, `before ${setup.id}`);
    }
    if (guardHit()) {
      session.status = "stopped";
      session.statusNote = `Stopped by the meter guard: the plan meter reads ${last.pct}% and the guard is set to ${session.meterGuardPct}%.`;
      break;
    }
    const setupRuns = session.runs.filter((r) => r.setupId === setup.id);
    for (const run of setupRuns) {
      if (signal.aborted) break;
      const before = last;
      const result = await runOne(session, run, task, ctx);
      if (!manual && result.meterAfter) {
        last = result.meterAfter;
        record(last, `after ${run.id}`);
        const comparable = before && before.window === last.window;
        run.meter = { window: last.window, beforePct: comparable ? before.pct : null, afterPct: last.pct,
          deltaPct: comparable ? Math.max(0, Math.round((last.pct - before.pct) * 100) / 100) : null, source: "auto" };
      }
      saveSession(session);
      if (!manual && guardHit()) break;
    }
    if (manual && !signal.aborted) {
      const before = last;
      const v = await askForMeter({ when: "after", setup, text: `After ${setup.model} at ${setup.effort}: what percent does the meter show now?` });
      if (v !== null) {
        last = { window: "typed", pct: v, windows: { typed: v }, usingOverage: false, readAt: new Date().toISOString() };
        record(last, `after ${setup.id}`);
        if (before) {
          // One typed reading covers the whole setup, so split it evenly across its runs.
          const done = setupRuns.filter((r) => r.status !== "queued");
          const each = Math.max(0, v - before.pct) / (done.length || 1);
          for (const r of done) r.meter = { window: "typed", beforePct: before.pct, afterPct: v, deltaPct: Math.round(each * 1000) / 1000, source: "typed" };
        }
      }
      saveSession(session);
    }
  }
}

async function runPooled(session, task, ctx, width) {
  const queue = [...session.runs];
  const worker = async () => {
    for (;;) {
      const run = queue.shift();
      if (!run || ctx.controller.signal.aborted) return;
      await runOne(session, run, task, ctx);
      saveSession(session);
    }
  };
  await Promise.all(Array.from({ length: width }, worker));
}

export function startSession({ mode, meterSource = "auto", overrides = {} }) {
  if (isRunning()) throw new Error("A test is already running. Stop it first.");
  const features = { ...loadFeatures(), ...(overrides.features || {}) };
  if (mode === "api" && !features.apiMode) throw new Error("API mode is switched off.");
  if (mode === "meter" && !features.meterMode) throw new Error("Meter mode is switched off.");
  if (mode === "demo" && !features.demoMode) throw new Error("Demo mode is switched off.");
  if (!["api", "meter", "demo"].includes(mode)) throw new Error("Unknown mode.");
  const apiKey = overrides.apiKey ?? getApiKey("anthropic").key;
  const googleKey = overrides.googleKey ?? getApiKey("google").key;
  const task = loadTask(features.hardTask ? "hard" : "standard");
  const session = buildSession({ mode, meterSource, features, matrix: loadMatrix(), prices: loadPrices(), task });
  if (session.setups.length === 0) throw new Error(session.notes[0] || "No setups are switched on. Tick at least one row.");
  if (mode === "api") {
    // Each maker's rows need that maker's key.
    const have = { anthropic: apiKey, google: googleKey };
    for (const provider of new Set(session.setups.map((s) => providerOf(s.model)))) {
      if (!have[provider]) throw new Error(`No ${PROVIDERS[provider].label} API key yet. Paste one in first, or untick the ${PROVIDERS[provider].label} rows.`);
    }
  }

  const ctx = { controller: new AbortController(), apiKey, baseURL: overrides.baseURL,
    googleKey, googleBaseURL: overrides.googleBaseURL,
    demoSeed: overrides.demoSeed, demoDelayMs: overrides.demoDelayMs };
  active = { session, controller: ctx.controller, meterWait: null };
  saveSession(session);
  logEvent("run_started", { session: session.id, mode, setups: session.setups.length, runsPerSetup: session.runsPerSetup });

  const done = (async () => {
    try {
      if (mode === "meter") await runMeterSession(session, task, ctx); // one at a time, so meter readings line up
      else await runPooled(session, task, ctx, mode === "api" ? 3 : 2);
      if (ctx.controller.signal.aborted) { session.status = "cancelled"; session.statusNote = "Stopped by you."; }
      else if (session.status === "running") session.status = "done";
    } catch (e) {
      session.status = "error";
      session.statusNote = String(e?.message || e);
    }
    // Anything still waiting never ran.
    for (const r of session.runs) if (r.status === "queued" || r.status === "running") r.status = "skipped";
    session.finishedAt = new Date().toISOString();
    saveSession(session);
    logEvent("run_finished", { session: session.id, status: session.status, runs: session.runs.filter((r) => r.status !== "skipped").length });
    return session;
  })();
  return { session, done };
}

export function cancelSession() {
  if (!isRunning()) return false;
  active.controller.abort();
  if (active.meterWait) answerMeterPrompt(null);
  return true;
}

// A run done by hand: the person ran the prompt in the Claude app and pasted the answer.
export function recordManualRun({ model, effort, output, meterBefore, meterAfter }) {
  const features = loadFeatures();
  const task = loadTask();
  const prices = loadPrices();
  const session = {
    id: newId(), appVersion: VERSION, mode: "paste", meterSource: "typed",
    startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), status: "done", statusNote: null,
    task: { id: task.id, name: task.name, hash: task.hash }, runsPerSetup: 1, autoScoring: features.autoScoring,
    prices: { source: prices.source, models: {} },
    setups: [{ id: "s1", model, effort }], runs: [], meterReadings: [],
    notes: ["Pasted by hand. Token counts are not known for this run, so there is no dollar cost."],
  };
  const b = Number(meterBefore), a = Number(meterAfter);
  const hasMeter = meterBefore !== "" && meterAfter !== "" && Number.isFinite(b) && Number.isFinite(a);
  const run = { id: "s1-r1", setupId: "s1", model, effort, runIndex: 1, mode: "paste", status: "ok",
    startedAt: session.startedAt, finishedAt: session.finishedAt, output: String(output || ""), effortApplied: null };
  if (hasMeter) run.meter = { window: "typed", beforePct: b, afterPct: a, deltaPct: Math.max(0, a - b), source: "typed" };
  if (features.autoScoring) run.score = scoreOutput(run.output, task.answerKey);
  session.runs.push(run);
  saveSession(session);
  logEvent("run_started", { session: session.id, mode: "paste", setups: 1, runsPerSetup: 1 });
  return session;
}
