// Rolls the raw runs of one session up into the numbers the dashboard shows.
import { summarize } from "./stats.js";
import { reconcile } from "./reconcile.js";

// The score that counts for a run: the auto score, or the one typed by hand.
export function passesOf(run) {
  if (run.score && typeof run.score.passed === "number") return run.score.passed;
  if (typeof run.manualScore === "number") return run.manualScore;
  return null;
}

const finished = (r) => r.status !== "queued" && r.status !== "running";

export function summarizeSession(session) {
  const setups = session.setups.map((setup) => {
    const runs = session.runs.filter((r) => r.setupId === setup.id && finished(r));
    const costs = runs.map((r) => r.costUsd).filter((c) => typeof c === "number");
    const totalCost = costs.reduce((a, b) => a + b, 0);
    const passes = runs.map(passesOf);
    const scored = passes.filter((p) => p !== null);
    const totalPassed = scored.reduce((a, b) => a + b, 0);
    const perRunCostPerPass = runs
      .map((r) => (typeof r.costUsd === "number" && passesOf(r) > 0 ? r.costUsd / passesOf(r) : null));
    const deltas = runs.map((r) => r.meter?.deltaPct).filter((d) => typeof d === "number");
    const pctUsed = deltas.length ? deltas.reduce((a, b) => a + b, 0) : null;
    const flags = [];
    if (runs.some((r) => r.effortApplied === false)) flags.push("effort not supported");
    const errors = runs.filter((r) => r.status === "error").length;
    if (errors) flags.push(`${errors} run${errors > 1 ? "s" : ""} failed`);
    if (runs.some((r) => r.status === "refused")) flags.push("model declined");
    if (runs.some((r) => r.status === "truncated")) flags.push("answer cut off");
    if (runs.some((r) => r.priceMissing)) flags.push("no price in config");
    return {
      setupId: setup.id, model: setup.model, effort: setup.effort,
      runsPlanned: session.runs.filter((r) => r.setupId === setup.id).length,
      runsDone: runs.length,
      flags,
      score: summarize(scored), scoreTotal: 10, totalPassed,
      costPerRun: summarize(costs), totalCost: costs.length ? totalCost : null,
      costPerPassingItem: costs.length && totalPassed > 0 ? totalCost / totalPassed : null,
      costPerPassingItemRange: summarize(perRunCostPerPass),
      inputTokens: summarize(runs.map((r) => r.usage ? (r.usage.input_tokens || 0) + (r.usage.cache_creation_input_tokens || 0) + (r.usage.cache_read_input_tokens || 0) : null)),
      outputTokens: summarize(runs.map((r) => r.usage?.output_tokens ?? null)),
      thinkingTokens: summarize(runs.map((r) => r.usage?.thinking_tokens ?? null)),
      durationMs: summarize(runs.map((r) => r.durationMs ?? null)),
      meter: {
        window: runs.find((r) => r.meter?.window)?.meter.window ?? null,
        pctUsed,
        pctPerRun: summarize(deltas),
        pctPerPassingItem: pctUsed !== null && pctUsed > 0 && totalPassed > 0 ? pctUsed / totalPassed : null,
        estPctUsed: null, estPctPerPassingItem: null,
      },
    };
  });

  // Meter calibration. The plan meter moves in whole percents, so one small run
  // often shows 0. If the meter moved at all during the session, spread that
  // movement across setups by their dollar-equivalent cost. Marked "estimated".
  const totalCost = setups.reduce((a, s) => a + (s.totalCost || 0), 0);
  const totalPassed = setups.reduce((a, s) => a + s.totalPassed, 0);
  const sessionPct = setups.reduce((a, s) => a + (s.meter.pctUsed || 0), 0);
  const hasMeter = setups.some((s) => s.meter.pctUsed !== null);
  if (hasMeter && sessionPct > 0 && totalCost > 0) {
    for (const s of setups) {
      if (s.totalCost === null) continue;
      s.meter.estPctUsed = (s.totalCost / totalCost) * sessionPct;
      s.meter.estPctPerPassingItem = s.totalPassed > 0 ? s.meter.estPctUsed / s.totalPassed : null;
    }
  }

  return {
    setups,
    totals: { totalCost, totalPassed, runsDone: setups.reduce((a, s) => a + s.runsDone, 0),
      meterPctUsed: hasMeter ? sessionPct : null },
    check: reconcile(session, totalCost),
  };
}
