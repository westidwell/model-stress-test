// End-to-end checks. They start the real local server against a throwaway copy
// of the config, press the same buttons the dashboard presses, and look at the
// results. No real model is called and nothing is spent: Demo mode stands in for
// the models, and a stand-in server on this computer plays the Claude API.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mst-test-"));
fs.cpSync(path.join(root, "config"), path.join(tmp, "config"), { recursive: true });
process.env.MST_CONFIG_DIR = path.join(tmp, "config");
process.env.MST_DATA_DIR = path.join(tmp, "data");
process.env.MST_ENV_FILE = path.join(tmp, ".env.local");
delete process.env.ANTHROPIC_API_KEY;

const { listen } = await import("../src/server.js");
const runner = await import("../src/runner.js");
const { loadSession } = await import("../src/store.js");
const { summarizeSession } = await import("../src/summary.js");
const { readUsage } = await import("../src/usage_log.js");

const { server, port } = await listen(0);
const base = `http://127.0.0.1:${port}`;
const get = (p) => fetch(base + p);
const post = (p, body, headers = { "x-mst": "1" }) =>
  fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const json = async (r) => ({ status: r.status, body: await r.json() });
const featuresFile = path.join(tmp, "config", "features.json");
const editFile = (patch) => fs.writeFileSync(featuresFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(featuresFile, "utf8")), ...patch }, null, 2));

async function waitUntilIdle() {
  for (let i = 0; i < 400; i++) {
    const s = (await json(await get("/api/state"))).body;
    if (!s.running) return s;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("the run never finished");
}

test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test("the dashboard page and state load", async () => {
  const page = await get("/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Model Stress Test/);
  const s = (await json(await get("/api/state"))).body;
  assert.equal(s.matrix.length, 10, "6 Claude rows, plus 4 Gemini rows that start unticked");
  assert.equal(s.matrix.filter((r) => r.enabled).length, 6);
  assert.equal(s.features.runsPerSetup, 3);
  assert.equal(s.key.set, false);
});

test("requests from other websites are blocked", async () => {
  assert.equal((await post("/api/features", { export: false }, {})).status, 403);
  // A page on another site that points its own name at this computer is turned away.
  const status = await new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: "/api/state", headers: { host: "evil.example" } }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
  });
  assert.equal(status, 403);
});

test("every switch works from the dashboard and from the config file", async () => {
  // Demo mode is off by default, so a demo run is refused.
  assert.equal((await post("/api/run/start", { mode: "demo" })).status, 400);
  // Turn it on from the dashboard.
  let r = await json(await post("/api/features", { demoMode: true }));
  assert.equal(r.body.features.demoMode, true);
  assert.equal(JSON.parse(fs.readFileSync(featuresFile, "utf8")).demoMode, true, "dashboard change is written to the config file");
  // Turn export off by editing the file, the way a person would in a text editor.
  editFile({ export: false });
  assert.equal((await json(await get("/api/state"))).body.features.export, false, "file edit shows up in the dashboard");
  // Locked and placeholder switches cannot be changed.
  r = await json(await post("/api/features", { usageTracking: false, pro: { enabled: true } }));
  assert.equal(r.body.features.usageTracking, true);
  assert.equal(r.body.features.pro.enabled, false);
  // API mode and Meter mode refuse to start when switched off.
  await post("/api/features", { apiMode: false, meterMode: false });
  assert.match((await json(await post("/api/run/start", { mode: "api" }))).body.error, /switched off/);
  assert.match((await json(await post("/api/run/start", { mode: "meter" }))).body.error, /switched off/);
  assert.equal((await post("/api/run/paste", { model: "m", effort: "low", output: "x" })).status, 400);
  await post("/api/features", { apiMode: true, meterMode: true });
  // With API mode on but no key, the tool says so in plain words.
  assert.match((await json(await post("/api/run/start", { mode: "api" }))).body.error, /No Claude API key yet/);
});

test("a full run finishes, scores, prices and reconciles", async () => {
  const started = await json(await post("/api/run/start", { mode: "demo" }));
  assert.equal(started.status, 200);
  assert.equal((await post("/api/run/start", { mode: "demo" })).status, 400, "a second run cannot start while one is going");
  await waitUntilIdle();
  const s = (await json(await get(`/api/session/${started.body.id}`))).body;
  assert.equal(s.status, "done");
  assert.equal(s.runs.length, 18, "6 setups x 3 runs");
  assert.ok(s.runs.every((r) => r.status === "ok" && r.score.total === 10 && r.costUsd > 0));
  const sum = s.summary;
  assert.equal(sum.setups.length, 6);
  for (const row of sum.setups) {
    assert.equal(row.runsDone, 3);
    assert.ok(row.costPerRun.min <= row.costPerRun.median && row.costPerRun.median <= row.costPerRun.max);
    assert.ok(row.score.min <= row.score.median && row.score.median <= row.score.max);
    if (row.totalPassed > 0) assert.ok(Math.abs(row.costPerPassingItem - row.totalCost / row.totalPassed) < 1e-12);
  }
  // The independent math check: re-add from raw tokens, compare with the dashboard total.
  assert.ok(sum.check.ok, `off by ${sum.check.diffPct}%`);
  assert.equal(sum.check.runsCounted, 18);
  assert.ok(sum.check.diffPct < 0.0001);
  // Hand check of one run straight from its token counts and the saved price list.
  const run = s.runs[0];
  const p = s.prices.models[run.model];
  const byHand = (run.usage.input_tokens * p.input_per_mtok + run.usage.output_tokens * p.output_per_mtok) / 1e6;
  assert.ok(Math.abs(byHand - run.costUsd) < 1e-12);
});

test("turning the run matrix off runs only the first row; runs-per-setup is honoured", async () => {
  await post("/api/features", { runMatrix: false, runsPerSetup: 2 });
  const started = await json(await post("/api/run/start", { mode: "demo" }));
  await waitUntilIdle();
  const s = loadSession(started.body.id);
  assert.equal(s.setups.length, 1);
  assert.equal(s.runs.length, 2);
  await post("/api/features", { runMatrix: true, runsPerSetup: 3 });
});

test("turning auto-scoring off leaves runs unscored until a score is typed", async () => {
  await post("/api/features", { autoScoring: false, runsPerSetup: 1 });
  const started = await json(await post("/api/run/start", { mode: "demo" }));
  await waitUntilIdle();
  let s = (await json(await get(`/api/session/${started.body.id}`))).body;
  assert.ok(s.runs.every((r) => r.score === undefined));
  assert.equal(s.summary.setups[0].costPerPassingItem, null);
  s = (await json(await post("/api/score", { sessionId: s.id, runId: s.runs[0].id, score: 8 }))).body;
  assert.ok(Math.abs(s.summary.setups[0].costPerPassingItem - s.runs[0].costUsd / 8) < 1e-12);
  await post("/api/features", { autoScoring: true, runsPerSetup: 3 });
});

test("export works when on and is refused when off", async () => {
  const id = (await json(await get("/api/state"))).body.sessions.at(-1).id;
  assert.equal((await get(`/api/export/${id}.csv`)).status, 403, "export was switched off in the config file earlier");
  await post("/api/features", { export: true });
  const csv = await get(`/api/export/${id}.csv`);
  assert.equal(csv.status, 200);
  const lines = (await csv.text()).trim().split("\n");
  assert.equal(lines.length, 19, "header plus 18 runs");
  assert.match(lines[0], /cost_per_passing_item_usd/);
  assert.match(csv.headers.get("content-disposition"), /DEMO/);
  const j = await (await get(`/api/export/${id}.json`)).json();
  assert.equal(j.runs.length, 18);
  assert.ok(j.summary.check.ok);
  assert.doesNotMatch(JSON.stringify(j), /sk-ant-/);
});

test("the API key is saved locally and never sent back to the page", async () => {
  assert.equal((await post("/api/key", { key: "short" })).status, 400);
  const fake = "sk-ant-test-" + "x".repeat(40);
  const r = await json(await post("/api/key", { key: fake }));
  assert.deepEqual(r.body.key, { set: true, source: ".env.local file", hint: "…xxxx" });
  const state = await (await get("/api/state")).text();
  assert.ok(!state.includes(fake));
  await post("/api/key", { clear: true });
  assert.equal((await json(await get("/api/state"))).body.key.set, false);
});

test("the usage log records opens, runs and switch changes, locally", async () => {
  await post("/api/track", { event: "app_open" });
  await post("/api/track", { event: "click", target: "run-start", x: 0.2, y: 0.4 });
  const u = readUsage();
  assert.ok(u.counts.app_open >= 1);
  assert.ok(u.counts.run_started >= 3);
  assert.ok(u.counts.toggle_changed >= 4);
  assert.ok(u.recent.some((e) => e.event === "toggle_changed" && e.via === "config file" && e.feature === "export"));
  assert.ok(u.recent.some((e) => e.event === "toggle_changed" && e.via === "dashboard"));
  assert.equal(u.clicks["run-start"], 1);
  assert.ok(u.file.startsWith(tmp), "the log lives in the local data folder");
});

test("a pasted-by-hand run is scored and gets a plan percent per passing item", async () => {
  const { renderAnswer } = await import("../src/scorer.js");
  const { loadTask } = await import("../src/config.js");
  const r = await json(await post("/api/run/paste", { model: "claude-opus-5-5", effort: "medium",
    output: renderAnswer(loadTask().answerKey), meterBefore: "40", meterAfter: "42" }));
  const s = (await json(await get(`/api/session/${r.body.id}`))).body;
  assert.equal(s.runs[0].score.passed, 10);
  assert.ok(Math.abs(s.summary.setups[0].meter.pctPerPassingItem - 0.2) < 1e-12);
});

// ---- API mode against a stand-in for the Claude API ----
import { fakeClaudeApi } from "./helpers.js";

test("API mode: exact tokens, effort sent, and a model that rejects effort does not crash the run", async () => {
  const { renderAnswer } = await import("../src/scorer.js");
  const { loadTask, saveMatrix } = await import("../src/config.js");
  const fake = await fakeClaudeApi({ answer: renderAnswer(loadTask().answerKey) });
  saveMatrix([
    { model: "claude-opus-5-5", effort: "max", enabled: true },
    { model: "old-model", effort: "high", enabled: true },
    { model: "no-such-model", effort: "low", enabled: true },
  ]);
  const { done } = runner.startSession({ mode: "api", overrides: { apiKey: "test-key", baseURL: fake.url, features: { runsPerSetup: 1 } } });
  const s = await done;
  fake.srv.close();
  assert.equal(s.status, "done");
  const [opus, old, missing] = s.runs;

  assert.equal(opus.status, "ok");
  assert.equal(opus.effortApplied, true);
  assert.deepEqual(fake.seen.find((b) => b.model === "claude-opus-5-5").output_config, { effort: "max" });
  assert.equal(opus.usage.input_tokens, 2100);
  assert.equal(opus.usage.output_tokens, 1800);
  assert.equal(opus.usage.thinking_tokens, 900);
  assert.ok(Math.abs(opus.costUsd - (2100 * 4 + 1800 * 20) / 1e6) < 1e-12, "Opus 5.5 at $4 in, $20 out");
  assert.equal(opus.score.passed, 10);

  assert.equal(old.status, "ok", "the run still finished");
  assert.equal(old.effortApplied, false);
  assert.match(old.effortNote, /effort not supported/);
  assert.equal(fake.seen.filter((b) => b.model === "old-model").length, 2, "tried with effort, then without");
  assert.equal(old.priceMissing, true);

  assert.equal(missing.status, "error");
  assert.match(missing.error, /does not know that model/);

  const sum = summarizeSession(s);
  assert.ok(sum.setups[1].flags.includes("effort not supported"));
  assert.ok(sum.setups[2].flags.some((f) => /failed/.test(f)));
  assert.ok(sum.check.ok);
});

test("the Hard task switch changes the task, from the dashboard and from the config file", async () => {
  const { loadTask } = await import("../src/config.js");
  const { scoreOutput, renderAnswer } = await import("../src/scorer.js");
  await post("/api/features", { demoMode: true, runMatrix: false, runsPerSetup: 1, autoScoring: true });
  let st = (await json(await get("/api/state"))).body;
  assert.equal(st.task.id, "standard", "the standard task is the default");
  // On from the dashboard.
  await post("/api/features", { hardTask: true });
  assert.equal(JSON.parse(fs.readFileSync(featuresFile, "utf8")).hardTask, true);
  st = (await json(await get("/api/state"))).body;
  assert.equal(st.task.id, "hard");
  const prompt = (await json(await get("/api/task"))).body.prompt;
  assert.equal(prompt, loadTask("hard").prompt);
  assert.equal(prompt.split("\n").filter((l) => /^\d+,/.test(l)).length, 240);
  // A run made now is on the hard task, says so, and is graded with the hard key.
  const { body } = await json(await post("/api/run/start", { mode: "demo" }));
  await waitUntilIdle();
  const s = loadSession(body.id);
  assert.equal(s.task.id, "hard");
  assert.equal(s.task.hash, loadTask("hard").hash);
  const run = s.runs[0];
  assert.deepEqual(run.score.passed, scoreOutput(run.output, loadTask("hard").answerKey).passed);
  assert.equal((await json(await get("/api/state"))).body.sessions.find((x) => x.id === body.id).hard, true);
  // A pasted answer is graded with the hard key too.
  const p = await json(await post("/api/run/paste", { model: "m", effort: "low", output: renderAnswer(loadTask("hard").answerKey) }));
  assert.equal(loadSession(p.body.id).runs[0].score.passed, 10);
  // Off again by editing the file.
  editFile({ hardTask: false });
  assert.equal((await json(await get("/api/state"))).body.task.id, "standard");
});
