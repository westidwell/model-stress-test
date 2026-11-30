// Checks the pieces that have to be right for the numbers to mean anything:
// the answer key, the grader, the cost math and the statistics.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scoreOutput, renderAnswer, normRating, normSet, parseNumber } from "../src/scorer.js";
import { computeCost } from "../src/cost.js";
import { summarize } from "../src/stats.js";
import { reconcile } from "../src/reconcile.js";
import { normalizeFeatures, normalizeMatrix, loadTask } from "../src/config.js";

const fx = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const key = JSON.parse(fs.readFileSync(path.join(fx, "answer_key.json"), "utf8"));
const prices = JSON.parse(fs.readFileSync(path.join(fx, "..", "..", "config", "prices.json"), "utf8"));

test("the answer key matches the CSV when re-counted from scratch", () => {
  const [head, ...lines] = fs.readFileSync(path.join(fx, "door_schedule.csv"), "utf8").trim().split("\n");
  const cols = head.split(",");
  const rows = lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
  assert.equal(rows.length, 40);
  const count = (pred) => rows.filter(pred).length;
  const sum = (pred, col) => rows.filter(pred).reduce((a, r) => a + Number(r[col]), 0);
  for (const g of key.groups) {
    const pred = (r) => r.fire_rating === g.fire_rating && r.hardware_set === g.hardware_set;
    assert.equal(count(pred), g.openings);
    assert.equal(sum(pred, "leaves"), g.leaves);
    assert.equal(sum(pred, "hardware_cost_usd"), g.hardware_cost_usd);
  }
  assert.equal(key.groups.reduce((a, g) => a + g.openings, 0), 40);
  assert.equal(new Set(rows.map((r) => `${r.fire_rating}|${r.hardware_set}`)).size, key.groups.length);
  for (const g of key.by_fire_rating) assert.equal(sum((r) => r.fire_rating === g.fire_rating, "hardware_cost_usd"), g.hardware_cost_usd);
  for (const g of key.by_hardware_set) assert.equal(sum((r) => r.hardware_set === g.hardware_set, "leaves"), g.leaves);
  assert.deepEqual(key.grand_total, { openings: 40, leaves: sum(() => true, "leaves"), hardware_cost_usd: sum(() => true, "hardware_cost_usd") });
});

test("a perfect answer scores 10 out of 10", () => {
  const s = scoreOutput(renderAnswer(key), key);
  assert.equal(s.passed, 10, JSON.stringify(s.items.filter((i) => !i.pass)));
  assert.equal(s.total, 10);
});

test("the grader forgives formatting but not wrong numbers", () => {
  const messy = renderAnswer(key)
    .replace(/\| NR \|/g, "| **Non-Rated** |")
    .replace(/\| 20 MIN \|/g, "| 20 min |")
    .replace(/HW-1/g, "hw 1")
    .replace(/\$/g, "$ ");
  assert.equal(scoreOutput(`Here you go:\n\n${messy}\nDone.`, key).passed, 10);

  const wrongTotal = renderAnswer(key).replace(/\| 40 \| 50 \|/, "| 41 | 50 |");
  const s = scoreOutput(wrongTotal, key);
  assert.equal(s.passed, 9);
  assert.equal(s.items.find((i) => i.id === "total_openings").pass, false);

  const k2 = structuredClone(key);
  k2.groups[0].hardware_cost_usd += 15;
  const s2 = scoreOutput(renderAnswer(k2), key);
  assert.equal(s2.passed, 9);
  assert.equal(s2.items.find((i) => i.id === "group_cost").pass, false);
});

test("missing tables, extra groups and empty answers fail the right checks", () => {
  assert.equal(scoreOutput("", key).passed, 0);
  assert.equal(scoreOutput("I cannot do that.", key).passed, 0);
  const k = structuredClone(key);
  k.groups.push({ fire_rating: "90 MIN", hardware_set: "HW-1", openings: 0, leaves: 0, hardware_cost_usd: 0 });
  const s = scoreOutput(renderAnswer(k), key);
  assert.equal(s.items.find((i) => i.id === "groups").pass, false);
  assert.equal(s.items.find((i) => i.id === "group_openings").pass, true);
  const noTable3 = renderAnswer(key).split("**Table 3")[0] + "**Table 4: Grand total**\n\n| Openings | Leaves | Hardware Cost |\n|---|---|---|\n| 40 | 50 | $33,062 |\n";
  const s3 = scoreOutput(noTable3, key);
  assert.equal(s3.items.find((i) => i.id === "format").pass, false);
  assert.equal(s3.items.find((i) => i.id === "by_set").pass, false);
  assert.equal(s3.items.find((i) => i.id === "total_cost").pass, true);
});

test("label and number clean-up", () => {
  assert.equal(normRating("20-min"), "20 MIN");
  assert.equal(normRating("non-rated"), "NR");
  assert.equal(normSet("hw 3"), "HW-3");
  assert.equal(parseNumber("$1,305"), 1305);
  assert.equal(parseNumber("about 12"), null);
});

test("cost math matches hand arithmetic and real Claude Code figures", () => {
  const opus = prices.models["claude-opus-5-5"];
  // 2,000 input and 1,500 output on Opus 5.5: (2000*4 + 1500*20) / 1,000,000 = $0.038
  assert.ok(Math.abs(computeCost({ input_tokens: 2000, output_tokens: 1500 }, opus) - 0.038) < 1e-12);
  const haiku = prices.models["claude-haiku-5-5"];
  // Two real runs measured through Claude Code on 2026-11-27, with its reported cost.
  const a = computeCost({ input_tokens: 2, output_tokens: 4, cache_creation_input_tokens: 976, cache_creation_1h_input_tokens: 976, cache_read_input_tokens: 2733 }, haiku);
  assert.ok(Math.abs(a - 0.00022473) < 1e-9, String(a));
  const b = computeCost({ input_tokens: 2, output_tokens: 4, cache_creation_input_tokens: 1665, cache_creation_1h_input_tokens: 1665, cache_read_input_tokens: 0 }, haiku);
  assert.ok(Math.abs(b - 0.0003352) < 1e-9, String(b));
  // Haiku 5.5 switches to its higher price when one prompt is over 100,000 tokens.
  assert.ok(Math.abs(computeCost({ input_tokens: 150000, output_tokens: 1000 }, haiku) - (150000 * 0.5 + 1000 * 2.5) / 1e6) < 1e-12);
  assert.equal(computeCost({ input_tokens: 1 }, null), null);
});

test("median, min and max", () => {
  assert.deepEqual(summarize([3, 1, 2]), { n: 3, median: 2, min: 1, max: 3 });
  assert.deepEqual(summarize([4, 1]), { n: 2, median: 2.5, min: 1, max: 4 });
  assert.deepEqual(summarize([null, undefined]), { n: 0, median: null, min: null, max: null });
});

test("the math check flags a total that is more than 1% off", () => {
  const session = { prices, runs: [{ model: "claude-opus-5-5", usage: { input_tokens: 2000, output_tokens: 1500 } }] };
  assert.equal(reconcile(session, 0.038).ok, true);
  assert.equal(reconcile(session, 0.0385).ok, false);
});

test("config rules: usage tracking stays on, Pro stays off, runs clamp to 1-5", () => {
  const f = normalizeFeatures({ usageTracking: false, pro: { enabled: true }, runsPerSetup: 9, export: false });
  assert.equal(f.usageTracking, true);
  assert.equal(f.pro.enabled, false);
  assert.equal(f.runsPerSetup, 5);
  assert.equal(f.export, false);
  assert.equal(normalizeFeatures({ runsPerSetup: 0 }).runsPerSetup, 1);
  assert.deepEqual(normalizeMatrix({ rows: [{ model: " m ", effort: "bogus" }, { model: "" }] }), [{ model: "m", effort: "medium", enabled: true }]);
});

test("the hard task: its answer key matches its CSV, and it is a different task from the standard one", () => {
  const hard = loadTask("hard");
  const standard = loadTask("standard");
  // The standard task must never change: recorded results were made on this exact text.
  assert.equal(standard.hash, "27216164f780");
  assert.notEqual(hard.hash, standard.hash);
  const [head, ...lines] = fs.readFileSync(path.join(fx, "hard", "door_schedule.csv"), "utf8").trim().split("\n");
  const cols = head.split(",");
  const rows = lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
  assert.equal(rows.length, 240);
  const k = hard.answerKey;
  const sum = (pred, col) => rows.filter(pred).reduce((a, r) => a + Number(r[col]), 0);
  for (const g of k.groups) {
    const pred = (r) => r.fire_rating === g.fire_rating && r.hardware_set === g.hardware_set;
    assert.equal(rows.filter(pred).length, g.openings);
    assert.equal(sum(pred, "leaves"), g.leaves);
    assert.equal(sum(pred, "hardware_cost_usd"), g.hardware_cost_usd);
  }
  assert.equal(new Set(rows.map((r) => `${r.fire_rating}|${r.hardware_set}`)).size, k.groups.length);
  assert.equal(k.by_fire_rating.length, 5);
  assert.equal(k.by_hardware_set.length, 12);
  assert.equal(k.grand_total.openings, 240);
  assert.equal(k.grand_total.leaves, sum(() => true, "leaves"));
  assert.equal(k.grand_total.hardware_cost_usd, sum(() => true, "hardware_cost_usd"));
  // Graded with its own key it is perfect; graded with the other task's key it is not.
  assert.equal(scoreOutput(renderAnswer(k), k).passed, 10);
  assert.ok(scoreOutput(renderAnswer(k), standard.answerKey).passed < 5);
  assert.equal(normalizeFeatures({}).hardTask, false, "the hard task is off unless switched on");
});
