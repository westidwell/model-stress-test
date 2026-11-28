// Math check from the command line: npm run reconcile
// Re-adds every saved session's cost from raw token counts and compares it with
// the total the dashboard shows. Exits with an error if any is more than 1% off.
import { listSessions, loadSession } from "../src/store.js";
import { summarizeSession } from "../src/summary.js";

const sessions = listSessions();
if (sessions.length === 0) {
  console.log("No saved tests yet. Run one first.");
  process.exit(0);
}
let bad = 0;
for (const meta of sessions) {
  const s = loadSession(meta.id);
  const c = summarizeSession(s).check;
  const line = `${s.id}  ${s.mode.padEnd(5)}  runs counted ${String(c.runsCounted).padStart(3)}  dashboard $${c.dashboardTotal.toFixed(6)}  re-added $${c.recomputedTotal.toFixed(6)}  off by ${c.diffPct.toFixed(3)}%`;
  const extra = c.reportedTotal !== undefined ? `  Claude Code said $${c.reportedTotal.toFixed(6)} (${c.reportedDiffPct.toFixed(3)}% apart)` : "";
  const ok = c.ok && c.reportedOk !== false;
  console.log(`${ok ? "OK  " : "FAIL"}  ${line}${extra}`);
  if (!ok) bad += 1;
}
if (bad) {
  console.error(`\n${bad} session(s) are more than 1% off. Stop and fix before trusting results.`);
  process.exit(1);
}
console.log("\nAll sessions reconcile within 1%.");
