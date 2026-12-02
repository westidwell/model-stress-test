// Checks Gemini support and the Import button. A stand-in server on this
// computer plays Google's Gemini API, so no real model is called and nothing
// is spent.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fakeClaudeApi, fakeGeminiApi } from "./helpers.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mst-gemini-"));
fs.cpSync(path.join(root, "config"), path.join(tmp, "config"), { recursive: true });
process.env.MST_CONFIG_DIR = path.join(tmp, "config");
process.env.MST_DATA_DIR = path.join(tmp, "data");
process.env.MST_ENV_FILE = path.join(tmp, ".env.local");
process.env.MST_NO_OPEN = "1";
for (const k of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"]) delete process.env[k];

const { listen } = await import("../src/server.js");
const runner = await import("../src/runner.js");
const { saveMatrix, saveFeatures, loadTask, normalizeMatrix, providerOf, getApiKey } = await import("../src/config.js");
const { computeCost, priceFor } = await import("../src/cost.js");
const { summarizeSession } = await import("../src/summary.js");
const { renderAnswer } = await import("../src/scorer.js");
const { runGemini } = await import("../src/providers/gemini.js");

const { server, port } = await listen(0);
const base = `http://127.0.0.1:${port}`;
const get = (p) => fetch(base + p);
const post = (p, body, headers = { "x-mst": "1" }) =>
  fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const json = async (r) => ({ status: r.status, body: await r.json() });
const answer = renderAnswer(loadTask().answerKey);
const prices = JSON.parse(fs.readFileSync(path.join(root, "config", "prices.json"), "utf8"));
const near = (a, b) => Math.abs(a - b) < 1e-12;

test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test("model names are sent to the right maker, and each maker has its own levels", () => {
  assert.equal(providerOf("gemini-4-argon"), "google");
  assert.equal(providerOf("models/gemini-3.8-flash"), "google");
  assert.equal(providerOf("claude-opus-5-5"), "anthropic");
  assert.equal(providerOf("some-other-model"), "anthropic");
  const rows = normalizeMatrix({ rows: [
    { model: "gemini-4-argon", effort: "max" },      // Gemini has no "max"
    { model: "gemini-3.1-flash-lite", effort: "minimal" },
    { model: "claude-opus-5-5", effort: "minimal" },  // Claude has no "minimal"
    { model: "claude-opus-5-5", effort: "xhigh" },
  ] });
  assert.deepEqual(rows.map((r) => r.effort), ["medium", "minimal", "medium", "xhigh"]);
});

test("a price change with a start date takes over on that date", () => {
  const before = priceFor(prices, "gemini-4-argon", "2026-11-30");
  const after = priceFor(prices, "gemini-4-argon", "2026-12-01");
  assert.deepEqual([before.input_per_mtok, before.output_per_mtok], [2, 10]);
  assert.deepEqual([after.input_per_mtok, after.output_per_mtok, after.cache_read_per_mtok], [4, 20, 0.2]);
  assert.equal(after.price_effective_from, "2026-12-01");
  assert.equal(after.changes, undefined, "the resolved price is a plain price");
  assert.equal(priceFor(prices, "gemini-3.8-flash", "2026-12-31").output_per_mtok, 3.75);
  assert.equal(priceFor(prices, "gemini-3.8-flash", "2027-01-01").output_per_mtok, 7.5);
  assert.equal(priceFor(prices, "claude-opus-5-5").output_per_mtok, 20, "models with no changes are untouched");
  assert.equal(priceFor(prices, "no-such-model"), null);
});

test("Gemini API: request shape, token reading, thinking billed once, and each way a run can end", async () => {
  const fake = await fakeGeminiApi({ answer });
  const call = (model, effort = "medium", apiKey = "g-test-key") => runGemini({ apiKey, baseURL: fake.url, model, effort, prompt: "the task", retryWaitsMs: [1, 1] });

  // Normal run: thinking is reported apart from the answer and both are billed as output.
  const argon = await call("gemini-4-argon", "high");
  assert.equal(argon.status, "ok");
  assert.equal(argon.output, answer, "thinking text is not part of the answer");
  assert.equal(argon.effortApplied, true);
  assert.deepEqual(argon.usage, { input_tokens: 1500, output_tokens: 1600, cache_creation_input_tokens: 0, cache_creation_1h_input_tokens: 0, cache_read_input_tokens: 0, thinking_tokens: 1200 });
  const sent = fake.seen[0];
  assert.deepEqual(sent.body, { contents: [{ parts: [{ text: "the task" }] }], generationConfig: { thinkingConfig: { thinkingLevel: "high" } } });
  assert.equal(sent.key, "g-test-key", "the key travels in the x-goog-api-key header");
  assert.ok(near(computeCost(argon.usage, priceFor(prices, "gemini-4-argon", "2026-12-01")), (1500 * 4 + 1600 * 20) / 1e6));

  // A level the model does not have: retried once without it, and flagged.
  const flash = await call("gemini-3.8-flash", "minimal");
  assert.equal(flash.status, "ok");
  assert.equal(flash.effortApplied, false);
  assert.match(flash.effortNote, /effort not supported/);
  assert.equal(fake.seen.filter((s) => s.model === "gemini-3.8-flash").length, 2);
  // Google cached part of the prompt by itself: that part is billed at the cache price.
  assert.equal(flash.usage.input_tokens, 476);
  assert.equal(flash.usage.cache_read_input_tokens, 1024);
  assert.equal(flash.usage.output_tokens, 700);
  const p = priceFor(prices, "gemini-3.1-flash-lite");
  assert.ok(near(computeCost(flash.usage, p), (476 * 0.25 + 1024 * 0.025 + 700 * 1.5) / 1e6));

  // If the API's own total shows the answer count already holds the thinking, it is not added twice.
  const incl = await call("gemini-incl");
  assert.equal(incl.usage.output_tokens, 900);
  assert.equal(incl.usage.thinking_tokens, 600);
  assert.match(incl.effortNote, /already included thinking/);
  assert.equal(incl.effortApplied, true);

  assert.equal((await call("gemini-cut")).status, "truncated");
  const blocked = await call("gemini-blocked");
  assert.equal(blocked.status, "refused");
  assert.equal(blocked.output, "");
  const missing = await call("gemini-nope");
  assert.equal(missing.status, "error");
  assert.match(missing.error, /does not know that model/);
  assert.match(missing.error, /Google says: models\/gemini-nope is not found/, "Google's own reason is shown, since it can name a replacement");
  // Busy server: waited and tried again, the way the Claude library does, and noted.
  const busy = await call("gemini-busy");
  assert.equal(busy.status, "ok");
  assert.match(busy.effortNote, /server was busy; tried again 2 times/);
  const down = await call("gemini-down");
  assert.equal(down.status, "error");
  assert.match(down.error, /Gemini API error 503: This model is currently experiencing high demand.*Tried 3 times/);
  assert.equal(fake.seen.filter((x) => x.model === "gemini-down").length, 3, "never more than two extra tries");
  const paid = await call("gemini-paid");
  assert.match(paid.error, /no free quota on this key. Turn on billing/);
  assert.equal(fake.seen.filter((x) => x.model === "gemini-paid").length, 1, "no point waiting: a zero free quota is not retried");
  const broken = await call("gemini-broken");
  assert.equal(broken.status, "error");
  assert.match(broken.error, /request is malformed/, "when it fails with and without the level, the real error is shown");
  const before = fake.seen.length;
  assert.match((await call("gemini-4-argon", "low", "wrong-key")).error, /key was rejected/);
  assert.equal(fake.seen.length, before + 1, "a bad key is not retried");
  fake.srv.close();
  assert.match((await call("gemini-4-argon")).error, /Could not reach the Gemini API/);
});

test("Gemini and Claude run side by side in one test, and the math check passes", async () => {
  const gem = await fakeGeminiApi({ answer });
  const claude = await fakeClaudeApi({ answer });
  saveMatrix([
    { model: "claude-opus-5-5", effort: "max", enabled: true },
    { model: "gemini-3.1-flash-lite", effort: "minimal", enabled: true },
    { model: "gemini-4-argon", effort: "high", enabled: true },
  ]);
  const { done } = runner.startSession({ mode: "api", overrides: {
    apiKey: "test-key", baseURL: claude.url, googleKey: "g-test-key", googleBaseURL: gem.url, features: { runsPerSetup: 2 } } });
  const s = await done;
  gem.srv.close(); claude.srv.close();
  assert.equal(s.status, "done");
  assert.equal(s.runs.length, 6);
  assert.ok(s.runs.every((r) => r.status === "ok" && r.score.passed === 10), JSON.stringify(s.runs.map((r) => [r.model, r.status, r.error])));
  assert.equal(claude.seen.length, 2);
  assert.equal(gem.seen.length, 4);
  const lite = s.runs.find((r) => r.model === "gemini-3.1-flash-lite");
  assert.ok(near(lite.costUsd, (1500 * 0.25 + 1600 * 1.5) / 1e6), "Flash-Lite at $0.25 in, $1.50 out");
  const argon = s.runs.find((r) => r.model === "gemini-4-argon");
  const ap = s.prices.models["gemini-4-argon"];
  assert.equal(ap.changes, undefined, "the saved price list holds the price in force on the day");
  assert.ok(near(argon.costUsd, (1500 * ap.input_per_mtok + 1600 * ap.output_per_mtok) / 1e6));
  const sum = summarizeSession(s);
  assert.ok(sum.check.ok, `off by ${sum.check.diffPct}%`);
  assert.equal(sum.check.runsCounted, 6);
  assert.ok(near(sum.setups[1].costPerPassingItem, lite.costUsd / 10));
});

test("keys are checked per maker, and the Gemini switch and Meter mode skip Gemini rows", async () => {
  saveMatrix([
    { model: "claude-haiku-5-5", effort: "low", enabled: true },
    { model: "gemini-4-argon", effort: "low", enabled: true },
  ]);
  assert.throws(() => runner.startSession({ mode: "api", overrides: { apiKey: "test-key" } }), /No Gemini API key yet/);
  assert.throws(() => runner.startSession({ mode: "api", overrides: { googleKey: "g" } }), /No Claude API key yet/);

  // Switch off: the Gemini row is left out and the test says so. No Gemini key is needed.
  saveFeatures({ gemini: false, demoMode: true });
  let run = runner.startSession({ mode: "demo", overrides: { features: { gemini: false, demoMode: true, runsPerSetup: 1 }, demoDelayMs: 0 } });
  let s = await run.done;
  assert.deepEqual(s.setups.map((x) => x.model), ["claude-haiku-5-5"]);
  assert.match(s.notes.join(" "), /Skipped 1 Gemini setup: the Gemini models switch is off/);
  // Switch on, Demo mode: both run.
  saveFeatures({ gemini: true });
  run = runner.startSession({ mode: "demo", overrides: { features: { demoMode: true, runsPerSetup: 1 }, demoDelayMs: 0 } });
  s = await run.done;
  assert.equal(s.setups.length, 2);
  // Only Gemini rows ticked, Meter mode: nothing to run, with a reason.
  saveMatrix([{ model: "gemini-4-argon", effort: "low", enabled: true }]);
  assert.throws(() => runner.startSession({ mode: "meter" }), /Meter mode reads a Claude plan/);
  // The switch works from the dashboard and from the file, like every other switch.
  const r = await json(await post("/api/features", { gemini: false }));
  assert.equal(r.body.features.gemini, false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, "config", "features.json"), "utf8")).gemini, false);
  await post("/api/features", { gemini: true });
});

test("the two keys are saved side by side, locally, and never sent back to the page", async () => {
  const claudeKey = "sk-ant-test-" + "c".repeat(40);
  const geminiKey = "AIzaTest-" + "g".repeat(30);
  assert.equal((await post("/api/key", { provider: "google", key: "short" })).status, 400);
  await post("/api/key", { key: claudeKey });
  let r = await json(await post("/api/key", { provider: "google", key: geminiKey }));
  assert.deepEqual(r.body.key, { set: true, source: ".env.local file", hint: "…gggg" });
  assert.equal(getApiKey("anthropic").key, claudeKey, "saving one key leaves the other alone");
  assert.equal(getApiKey("google").key, geminiKey);
  if (process.platform !== "win32") assert.equal(fs.statSync(process.env.MST_ENV_FILE).mode & 0o777, 0o600);
  const state = await (await get("/api/state")).text();
  assert.ok(!state.includes(claudeKey) && !state.includes(geminiKey));
  const st = JSON.parse(state);
  assert.equal(st.keys.google.set, true);
  assert.equal(st.keys.anthropic.set, true);
  await post("/api/key", { provider: "google", clear: true });
  assert.equal(getApiKey("google").key, "");
  assert.equal(getApiKey("anthropic").key, claudeKey);
  await post("/api/key", { clear: true });
  assert.equal(fs.existsSync(process.env.MST_ENV_FILE), false, "the file is removed when no key is left");
});

test("Import: a handoff results file is brought in, graded again and priced again here", async () => {
  // Make a real results file with the handoff grader.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mst-import-"));
  fs.mkdirSync(path.join(dir, "answers"));
  fs.writeFileSync(path.join(dir, "answers", "good.md"), answer);
  fs.writeFileSync(path.join(dir, "runs.csv"), [
    "model,setting,run,answer_file,status,input_tokens,output_tokens,thinking_tokens,output_includes_thinking,duration_seconds,meter_before_pct,meter_after_pct,note",
    "gemini-x,thinking_level=low,1,answers/good.md,ok,1000,400,600,no,5,,,",
    "gemini-x,thinking_level=low,2,answers/good.md,ok,1000,400,600,no,5,,,",
    "gemini-x,thinking_level=low,3,,error,,,,,,,,HTTP 503",
  ].join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "prices.json"), JSON.stringify({ source: "https://example.com/pricing", models: { "gemini-x": { input_per_mtok: 1, output_per_mtok: 10, pulled_on: "2026-11-30" } } }));
  fs.writeFileSync(path.join(dir, "run_info.json"), JSON.stringify({ harness: "test harness" }));
  const g = spawnSync(process.execPath, [path.join(root, "handoff", "grade.js"), "--dir", dir], { encoding: "utf8" });
  assert.equal(g.status, 0, g.stderr);
  const file = fs.readdirSync(path.join(dir, "results")).find((f) => f.endsWith(".json"));
  const results = JSON.parse(fs.readFileSync(path.join(dir, "results", file), "utf8"));

  // Tamper with it the way a careless or dishonest file might: a wrong answer
  // that claims a perfect score and no cost.
  results.runs[1].output = answer.replace(/\| 40 \|/, "| 41 |");
  results.runs[1].score = { passed: 10, total: 10, items: [] };
  results.runs[1].costUsd = 0;
  results.runs[0].output += "<script>alert(1)</script>";

  const r = await json(await post("/api/import", results));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.notEqual(r.body.id, results.id, "an imported test gets its own id");
  const s = (await json(await get(`/api/session/${r.body.id}`))).body;
  assert.equal(s.mode, "handoff");
  assert.equal(s.runs.length, 3);
  assert.equal(s.runs[0].score.passed, 10);
  assert.ok(s.runs[1].score.passed < 10, "the score in the file is ignored; the answer is graded again here");
  assert.ok(near(s.runs[1].costUsd, (1000 * 1 + 1000 * 10) / 1e6), "the cost in the file is ignored; it is worked out again here");
  assert.equal(s.runs[2].status, "error");
  assert.ok(s.summary.check.ok);
  assert.match(s.notes[0], /Imported from a results file/);
  assert.match(s.notes.join(" "), /test harness/);
  const listed = (await json(await get("/api/state"))).body.sessions.find((x) => x.id === r.body.id);
  assert.equal(listed.mode, "handoff");

  // A file made on the hard task is graded with the hard answer key, whichever
  // task this tool is switched to. A file from an unknown task says so.
  const hard = loadTask("hard");
  const hardFile = structuredClone(results);
  hardFile.task = { name: "anything", hash: hard.hash };
  hardFile.runs[0].output = renderAnswer(hard.answerKey);
  const h = (await json(await post("/api/import", hardFile))).body;
  const hs = (await json(await get(`/api/session/${h.id}`))).body;
  assert.equal(hs.task.id, "hard");
  assert.equal(hs.runs[0].score.passed, 10);
  assert.doesNotMatch(hs.notes.join(" "), /does not have/);
  const odd = structuredClone(results);
  odd.task = { name: "x", hash: "000000000000" };
  const o = (await json(await post("/api/import", odd))).body;
  assert.match((await json(await get(`/api/session/${o.id}`))).body.notes.join(" "), /a version of the task this tool does not have/);

  // Files that are not results files are turned away with a plain message.
  for (const bad of [{}, { setups: [], runs: [] }, { setups: [{ id: "s1", model: "" }], runs: [{ setupId: "s1" }] }, { setups: [{ id: "s1", model: "m" }], runs: [{ setupId: "zz" }] }]) {
    assert.equal((await post("/api/import", bad)).status, 400);
  }
  // Another website cannot import, and the switch turns it off.
  assert.equal((await post("/api/import", results, {})).status, 403);
  await post("/api/features", { importResults: false });
  assert.equal((await post("/api/import", results)).status, 403);
  await post("/api/features", { importResults: true });
});
