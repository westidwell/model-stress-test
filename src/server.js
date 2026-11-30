// The local web server. It only listens on this computer (127.0.0.1) and serves
// the dashboard plus a small set of actions the dashboard buttons call.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  ROOT, DATA_DIR, EFFORTS, ALL_EFFORTS, PROVIDERS, providerOf, FEATURE_LIST, VERSION, loadFeatures, saveFeatures, loadMatrix, saveMatrix,
  loadPrices, keyStatus, saveApiKey, clearApiKey, loadTask,
} from "./config.js";
import { importSession } from "./import.js";
import { CHECKLIST } from "./scorer.js";
import { listSessions, loadSession, saveSession } from "./store.js";
import { summarizeSession } from "./summary.js";
import { logEvent, readUsage } from "./usage_log.js";
import { toCsv, toJson } from "./export.js";
import {
  startSession, cancelSession, isRunning, activeSession, pendingMeterPrompt, answerMeterPrompt, recordManualRun,
} from "./runner.js";
import { detectClaudeCode } from "./providers/claude_code.js";

const WEB_DIR = path.join(ROOT, "web");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };

// ---- Notice when someone edits config/features.json by hand, and log it ----
const snapshotFile = () => path.join(DATA_DIR, "features_snapshot.json");
let lastFeatures = null;
function logFeatureDiff(prev, next, via) {
  for (const k of Object.keys(next)) {
    if (k === "pro" || k.startsWith("_")) continue;
    if (prev && prev[k] !== next[k]) logEvent("toggle_changed", { feature: k, from: prev[k], to: next[k], via });
  }
}
function syncFeatures(via = "config file") {
  const now = loadFeatures();
  const remember = () => {
    lastFeatures = now;
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(snapshotFile(), JSON.stringify(now)); } catch { /* not fatal */ }
  };
  if (lastFeatures === null) {
    // First look since the server started: compare with what was saved last time,
    // so edits made to the file while the tool was closed still get logged.
    try { lastFeatures = JSON.parse(fs.readFileSync(snapshotFile(), "utf8")); } catch { remember(); }
  }
  if (JSON.stringify(now) !== JSON.stringify(lastFeatures)) {
    logFeatureDiff(lastFeatures, now, via);
    remember();
  }
  return now;
}

let claudeCode = { found: false, checking: true };
const refreshClaudeCode = () => detectClaudeCode().then((r) => { claudeCode = r; });

function publicPrices() {
  const p = loadPrices();
  return { source: p.source, models: p.models || {} };
}

function sessionView(session) {
  return { ...session, summary: summarizeSession(session) };
}

function state() {
  const features = syncFeatures();
  const act = activeSession();
  return {
    version: VERSION,
    features, featureList: FEATURE_LIST, efforts: EFFORTS, checklist: CHECKLIST,
    matrix: loadMatrix().map((r) => ({ ...r, provider: providerOf(r.model) })), prices: publicPrices(),
    // Key status only: whether a key is saved and its last four characters. Never the key.
    key: keyStatus("anthropic"), keys: Object.fromEntries(Object.keys(PROVIDERS).map((p) => [p, keyStatus(p)])),
    providers: Object.fromEntries(Object.entries(PROVIDERS).map(([id, p]) => [id, { label: p.label, efforts: p.efforts }])),
    claudeCode,
    running: isRunning(),
    activeId: act?.id ?? null,
    meterPrompt: pendingMeterPrompt(),
    sessions: listSessions(),
    task: (({ id, name }) => ({ id, name }))(loadTask()),
  };
}

function send(res, status, body, headers = {}) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 2_000_000) { reject(new Error("Too much data.")); req.destroy(); } else chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { reject(new Error("Could not read that request.")); }
    });
    req.on("error", reject);
  });
}

async function handleApi(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  if (route === "GET /api/state") return send(res, 200, state());
  if (route === "GET /api/usage") return send(res, 200, readUsage());
  if (route === "GET /api/task") return send(res, 200, { prompt: loadTask().prompt });

  const sessionMatch = url.pathname.match(/^\/api\/session\/([\w-]+)$/);
  if (req.method === "GET" && sessionMatch) {
    const live = activeSession();
    const s = live && live.id === sessionMatch[1] ? live : loadSession(sessionMatch[1]);
    return s ? send(res, 200, sessionView(s)) : send(res, 404, { error: "No such session." });
  }

  const exportMatch = url.pathname.match(/^\/api\/export\/([\w-]+)\.(csv|json)$/);
  if (req.method === "GET" && exportMatch) {
    if (!loadFeatures().export) return send(res, 403, { error: "Export is switched off." });
    const s = loadSession(exportMatch[1]);
    if (!s) return send(res, 404, { error: "No such session." });
    logEvent("export", { session: s.id, format: exportMatch[2] });
    const name = `model-stress-test_${s.mode === "demo" ? "DEMO_" : ""}${s.id}.${exportMatch[2]}`;
    const body = exportMatch[2] === "csv" ? toCsv(s) : toJson(sessionView(s));
    return send(res, 200, body, {
      "content-type": exportMatch[2] === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
    });
  }

  if (req.method !== "POST") return send(res, 404, { error: "Not found." });
  // Buttons in the dashboard send this header. A random web page cannot, which
  // stops other sites from poking at this local server.
  if (req.headers["x-mst"] !== "1") return send(res, 403, { error: "Blocked." });
  const body = await readBody(req);

  switch (url.pathname) {
    case "/api/features": {
      const next = saveFeatures(body || {});
      syncFeatures("dashboard");
      return send(res, 200, { features: next });
    }
    case "/api/matrix": {
      const rows = saveMatrix(body.rows);
      logEvent("matrix_changed", { rows: rows.length });
      return send(res, 200, { matrix: rows });
    }
    case "/api/key": {
      const provider = body.provider === "google" ? "google" : "anthropic";
      if (body.clear) { clearApiKey(provider); logEvent("key_cleared", { provider }); } else { saveApiKey(body.key, provider); logEvent("key_saved", { provider }); }
      return send(res, 200, { key: keyStatus(provider) });
    }
    case "/api/run/start": {
      const { session } = startSession({ mode: body.mode, meterSource: body.meterSource === "manual" ? "manual" : "auto" });
      return send(res, 200, { id: session.id });
    }
    case "/api/run/cancel":
      return send(res, 200, { cancelled: cancelSession() });
    case "/api/run/meter-input":
      return send(res, 200, { accepted: answerMeterPrompt(body.value ?? null) });
    case "/api/run/paste": {
      if (!loadFeatures().meterMode) throw new Error("Meter mode is switched off.");
      if (!body.model || !ALL_EFFORTS.includes(body.effort)) throw new Error("Pick a model and an effort level.");
      if (!String(body.output || "").trim()) throw new Error("Paste the model's answer first.");
      const s = recordManualRun(body);
      return send(res, 200, { id: s.id });
    }
    case "/api/score": {
      const s = loadSession(body.sessionId);
      const run = s?.runs.find((r) => r.id === body.runId);
      if (!run) return send(res, 404, { error: "No such run." });
      const n = Number(body.score);
      run.manualScore = body.score === null || body.score === "" || !Number.isFinite(n) ? undefined : Math.min(10, Math.max(0, Math.round(n)));
      saveSession(s);
      return send(res, 200, sessionView(s));
    }
    case "/api/track": {
      const event = body.event === "app_open" ? "app_open" : "click";
      logEvent(event, event === "click" ? { target: String(body.target || "").slice(0, 60), x: body.x, y: body.y } : {});
      return send(res, 200, { ok: true });
    }
    case "/api/import": {
      if (!loadFeatures().importResults) return send(res, 403, { error: "Import is switched off." });
      const s = importSession(body);
      return send(res, 200, { id: s.id });
    }
    case "/api/claude-code/recheck":
      await refreshClaudeCode();
      return send(res, 200, { claudeCode });
    default:
      return send(res, 404, { error: "Not found." });
  }
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      // Only answer requests addressed to this computer.
      const host = String(req.headers.host || "").replace(/:\d+$/, "");
      if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) return send(res, 403, { error: "Blocked." });
      const url = new URL(req.url, "http://localhost");
      if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
      const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const file = path.join(WEB_DIR, path.normalize(rel));
      if (!file.startsWith(WEB_DIR + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, { error: "Not found." });
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      res.end(fs.readFileSync(file));
    } catch (e) {
      send(res, 400, { error: String(e?.message || e) });
    }
  });
}

function openBrowser(url) {
  if (process.env.MST_NO_OPEN) return;
  try {
    const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
    spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch { /* the address is printed below either way */ }
}

export function listen(port = Number(process.env.PORT) || 4173, tries = 10) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", (e) => {
      if (e.code === "EADDRINUSE" && tries > 1) resolve(listen(port + 1, tries - 1));
      else reject(e);
    });
    server.listen(port, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { port } = await listen();
  const url = `http://localhost:${port}`;
  logEvent("server_start", { version: VERSION });
  syncFeatures();
  refreshClaudeCode();
  console.log(`\n  Model Stress Test is running.\n  Open this in your browser:  ${url}\n\n  Leave this window open while you use it. Close it to stop.\n`);
  openBrowser(url);
} else {
  claudeCode = { found: false };
}
