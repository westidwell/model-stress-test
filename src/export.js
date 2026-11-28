// Builds the CSV and JSON downloads. The API key is never part of a session,
// so it cannot end up in an export.
import { CHECKLIST } from "./scorer.js";
import { passesOf } from "./summary.js";

const cell = (v) => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(session) {
  const head = [
    "session_id", "mode", "session_started", "task", "setup", "model", "effort", "run", "status", "effort_applied",
    "score_passed", "score_total", "prompt_tokens", "output_tokens", "thinking_tokens", "cache_write_tokens",
    "cache_read_tokens", "cost_usd", "cost_per_passing_item_usd", "claude_code_reported_cost_usd",
    "meter_window", "meter_before_pct", "meter_after_pct", "meter_delta_pct", "duration_seconds",
    "price_input_per_mtok", "price_output_per_mtok", "price_pulled_on", "note",
    ...CHECKLIST.map((c) => `check_${c.id}`),
  ];
  const lines = [head.join(",")];
  for (const r of session.runs) {
    const u = r.usage || {};
    const p = session.prices?.models?.[r.model] || {};
    const passed = passesOf(r);
    const checks = CHECKLIST.map((c) => {
      const item = r.score?.items.find((i) => i.id === c.id);
      return item ? (item.pass ? "pass" : "fail") : "";
    });
    lines.push([
      session.id, session.mode, session.startedAt, session.task?.name, r.setupId, r.model, r.effort, r.runIndex, r.status,
      r.effortApplied === false ? "no (ran at default)" : r.effortApplied === true ? "yes" : "",
      passed, passed === null ? "" : 10,
      r.usage ? (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) : "",
      u.output_tokens, u.thinking_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens,
      typeof r.costUsd === "number" ? r.costUsd.toFixed(6) : "",
      typeof r.costUsd === "number" && passed > 0 ? (r.costUsd / passed).toFixed(6) : "",
      typeof r.reportedCostUsd === "number" ? r.reportedCostUsd.toFixed(6) : "",
      r.meter?.window, r.meter?.beforePct, r.meter?.afterPct, r.meter?.deltaPct,
      typeof r.durationMs === "number" ? (r.durationMs / 1000).toFixed(1) : "",
      p.input_per_mtok, p.output_per_mtok, p.pulled_on,
      r.error || r.effortNote || "",
      ...checks,
    ].map(cell).join(","));
  }
  return lines.join("\n") + "\n";
}

export function toJson(sessionWithSummary) {
  return JSON.stringify({ exported_at: new Date().toISOString(), tool: "model-stress-test", ...sessionWithSummary }, null, 2);
}
