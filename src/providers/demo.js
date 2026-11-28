// Demo mode. Makes up answers and token counts so the dashboard can be tried
// without an API key and without spending anything. The numbers are invented.
// They say nothing about how the real models behave.
import { renderAnswer } from "../scorer.js";

const EFFORT_TOKENS = { low: 0.57, medium: 1, high: 1.9, xhigh: 3.4, max: 5.2 };
const EFFORT_CARE = { low: 0.7, medium: 1, high: 1.5, xhigh: 2.2, max: 3 };
const FAMILY = [
  { match: "haiku", out: 900, slip: 0.5 },
  { match: "sonnet", out: 1100, slip: 0.22 },
  { match: "opus", out: 1300, slip: 0.1 },
  { match: "fable", out: 1500, slip: 0.05 },
];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

export async function runDemo({ model, effort, prompt, answerKey, runIndex, seed, signal, delayMs = 500 }) {
  const fam = FAMILY.find((f) => model.includes(f.match)) || { out: 1000, slip: 0.3 };
  const rand = rng(hash(`${model}|${effort}|${runIndex}|${seed ?? Date.now()}`));
  const key = structuredClone(answerKey);
  // Each "slip" changes one number, the way a model might miscount a row.
  const slipChance = fam.slip / (EFFORT_CARE[effort] ?? 1);
  const targets = [...key.groups, ...key.by_fire_rating, ...key.by_hardware_set, key.grand_total];
  for (let i = 0; i < 3; i++) {
    if (rand() < slipChance) {
      const t = targets[Math.floor(rand() * targets.length)];
      const field = ["openings", "leaves", "hardware_cost_usd"][Math.floor(rand() * 3)];
      t[field] += field === "hardware_cost_usd" ? 15 * (1 + Math.floor(rand() * 4)) : 1;
    }
  }
  const output = renderAnswer(key);
  const answerTokens = Math.round(output.length / 3.3);
  const thinking = Math.round(fam.out * (EFFORT_TOKENS[effort] ?? 1) * (0.75 + rand() * 0.6));
  if (delayMs) await new Promise((r) => setTimeout(r, delayMs * (0.6 + rand())));
  if (signal?.aborted) return { status: "error", error: "Stopped." };
  return {
    status: "ok", output, stopReason: "end_turn", effortApplied: true, effortNote: null,
    usage: {
      input_tokens: Math.round(prompt.length / 3.3),
      output_tokens: answerTokens + thinking,
      cache_creation_input_tokens: 0, cache_creation_1h_input_tokens: 0, cache_read_input_tokens: 0,
      thinking_tokens: thinking,
    },
  };
}
