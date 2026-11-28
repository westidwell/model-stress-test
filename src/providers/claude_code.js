// Meter mode. Runs the task through Claude Code on this computer, so it counts
// against the Claude plan instead of an API key. Claude Code reports the token
// counts for the run and how full the plan usage meter is, and this file reads both.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../config.js";

const BIN = process.env.MST_CLAUDE_BIN || "claude";
const SYSTEM_PROMPT = "You are being tested on one task. Do exactly what the user asks and write only the answer.";

function start(args, cwd) {
  const opts = { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true };
  if (process.platform === "win32") {
    // On Windows the command may be a .cmd file, which has to go through the shell.
    const quote = (a) => (a === "" ? '""' : /[\s"&|<>^%]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
    return spawn([BIN, ...args].map(quote).join(" "), { ...opts, shell: true });
  }
  return spawn(BIN, args, opts);
}

function workDir() {
  // An empty folder, so Claude Code does not pick up any project instructions.
  const dir = path.join(DATA_DIR, "meter_workdir");
  fs.mkdirSync(dir, { recursive: true });
  const sys = path.join(dir, "system_prompt.txt");
  fs.writeFileSync(sys, SYSTEM_PROMPT + "\n");
  return { dir, sys };
}

export function detectClaudeCode() {
  return new Promise((resolve) => {
    let out = "";
    let child;
    try { child = start(["--version"], process.cwd()); } catch { return resolve({ found: false }); }
    const timer = setTimeout(() => { child.kill(); resolve({ found: false }); }, 15000);
    child.stdout.on("data", (d) => { out += d; });
    child.on("error", () => { clearTimeout(timer); resolve({ found: false }); });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code === 0 && out.trim() ? { found: true, version: out.trim().split("\n")[0] } : { found: false });
    });
    child.stdin.end();
  });
}

// Turns Claude Code's rate-limit report into plain percents.
export function readMeter(info) {
  if (!info) return null;
  const windows = {};
  for (const [name, w] of Object.entries(info.unifiedWindows || {})) {
    if (typeof w?.utilization === "number") windows[name] = Math.round(w.utilization * 10000) / 100;
  }
  if (typeof info.utilization === "number" && info.rateLimitType && !(info.rateLimitType in windows)) {
    windows[info.rateLimitType] = Math.round(info.utilization * 10000) / 100;
  }
  if (Object.keys(windows).length === 0) return null;
  // The 5-hour window moves fastest, so it gives the finest reading when present.
  const window = "five_hour" in windows ? "five_hour" : info.rateLimitType in windows ? info.rateLimitType : Object.keys(windows)[0];
  return {
    window, pct: windows[window], windows,
    status: info.status ?? null,
    usingOverage: Boolean(info.isUsingOverage),
    resetsAt: info.resetsAt ? new Date(info.resetsAt * 1000).toISOString() : null,
    readAt: new Date().toISOString(),
  };
}

function runOnce({ model, effort, prompt, signal }) {
  return new Promise((resolve) => {
    const { dir, sys } = workDir();
    const args = ["-p", "--model", model];
    if (effort) args.push("--effort", effort);
    args.push("--tools", "", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands",
      "--safe-mode", "--system-prompt-file", sys, "--output-format", "stream-json", "--verbose");
    let child;
    try { child = start(args, dir); } catch (e) { return resolve({ spawnError: String(e.message || e) }); }
    let buf = "";
    let stderr = "";
    const got = { result: null, rate: null, init: null };
    const onLine = (line) => {
      if (!line.trim()) return;
      let d;
      try { d = JSON.parse(line); } catch { return; }
      if (d.type === "rate_limit_event") got.rate = d.rate_limit_info;
      else if (d.type === "system" && d.subtype === "init") got.init = d;
      else if (d.type === "result") got.result = d;
    };
    child.stdout.on("data", (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
    });
    child.stderr.on("data", (d) => { stderr += d; });
    const abort = () => child.kill();
    signal?.addEventListener("abort", abort, { once: true });
    child.on("error", (e) => resolve({ spawnError: String(e.message || e) }));
    child.on("close", (code) => {
      signal?.removeEventListener("abort", abort);
      onLine(buf);
      resolve({ code, stderr: stderr.slice(-600), ...got });
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

function shape(raw, effortApplied) {
  const r = raw.result;
  const u = r.usage || {};
  let status = "ok";
  if (r.is_error) status = "error";
  else if (r.stop_reason === "refusal") status = "refused";
  else if (r.stop_reason === "max_tokens") status = "truncated";
  return {
    status,
    error: r.is_error ? String(r.result || r.subtype || "Claude Code reported an error") : undefined,
    output: typeof r.result === "string" ? r.result : "",
    stopReason: r.stop_reason,
    effortApplied,
    effortNote: effortApplied ? null : "effort not supported: ran at the model's default",
    reportedCostUsd: typeof r.total_cost_usd === "number" ? r.total_cost_usd : null,
    usesPlan: raw.init ? raw.init.apiKeySource === "none" : null,
    meterAfter: readMeter(raw.rate),
    usage: {
      input_tokens: u.input_tokens || 0,
      output_tokens: u.output_tokens || 0,
      cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
      cache_creation_1h_input_tokens: u.cache_creation?.ephemeral_1h_input_tokens || 0,
      cache_read_input_tokens: u.cache_read_input_tokens || 0,
      thinking_tokens: u.output_tokens_details?.thinking_tokens ?? null,
    },
  };
}

export async function runClaudeCode({ model, effort, prompt, signal }) {
  let raw = await runOnce({ model, effort, prompt, signal });
  if (raw.spawnError) return { status: "error", error: `Could not start Claude Code: ${raw.spawnError}` };
  if (signal?.aborted) return { status: "error", error: "Stopped." };
  if (raw.result && !raw.result.is_error) return shape(raw, true);
  // It failed. Same rule as API mode: try once without the effort setting.
  if (effort) {
    const retry = await runOnce({ model, effort: null, prompt, signal });
    if (retry.result && !retry.result.is_error) return shape(retry, false);
    raw = retry.result ? retry : raw;
  }
  if (raw.result) return shape(raw, true);
  return { status: "error", error: `Claude Code stopped without an answer (exit ${raw.code}). ${raw.stderr || ""}`.trim() };
}

// A tiny, nearly free request whose only job is to read the plan meter.
export async function pingMeter({ signal } = {}) {
  const raw = await runOnce({ model: "claude-haiku-5-5", effort: "low", prompt: "Reply with the single word: ok", signal });
  if (raw.spawnError || !raw.result) return { meter: null, usesPlan: null, error: raw.spawnError || raw.stderr || "no answer" };
  return { meter: readMeter(raw.rate), usesPlan: raw.init ? raw.init.apiKeySource === "none" : null };
}
