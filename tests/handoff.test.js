// Checks the handoff package: the kit for running the test in another harness.
// Its copies of the task and grader must match the main tool, and its grader
// must produce numbers the main tool agrees with.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadTask } from "../src/config.js";
import { renderAnswer } from "../src/scorer.js";
import { summarizeSession } from "../src/summary.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = path.join(root, "handoff");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const grade = (...args) => spawnSync(process.execPath, [path.join(pkg, "grade.js"), ...args], { encoding: "utf8" });

function workdir(runsCsv, prices) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mst-handoff-"));
  fs.mkdirSync(path.join(dir, "answers"));
  const key = JSON.parse(read(pkg, "grader", "answer_key.json"));
  const perfect = renderAnswer(key);
  fs.writeFileSync(path.join(dir, "answers", "good.md"), perfect);
  // Same answer with the grand-total cost wrong: fails exactly one check.
  fs.writeFileSync(path.join(dir, "answers", "one_wrong.md"), perfect.replace(/33,?062(?![\s\S]*33,?062)/, "33,063"));
  fs.writeFileSync(path.join(dir, "runs.csv"), runsCsv);
  if (prices) fs.writeFileSync(path.join(dir, "prices.json"), JSON.stringify(prices));
  fs.writeFileSync(path.join(dir, "run_info.json"), JSON.stringify({ harness: "test harness" }));
  return dir;
}
const HEAD = "model,setting,run,answer_file,status,input_tokens,output_tokens,thinking_tokens,output_includes_thinking,duration_seconds,meter_before_pct,meter_after_pct,note\n";

test("handoff package copies match the main tool", () => {
  const task = loadTask("standard");
  const hard = loadTask("hard");
  assert.equal(read(pkg, "TASK_PROMPT.md"), task.prompt, "run: npm run handoff");
  assert.equal(read(pkg, "TASK_PROMPT_HARD.md"), hard.prompt, "run: npm run handoff");
  assert.equal(read(pkg, "grader", "answer_key_hard.json"), read(root, "tests", "fixtures", "hard", "answer_key.json"), "run: npm run handoff");
  assert.equal(JSON.parse(read(pkg, "grader", "task_hard.json")).hash, hard.hash);
  assert.notEqual(task.hash, hard.hash);
  assert.equal(read(pkg, "grader", "scorer.js"), read(root, "src", "scorer.js"), "run: npm run handoff");
  assert.equal(read(pkg, "grader", "answer_key.json"), read(root, "tests", "fixtures", "answer_key.json"), "run: npm run handoff");
  assert.equal(JSON.parse(read(pkg, "grader", "task.json")).hash, task.hash);
  // The package ships empty: no runs, no prices filled in.
  assert.equal(read(pkg, "runs.csv"), HEAD);
  assert.deepEqual(JSON.parse(read(pkg, "prices.json")).models, {});
});

test("handoff grader self-test passes", () => {
  const r = grade("--selftest");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Self-test passed/);
  assert.doesNotMatch(r.stdout, /33,?062/, "the self-test must not print the answer");
});

test("handoff grader scores, prices, and writes results the dashboard accepts", () => {
  const dir = workdir(HEAD + [
    "model-a,thinking_level=low,1,answers/good.md,ok,1000,400,600,no,5,10,11,",
    "model-a,thinking_level=low,2,answers/one_wrong.md,,1000,400,600,no,5,,,",
    'model-a,thinking_level=low,3,,error,,,,,,,,"HTTP 503, gave up"',
    "model-b,default,1,answers/good.md,ok,\"1,000\",1000,600,yes,,,,",
    "model-c,default,1,answers/good.md,ok,1000,500,,,,,,no price for this one",
    "model-d,default,1,answers/good.md,ok,,,,,,,,no tokens",
  ].join("\n") + "\n", {
    source: "https://example.com/pricing",
    models: {
      "model-a": { input_per_mtok: 1, output_per_mtok: 10, pulled_on: "2026-11-28" },
      "model-b": { input_per_mtok: 2, output_per_mtok: 20, pulled_on: "2026-11-28" },
    },
  });
  const r = grade("--dir", dir);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const out = path.join(dir, "results");
  const file = fs.readdirSync(out).find((f) => f.endsWith(".json"));
  const session = JSON.parse(read(out, file));
  assert.match(session.id, /^[\w-]{6,60}$/, "id must be one the dashboard will load");
  assert.equal(session.mode, "handoff");

  const [a1, a2, a3, b1, c1, d1] = session.runs;
  assert.equal(a1.score.passed, 10);
  assert.equal(a2.score.passed, 9);
  assert.equal(a2.status, "ok");
  assert.equal(a3.status, "error");
  assert.equal(a3.score, undefined);
  // Thinking reported separately: billed output is 400 + 600.
  assert.equal(a1.usage.output_tokens, 1000);
  assert.ok(Math.abs(a1.costUsd - (1000 * 1 + 1000 * 10) / 1e6) < 1e-12);
  // Thinking already inside output: not added again.
  assert.equal(b1.usage.output_tokens, 1000);
  assert.equal(b1.usage.input_tokens, 1000);
  assert.ok(Math.abs(b1.costUsd - (1000 * 2 + 1000 * 20) / 1e6) < 1e-12);
  assert.equal(c1.priceMissing, true);
  assert.equal(c1.costUsd, null);
  assert.equal(d1.usage, undefined);
  assert.equal(d1.score.passed, 10);
  assert.deepEqual(a1.meter.deltaPct, 1);

  // The main tool reads the same file and agrees with the numbers.
  const sum = summarizeSession(session);
  assert.equal(sum.check.ok, true);
  const a = sum.setups.find((s) => s.model === "model-a");
  assert.ok(Math.abs(a.costPerPassingItem - (0.011 * 2) / 19) < 1e-12);
  assert.ok(a.flags.includes("1 run failed"));
  assert.ok(sum.setups.find((s) => s.model === "model-c").flags.includes("no price in config"));

  const md = read(out, "summary.md");
  assert.match(md, /model-a \| thinking_level=low \| 3 \(1 failed\)/);
  assert.match(md, /19 of 30/);
  const csv = read(out, "results.csv").trim().split("\n");
  assert.equal(csv.length, 7);
  assert.match(csv[3], /"HTTP 503, gave up"/);
});

test("handoff grader stops with a plain message when the files do not add up", () => {
  const noFlag = grade("--dir", workdir(HEAD + "model-a,default,1,answers/good.md,ok,1000,400,600,,,,,\n"));
  assert.equal(noFlag.status, 1);
  assert.match(noFlag.stderr, /output_includes_thinking must say yes or no/);
  const missing = grade("--dir", workdir(HEAD + "model-a,default,1,answers/nope.md,ok,1,1,,,,,,\n"));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /was not found/);
  const outside = grade("--dir", workdir(HEAD + "model-a,default,1,../../etc/hosts,ok,1,1,,,,,,\n"));
  assert.equal(outside.status, 1);
  assert.match(outside.stderr, /must be inside this folder/);
  const empty = grade("--dir", workdir(HEAD));
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /no runs/);
});

test("handoff grader: the hard task is graded with its own answer key", () => {
  const hardKey = JSON.parse(read(pkg, "grader", "answer_key_hard.json"));
  const dir = workdir(HEAD + "model-a,default,1,answers/hard.md,ok,5000,900,,,,,,\nmodel-a,default,2,answers/good.md,ok,5000,900,,,,,,\n");
  fs.writeFileSync(path.join(dir, "answers", "hard.md"), renderAnswer(hardKey));
  fs.writeFileSync(path.join(dir, "run_info.json"), JSON.stringify({ harness: "test harness", task: "hard" }));
  const r = grade("--dir", dir);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const out = path.join(dir, "results");
  const session = JSON.parse(read(out, fs.readdirSync(out).find((f) => f.endsWith(".json"))));
  assert.equal(session.task.id, "hard");
  assert.equal(session.task.hash, loadTask("hard").hash);
  assert.equal(session.runs[0].score.passed, 10);
  assert.ok(session.runs[1].score.passed < 5, "a standard-task answer does not pass the hard task");
  assert.match(read(out, "summary.md"), /hard \(240 openings\)/);
  // A task name the kit does not have stops the grader.
  fs.writeFileSync(path.join(dir, "run_info.json"), JSON.stringify({ harness: "x", task: "medium" }));
  const bad = grade("--dir", dir);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /must be "standard" or "hard"/);
});
