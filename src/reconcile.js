// The math check. It re-adds the cost of every run straight from the raw token
// counts and the price list saved with the session, without using the normal
// cost code, then compares that to the total the dashboard shows.
// More than 1% apart means something is wrong.

export function reconcile(session, dashboardTotal) {
  let recomputed = 0;
  let reported = 0;
  let reportedRuns = 0;
  let counted = 0;
  for (const run of session.runs) {
    const u = run.usage;
    const p = session.prices?.models?.[run.model];
    if (!u || !p) continue;
    const promptSize = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    const tier = p.long_prompt && promptSize > p.long_prompt.over_prompt_tokens ? p.long_prompt : p;
    const w1h = u.cache_creation_1h_input_tokens || 0;
    const w5m = Math.max(0, (u.cache_creation_input_tokens || 0) - w1h);
    let dollars = 0;
    dollars += ((u.input_tokens || 0) / 1e6) * tier.input_per_mtok;
    dollars += ((u.output_tokens || 0) / 1e6) * tier.output_per_mtok;
    dollars += (w5m / 1e6) * (tier.cache_write_5m_per_mtok ?? tier.input_per_mtok * 1.25);
    dollars += (w1h / 1e6) * (tier.cache_write_1h_per_mtok ?? tier.input_per_mtok * 2);
    dollars += ((u.cache_read_input_tokens || 0) / 1e6) * (tier.cache_read_per_mtok ?? tier.input_per_mtok * 0.1);
    recomputed += dollars;
    counted += 1;
    if (typeof run.reportedCostUsd === "number") { reported += run.reportedCostUsd; reportedRuns += 1; }
  }
  const diffPct = (a, b) => (a === 0 && b === 0 ? 0 : (Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b))) * 100);
  const d1 = diffPct(recomputed, dashboardTotal);
  const out = {
    runsCounted: counted,
    recomputedTotal: recomputed,
    dashboardTotal,
    diffPct: d1,
    ok: d1 <= 1,
  };
  if (reportedRuns > 0 && reportedRuns === counted) {
    // Meter mode: Claude Code also reports its own dollar figure. Compare that too.
    out.reportedTotal = reported;
    out.reportedDiffPct = diffPct(recomputed, reported);
    out.reportedOk = out.reportedDiffPct <= 1;
  }
  return out;
}
