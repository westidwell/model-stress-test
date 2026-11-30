// Builds the synthetic test data: invented door openings and the answer key.
// Two sizes come out of the same recipe:
//   standard  40 openings, 4 fire ratings, 6 hardware sets  (tests/fixtures/)
//   hard     240 openings, 5 fire ratings, 12 hardware sets (tests/fixtures/hard/)
// Everything here is made up by a seeded random-number generator, so the same
// files come out every time. No real project or company data is involved.
//
// Run: npm run fixtures
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureDir = path.join(here, "..", "tests", "fixtures");

// Small seeded generator (mulberry32) so the fixture is reproducible.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ROOMS = [
  "Lobby", "Reception", "Office", "Conference", "Break Room", "Storage", "Corridor",
  "Exam Room", "Lab", "Mechanical", "Electrical", "Janitor", "Stair", "Restroom",
  "Records", "Server Room", "Waiting", "Workroom", "Supply", "Vestibule",
];
const WIDTHS_SINGLE = [36, 36, 36, 42];
const WIDTHS_PAIR = [60, 72, 72];
const setNumber = (s) => Number(String(s).replace(/\D/g, ""));

// The standard task. Do not change these numbers: results already recorded
// were made on this exact file, and a changed file cannot be compared to them.
const STANDARD = {
  outDir: fixtureDir,
  seed: 20261127,
  // How many openings get each rating (adds to 40).
  ratingCounts: { "NR": 16, "20 MIN": 11, "45 MIN": 8, "90 MIN": 5 },
  // Which hardware sets make sense for each fire rating (invented rules).
  setsByRating: {
    "NR": ["HW-1", "HW-2", "HW-3"],
    "20 MIN": ["HW-2", "HW-3", "HW-4"],
    "45 MIN": ["HW-4", "HW-5"],
    "90 MIN": ["HW-5", "HW-6"],
  },
  baseCost: { "HW-1": 285, "HW-2": 410, "HW-3": 565, "HW-4": 740, "HW-5": 980, "HW-6": 1325 },
  adjSteps: 9, adjStep: 15, // price adjustment: 0..120 in $15 steps
};

// The hard task. Same question, six times the rows, and more groups that
// overlap, so there is far more to keep track of and add up without slipping.
const HARD = {
  outDir: path.join(fixtureDir, "hard"),
  seed: 20261130,
  // Adds to 240.
  ratingCounts: { "NR": 88, "20 MIN": 62, "45 MIN": 44, "60 MIN": 26, "90 MIN": 20 },
  setsByRating: {
    "NR": ["HW-1", "HW-2", "HW-3", "HW-4", "HW-5", "HW-6"],
    "20 MIN": ["HW-3", "HW-4", "HW-5", "HW-6", "HW-7"],
    "45 MIN": ["HW-6", "HW-7", "HW-8", "HW-9"],
    "60 MIN": ["HW-8", "HW-9", "HW-10"],
    "90 MIN": ["HW-10", "HW-11", "HW-12"],
  },
  baseCost: {
    "HW-1": 285, "HW-2": 410, "HW-3": 565, "HW-4": 740, "HW-5": 980, "HW-6": 1325,
    "HW-7": 1490, "HW-8": 1715, "HW-9": 1960, "HW-10": 2235, "HW-11": 2580, "HW-12": 2945,
  },
  adjSteps: 25, adjStep: 5, // price adjustment: 0..120 in $5 steps
};

function build(cfg) {
  const rand = rng(cfg.seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  const ratings = [];
  for (const [rating, n] of Object.entries(cfg.ratingCounts)) for (let i = 0; i < n; i++) ratings.push(rating);
  // Shuffle so ratings are not listed in neat blocks (a model has to actually group them).
  for (let i = ratings.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [ratings[i], ratings[j]] = [ratings[j], ratings[i]];
  }

  const rows = ratings.map((fire_rating, i) => {
    const hardware_set = pick(cfg.setsByRating[fire_rating]);
    const leaves = rand() < 0.25 ? 2 : 1;
    const width_in = leaves === 2 ? pick(WIDTHS_PAIR) : pick(WIDTHS_SINGLE);
    const height_in = rand() < 0.2 ? 96 : 84;
    const steel = fire_rating === "90 MIN" || rand() < 0.35;
    // Cost: base price for the set, more for a pair, plus a small invented adjustment.
    const adj = Math.floor(rand() * cfg.adjSteps) * cfg.adjStep;
    const hardware_cost_usd = Math.round(cfg.baseCost[hardware_set] * (leaves === 2 ? 1.7 : 1)) + adj;
    return {
      opening: String(101 + i),
      room: `${pick(ROOMS)} ${1 + Math.floor(rand() * 9)}`,
      width_in,
      height_in,
      door_material: steel ? "Hollow Metal" : "Wood",
      frame_material: "Hollow Metal",
      fire_rating,
      hardware_set,
      leaves,
      hardware_cost_usd,
    };
  });

  const header = Object.keys(rows[0]);
  const csv = [header.join(","), ...rows.map((r) => header.map((h) => r[h]).join(","))].join("\n") + "\n";

  // ---- Answer key ----
  function tally(keyFn) {
    const out = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      const cur = out.get(k) || { openings: 0, leaves: 0, hardware_cost_usd: 0 };
      cur.openings += 1;
      cur.leaves += r.leaves;
      cur.hardware_cost_usd += r.hardware_cost_usd;
      out.set(k, cur);
    }
    return out;
  }
  const ratingOrder = Object.keys(cfg.ratingCounts);
  const bySet = (a, b) => setNumber(a.hardware_set) - setNumber(b.hardware_set);
  const groups = [...tally((r) => `${r.fire_rating}|${r.hardware_set}`)]
    .map(([k, v]) => ({ fire_rating: k.split("|")[0], hardware_set: k.split("|")[1], ...v }))
    .sort((a, b) => ratingOrder.indexOf(a.fire_rating) - ratingOrder.indexOf(b.fire_rating) || bySet(a, b));
  const by_fire_rating = [...tally((r) => r.fire_rating)]
    .map(([k, v]) => ({ fire_rating: k, ...v }))
    .sort((a, b) => ratingOrder.indexOf(a.fire_rating) - ratingOrder.indexOf(b.fire_rating));
  const by_hardware_set = [...tally((r) => r.hardware_set)]
    .map(([k, v]) => ({ hardware_set: k, ...v }))
    .sort(bySet);
  const grand_total = [...tally(() => "all")][0][1];

  const answerKey = {
    note: "Synthetic data. Generated by scripts/make_fixtures.js. Do not edit by hand.",
    source_file: "door_schedule.csv",
    groups,
    by_fire_rating,
    by_hardware_set,
    grand_total,
  };

  fs.mkdirSync(cfg.outDir, { recursive: true });
  fs.writeFileSync(path.join(cfg.outDir, "door_schedule.csv"), csv);
  fs.writeFileSync(path.join(cfg.outDir, "answer_key.json"), JSON.stringify(answerKey, null, 2) + "\n");
  console.log(`${path.relative(path.join(here, ".."), cfg.outDir)}: ${rows.length} openings, ${groups.length} groups. Grand total:`, grand_total);
}

build(STANDARD);
build(HARD);
