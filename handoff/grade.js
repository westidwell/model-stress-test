#!/usr/bin/env node
// Grades the answers saved by any model harness and works out what each
// correct result cost. No install and no network. Needs Node.js 18 or newer.
//
//   node grade.js              grade the runs listed in runs.csv
//   node grade.js --selftest   check the grader works on this machine
//   node grade.js --dir PATH   read runs.csv, prices.json, run_info.json and
//                              answers/ from another folder
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { scoreOutput, renderAnswer, CHECKLIST } from "./grader/scorer.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dirFlag = args.indexOf("--dir");
const work = dirFlag >= 0 && args[dirFlag + 1] ? path.resolve(args[dirFlag + 1]) : here;
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8").replace(/^﻿/, ""));
// The kit carries two sizes of the same test. run_info.json says which one was run.
const TASKS = {
  standard: { prompt: "TASK_PROMPT.md", key: "answer_key.json", info: "task.json" },
  hard: { prompt: "TASK_PROMPT_HARD.md", key: "answer_key_hard.json", info: "task_hard.json" },
};

if (args.includes("--selftest")) {
  for (const [name, t] of Object.entries(TASKS)) {
    const key = readJson(path.join(here, "grader", t.key));
    const good = scoreOutput(renderAnswer(key), key);
    const bad = scoreOutput("", key);
    if (good.passed !== 10 || bad.passed !== 0) {
      console.error(`Self-test FAILED on the ${name} task (perfect answer scored ${good.passed} of 10, empty answer scored ${bad.passed}). Do not trust results from this copy.`);
      process.exit(1);
    }
  }
  console.log("Self-test passed. The grader works on this machine.");
  process.exit(0);
}

// ---- Reading the fill-in files ----
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}
const csvCell = (v) => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
// "" means not recorded. Anything else must be a plain number.
function num(value, what, problems) {
  const s = String(value ?? "").trim().replace(/,/g, "");
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) { problems.push(`${what}: "${value}" is not a number.`); return null; }
  return n;
}
const median = (values) => {
  const v = values.filter((x) => typeof x === "number").sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};
const fail = (lines) => {
  console.error("Cannot grade yet:\n  - " + lines.join("\n  - "));
  process.exit(1);
};

const runsPath = path.join(work, "runs.csv");
if (!fs.existsSync(runsPath)) fail([`No runs.csv in ${work}.`]);
const table = parseCsv(fs.readFileSync(runsPath, "utf8"));
const head = (table.shift() || []).map((h) => h.trim().toLowerCase());
const NEEDED = ["model", "setting", "answer_file"];
const missingCols = NEEDED.filter((c) => !head.includes(c));
if (missingCols.length) fail([`runs.csv is missing the column${missingCols.length > 1 ? "s" : ""}: ${missingCols.join(", ")}. Keep the header row from the template.`]);
if (!table.length) fail(["runs.csv has no runs in it. Add one row per run."]);
const rows = table.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));

let prices = { source: "", models: {} };
try { prices = readJson(path.join(work, "prices.json")); } catch { /* optional: no prices means score only */ }
let info = {};
try { info = readJson(path.join(work, "run_info.json")); } catch { /* optional */ }
const which = String(info.task ?? "").trim().toLowerCase() || "standard";
if (!TASKS[which]) fail([`run_info.json says task "${info.task}". It must be "standard" or "hard".`]);
const answerKey = readJson(path.join(here, "grader", TASKS[which].key));
const task = readJson(path.join(here, "grader", TASKS[which].info));

// ---- One record per run ----
const problems = [];
const warnings = [];
const setups = [];
const runs = [];
const now = new Date().toISOString();
const STATUSES = ["ok", "error", "refused", "truncated"];

rows.forEach((r, i) => {
  const line = `runs.csv row ${i + 2}`;
  if (!r.model) { problems.push(`${line}: the model column is empty.`); return; }
  const setting = r.setting || "default";
  let setup = setups.find((s) => s.model === r.model && s.effort === setting);
  if (!setup) { setup = { id: `s${setups.length + 1}`, model: r.model, effort: setting }; setups.push(setup); }
  const runIndex = runs.filter((x) => x.setupId === setup.id).length + 1;

  let status = (r.status || "").toLowerCase();
  if (status && !STATUSES.includes(status)) { problems.push(`${line}: status must be one of ${STATUSES.join(", ")} (or left empty).`); return; }
  let output = "";
  if (r.answer_file) {
    const file = path.resolve(work, r.answer_file);
    if (!file.startsWith(work + path.sep)) { problems.push(`${line}: answer_file must be inside this folder.`); return; }
    if (fs.existsSync(file)) output = fs.readFileSync(file, "utf8");
    else if (status !== "error") { problems.push(`${line}: answer file "${r.answer_file}" was not found.`); return; }
  } else if (status !== "error") { problems.push(`${line}: answer_file is empty. Only a run with status "error" may have no answer file.`); return; }
  if (!status) status = output.trim() ? "ok" : "error";

  const inTok = num(r.input_tokens, `${line} input_tokens`, problems);
  const outTok = num(r.output_tokens, `${line} output_tokens`, problems);
  const thinkTok = num(r.thinking_tokens, `${line} thinking_tokens`, problems);
  const includes = (r.output_includes_thinking || "").toLowerCase();
  if (thinkTok > 0 && !["yes", "no"].includes(includes)) {
    problems.push(`${line}: thinking_tokens is filled in, so output_includes_thinking must say yes or no. Check your API's usage docs: is the thinking count already inside the output count?`);
    return;
  }
  const run = {
    id: `${setup.id}-r${runIndex}`, setupId: setup.id, model: r.model, effort: setting, runIndex,
    mode: "handoff", status, startedAt: now, finishedAt: now, output, effortApplied: null,
  };
  const secs = num(r.duration_seconds, `${line} duration_seconds`, problems);
  if (secs !== null) run.durationMs = Math.round(secs * 1000);
  if (r.note) { run.note = r.note; if (status !== "ok") run.error = r.note; }

  if (inTok !== null && outTok !== null) {
    // Thinking is billed as output. If the harness reported it separately, add it in.
    const billedOut = outTok + (includes === "no" ? thinkTok || 0 : 0);
    run.usage = { input_tokens: inTok, output_tokens: billedOut, thinking_tokens: thinkTok ?? 0 };
    const p = prices?.models?.[r.model];
    const priced = p && Number.isFinite(Number(p.input_per_mtok)) && Number.isFinite(Number(p.output_per_mtok)) && p.pulled_on;
    if (priced) run.costUsd = (inTok * Number(p.input_per_mtok) + billedOut * Number(p.output_per_mtok)) / 1_000_000;
    else { run.costUsd = null; run.priceMissing = true; }
  }
  const before = num(r.meter_before_pct, `${line} meter_before_pct`, problems);
  const after = num(r.meter_after_pct, `${line} meter_after_pct`, problems);
  if (before !== null && after !== null) run.meter = { window: "typed", beforePct: before, afterPct: after, deltaPct: Math.max(0, after - before), source: "typed" };
  if (status !== "error") run.score = scoreOutput(output, answerKey);
  runs.push(run);
});
if (problems.length) fail(problems);

// ---- Checks that do not stop grading, but belong on the record ----
try {
  const prompt = fs.readFileSync(path.join(here, TASKS[which].prompt), "utf8").replace(/\r\n/g, "\n");
  const hash = crypto.createHash("sha256").update(prompt).digest("hex").slice(0, 12);
  if (hash !== task.hash) warnings.push(`${TASKS[which].prompt} was changed. These results cannot be compared with runs of the original task.`);
} catch { warnings.push(`${TASKS[which].prompt} is missing, so the task could not be verified.`); }
if (!String(info.harness || "").trim()) warnings.push("run_info.json does not say what harness made the model calls.");
const noTokens = runs.filter((r) => r.status !== "error" && !r.usage).length;
if (noTokens) warnings.push(`${noTokens} run${noTokens > 1 ? "s have" : " has"} no token counts, so no cost.`);
const unpriced = [...new Set(runs.filter((r) => r.priceMissing).map((r) => r.model))];
if (unpriced.length) warnings.push(`No price (with a pulled_on date) in prices.json for: ${unpriced.join(", ")}. Those rows have no cost.`);
for (const s of setups) {
  const n = runs.filter((r) => r.setupId === s.id).length;
  if (n < 3) warnings.push(`${s.model} at ${s.effort} has ${n} run${n > 1 ? "s" : ""}. Three is the standard; fewer is too noisy to trust.`);
}

// ---- Per-setup numbers ----
const passesOf = (r) => (r.score ? r.score.passed : null);
const summary = setups.map((s) => {
  const mine = runs.filter((r) => r.setupId === s.id);
  const scores = mine.map(passesOf).filter((p) => p !== null);
  const costs = mine.map((r) => r.costUsd).filter((c) => typeof c === "number");
  const totalPassed = scores.reduce((a, b) => a + b, 0);
  const totalCost = costs.length ? costs.reduce((a, b) => a + b, 0) : null;
  const deltas = mine.map((r) => r.meter?.deltaPct).filter((d) => typeof d === "number");
  return {
    model: s.model, setting: s.effort, runs: mine.length,
    failed: mine.filter((r) => r.status === "error").length,
    scoreMedian: median(scores), scoreMin: scores.length ? Math.min(...scores) : null, scoreMax: scores.length ? Math.max(...scores) : null,
    totalPassed, totalCost,
    costPerPassingItem: totalCost !== null && totalPassed > 0 ? totalCost / totalPassed : null,
    inputTokens: median(mine.map((r) => r.usage?.input_tokens)),
    outputTokens: median(mine.map((r) => r.usage?.output_tokens)),
    thinkingTokens: median(mine.map((r) => r.usage?.thinking_tokens)),
    meterPct: deltas.length ? deltas.reduce((a, b) => a + b, 0) : null,
  };
});
const ranked = [...summary].sort((a, b) => (a.costPerPassingItem ?? Infinity) - (b.costPerPassingItem ?? Infinity) || b.totalPassed - a.totalPassed);

// ---- Write results ----
const id = `${now.replace(/[-:T]/g, "").slice(0, 14)}-handoff-${crypto.randomBytes(3).toString("hex")}`;
const usedPrices = Object.fromEntries(setups.map((s) => [s.model, prices?.models?.[s.model]]).filter(([, p]) => p));
const session = {
  id, appVersion: "handoff-1", mode: "handoff", meterSource: runs.some((r) => r.meter) ? "typed" : null,
  startedAt: now, finishedAt: now, status: "done", statusNote: null,
  task: { id: which, name: task.name, hash: task.hash },
  runsPerSetup: Math.max(...setups.map((s) => runs.filter((r) => r.setupId === s.id).length)),
  autoScoring: true, meterGuardPct: 0,
  prices: { source: prices?.source || "", models: usedPrices },
  setups, runs, meterReadings: [],
  notes: [`Run outside the tool. Harness: ${String(info.harness || "not stated").trim()}`, ...warnings],
  harness: info,
};
const outDir = path.join(work, "results");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, `${id}.json`), JSON.stringify(session, null, 2));

const usd = (v) => (v === null || v === undefined ? "n/a" : v < 0.01 ? `$${v.toFixed(5)}` : `$${v.toFixed(4)}`);
const n0 = (v) => (v === null || v === undefined ? "n/a" : Math.round(v).toLocaleString("en-US"));
const csvHead = ["model", "setting", "run", "status", "score_passed", "score_total", "prompt_tokens", "output_tokens_billed",
  "thinking_tokens", "cost_usd", "cost_per_passing_item_usd", "meter_before_pct", "meter_after_pct", "meter_delta_pct",
  "duration_seconds", "price_input_per_mtok", "price_output_per_mtok", "price_pulled_on", "note", ...CHECKLIST.map((c) => `check_${c.id}`)];
const csvLines = [csvHead.join(",")];
for (const r of runs) {
  const p = usedPrices[r.model] || {};
  const passed = passesOf(r);
  csvLines.push([
    r.model, r.effort, r.runIndex, r.status, passed, passed === null ? "" : 10,
    r.usage?.input_tokens, r.usage?.output_tokens, r.usage?.thinking_tokens,
    typeof r.costUsd === "number" ? r.costUsd.toFixed(6) : "",
    typeof r.costUsd === "number" && passed > 0 ? (r.costUsd / passed).toFixed(6) : "",
    r.meter?.beforePct, r.meter?.afterPct, r.meter?.deltaPct,
    typeof r.durationMs === "number" ? (r.durationMs / 1000).toFixed(1) : "",
    p.input_per_mtok, p.output_per_mtok, p.pulled_on, r.note || "",
    ...CHECKLIST.map((c) => { const it = r.score?.items.find((x) => x.id === c.id); return it ? (it.pass ? "pass" : "fail") : ""; }),
  ].map(csvCell).join(","));
}
fs.writeFileSync(path.join(outDir, "results.csv"), csvLines.join("\n") + "\n");

const md = [];
md.push("# Model stress test: handoff results", "");
md.push(`- Task: ${task.name} (task id ${task.hash})`);
md.push(`- Graded: ${now}`);
md.push(`- Harness: ${String(info.harness || "not stated").trim()}`);
if (info.run_by) md.push(`- Run by: ${info.run_by}`);
if (prices?.source) md.push(`- Prices from: ${prices.source}`);
md.push("", "Lower cost per passing item is better. Each run is graded on 10 pass/fail checks.", "");
md.push("| Model | Setting | Runs | Score (middle, low to high) | Checks passed | Total cost | Cost per passing item | Prompt tokens | Output tokens (billed) | Thinking tokens | Plan meter moved |");
md.push("|---|---|---|---|---|---|---|---|---|---|---|");
for (const s of ranked) {
  const score = s.scoreMedian === null ? "n/a" : `${s.scoreMedian} (${s.scoreMin} to ${s.scoreMax})`;
  md.push(`| ${s.model} | ${s.setting} | ${s.runs}${s.failed ? ` (${s.failed} failed)` : ""} | ${score} | ${s.totalPassed} of ${s.runs * 10} | ${usd(s.totalCost)} | ${usd(s.costPerPassingItem)} | ${n0(s.inputTokens)} | ${n0(s.outputTokens)} | ${n0(s.thinkingTokens)} | ${s.meterPct === null ? "n/a" : `${s.meterPct}%`} |`);
}
if (warnings.length) md.push("", "## Notes", "", ...warnings.map((w) => `- ${w}`));
md.push("", "## Each run", "", "| Model | Setting | Run | Status | Score | Cost | Failed checks |", "|---|---|---|---|---|---|---|");
for (const r of runs) {
  const failed = r.score ? r.score.items.filter((x) => !x.pass).map((x) => x.id).join(", ") || "none" : "not graded";
  md.push(`| ${r.model} | ${r.effort} | ${r.runIndex} | ${r.status} | ${r.score ? `${r.score.passed} of 10` : "n/a"} | ${usd(r.costUsd)} | ${failed} |`);
}
fs.writeFileSync(path.join(outDir, "summary.md"), md.join("\n") + "\n");

console.log(`Graded ${runs.length} run${runs.length > 1 ? "s" : ""} across ${setups.length} setup${setups.length > 1 ? "s" : ""}.\n`);
for (const s of ranked) {
  console.log(`  ${s.model} · ${s.setting}: ${s.totalPassed} of ${s.runs * 10} checks passed, cost per passing item ${usd(s.costPerPassingItem)}`);
}
if (warnings.length) console.log("\nNotes:\n  - " + warnings.join("\n  - "));
console.log(`\nSaved in ${outDir}:\n  summary.md\n  results.csv\n  ${id}.json`);
