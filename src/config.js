// Reads and writes the files in config/, the saved API key, and the task files.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(here, "..");
export const CONFIG_DIR = process.env.MST_CONFIG_DIR || path.join(ROOT, "config");
export const DATA_DIR = process.env.MST_DATA_DIR || path.join(ROOT, "data");
export const FIXTURE_DIR = path.join(ROOT, "tests", "fixtures");
export const ENV_FILE = process.env.MST_ENV_FILE || path.join(ROOT, ".env.local");

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

// The two model makers this tool can call. Each names its "how hard to think"
// setting differently, so each has its own list of levels and its own key.
export const PROVIDERS = {
  anthropic: { label: "Claude", efforts: EFFORTS, keyVar: "ANTHROPIC_API_KEY", envVars: ["ANTHROPIC_API_KEY"] },
  google: { label: "Gemini", efforts: ["minimal", "low", "medium", "high"], keyVar: "GEMINI_API_KEY", envVars: ["GEMINI_API_KEY", "GOOGLE_API_KEY"] },
};
export const ALL_EFFORTS = [...new Set(Object.values(PROVIDERS).flatMap((p) => p.efforts))];
// A model name that starts with "gemini" goes to Google. Everything else goes to Claude.
export const providerOf = (model) => (/^(models\/)?gemini/i.test(String(model || "").trim()) ? "google" : "anthropic");
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;

// The switches. `locked` ones show in the dashboard but cannot be turned off.
export const FEATURE_LIST = [
  { key: "runMatrix", label: "Run matrix", help: "Test several model and effort setups in one go. Off: only the first row runs." },
  { key: "apiMode", label: "API mode", help: "Pay-per-token runs with exact token counts from the API." },
  { key: "meterMode", label: "Meter mode", help: "Runs on your Claude plan and reads the plan usage meter." },
  { key: "gemini", label: "Gemini models", help: "Lets Gemini rows run in API mode with a Google key. Off: Gemini rows are skipped." },
  { key: "hardTask", label: "Hard task", help: "Use the 240-opening schedule instead of the 40-opening one. Turn it on when every setup scores perfect on the standard task. Results from the two tasks cannot be compared." },
  { key: "autoScoring", label: "Auto-scoring", help: "Grade each answer against the answer key. Off: type the score yourself." },
  { key: "costChart", label: "Cost-per-passing-item chart", help: "Show the bar chart." },
  { key: "export", label: "CSV and JSON export", help: "Show the download buttons." },
  { key: "importResults", label: "Import results", help: "Show the Import button, for results from a test run somewhere else with the handoff package." },
  { key: "demoMode", label: "Demo mode", help: "Adds a practice mode with made-up numbers. Costs nothing. Never mix with real results." },
  { key: "usageTracking", label: "Usage tracking (local only)", help: "Logs opens, runs and switch changes to a file on this computer. Nothing is sent anywhere.", locked: true },
];

const DEFAULT_FEATURES = {
  runMatrix: true, runsPerSetup: 3, apiMode: true, meterMode: true, gemini: true, hardTask: false, autoScoring: true,
  costChart: true, export: true, importResults: true, demoMode: false, meterGuardPct: 95, usageTracking: true,
  pro: { enabled: false, features: {} },
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n");
}

export function normalizeFeatures(raw) {
  const f = { ...DEFAULT_FEATURES, ...(raw || {}) };
  for (const { key } of FEATURE_LIST) f[key] = Boolean(f[key]);
  f.usageTracking = true; // always on, by design
  const n = Math.round(Number(f.runsPerSetup));
  f.runsPerSetup = Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : 3;
  const g = Number(f.meterGuardPct);
  f.meterGuardPct = Number.isFinite(g) ? Math.min(100, Math.max(0, g)) : 95;
  // Pro is a placeholder. It stays off no matter what the file says.
  f.pro = { ...(raw?.pro || {}), enabled: false, features: raw?.pro?.features || {} };
  return f;
}

const featuresFile = () => path.join(CONFIG_DIR, "features.json");
const matrixFile = () => path.join(CONFIG_DIR, "matrix.json");

export function loadFeatures() { return normalizeFeatures(readJson(featuresFile(), {})); }

export function saveFeatures(patch) {
  const raw = readJson(featuresFile(), {});
  const allowed = [...FEATURE_LIST.filter((f) => !f.locked).map((f) => f.key), "runsPerSetup", "meterGuardPct"];
  for (const k of allowed) if (k in patch) raw[k] = patch[k];
  const next = normalizeFeatures(raw);
  writeJson(featuresFile(), { ...raw, ...next });
  return next;
}

export function normalizeMatrix(raw) {
  const rows = Array.isArray(raw?.rows) ? raw.rows : [];
  return rows
    .filter((r) => r && typeof r.model === "string" && r.model.trim())
    .map((r) => {
      const model = r.model.trim().slice(0, 100);
      // Each maker has its own levels. A level the maker does not have falls back to medium.
      return { model, effort: PROVIDERS[providerOf(model)].efforts.includes(r.effort) ? r.effort : "medium", enabled: r.enabled !== false };
    })
    .slice(0, 24);
}
export function loadMatrix() { return normalizeMatrix(readJson(matrixFile(), { rows: [] })); }
export function saveMatrix(rows) {
  const raw = readJson(matrixFile(), {});
  const next = normalizeMatrix({ rows });
  writeJson(matrixFile(), { ...raw, rows: next });
  return next;
}

export function loadPrices() { return readJson(path.join(CONFIG_DIR, "prices.json"), { models: {} }); }

// ---- API keys: environment variable first, then the local .env.local file ----
// The file holds one line per maker, for example ANTHROPIC_API_KEY=... and GEMINI_API_KEY=...
function readEnvFile() {
  const out = {};
  let text = "";
  try { text = fs.readFileSync(ENV_FILE, "utf8"); } catch { return out; }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
function writeEnvFile(vars) {
  const lines = Object.entries(vars).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`);
  if (!lines.length) { try { fs.unlinkSync(ENV_FILE); } catch { /* nothing to remove */ } return; }
  fs.writeFileSync(ENV_FILE, lines.join("\n") + "\n", { mode: 0o600 });
}
export function getApiKey(provider = "anthropic") {
  const p = PROVIDERS[provider];
  for (const name of p.envVars) if (process.env[name]) return { key: process.env[name], source: "environment variable" };
  const k = readEnvFile()[p.keyVar];
  return k ? { key: k, source: ".env.local file" } : { key: "", source: null };
}
export function keyStatus(provider = "anthropic") {
  const { key, source } = getApiKey(provider);
  return { set: Boolean(key), source, hint: key ? `…${key.slice(-4)}` : null };
}
export function saveApiKey(key, provider = "anthropic") {
  const p = PROVIDERS[provider];
  if (!p) throw new Error("Unknown key type.");
  const k = String(key || "").trim();
  if (!/^[\w-]{20,300}$/.test(k)) throw new Error("That does not look like an API key. It should be one long string with no spaces.");
  writeEnvFile({ ...readEnvFile(), [p.keyVar]: k });
}
export function clearApiKey(provider = "anthropic") {
  const p = PROVIDERS[provider];
  if (!p) return;
  const vars = readEnvFile();
  delete vars[p.keyVar];
  writeEnvFile(vars);
}

// ---- The task: prompt text with the CSV dropped in, plus the answer key ----
// The two sizes of the test. Same question and same ten checks; the hard one
// has six times the rows and about twice the groups.
export const TASKS = {
  standard: { id: "standard", dir: "", name: "Synthetic door schedule (40 openings)" },
  hard: { id: "hard", dir: "hard", name: "Synthetic door schedule, hard (240 openings)" },
};

// which: "standard" or "hard". Left out, the Hard task switch decides.
export function loadTask(which) {
  const t = TASKS[which] || (loadFeatures().hardTask ? TASKS.hard : TASKS.standard);
  const dir = path.join(FIXTURE_DIR, t.dir);
  const csv = fs.readFileSync(path.join(dir, "door_schedule.csv"), "utf8").trim();
  const template = fs.readFileSync(path.join(FIXTURE_DIR, "task_prompt.md"), "utf8");
  const prompt = template.replace("{{CSV}}", csv);
  const answerKey = JSON.parse(fs.readFileSync(path.join(dir, "answer_key.json"), "utf8"));
  const hash = crypto.createHash("sha256").update(prompt).digest("hex").slice(0, 12);
  return { id: t.id, name: t.name, prompt, answerKey, hash };
}

// Finds the task a results file was made with, by its fingerprint.
export function taskByHash(hash) {
  for (const id of Object.keys(TASKS)) { const t = loadTask(id); if (t.hash === hash) return t; }
  return null;
}
