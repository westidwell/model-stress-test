// Grades one model answer against the answer key.
// There are 10 checks. Each one is pass or fail. Score = passes out of 10.
// The grader is forgiving about formatting (dollar signs, commas, bold text,
// upper/lower case) and strict about the numbers.

export const CHECKLIST = [
  { id: "format", label: "All four tables are present with the required columns" },
  { id: "groups", label: "Table 1 lists exactly the right groups (none missing, none extra)" },
  { id: "group_openings", label: "Table 1: every opening count is right" },
  { id: "group_leaves", label: "Table 1: every leaf total is right" },
  { id: "group_cost", label: "Table 1: every hardware cost total is right" },
  { id: "by_rating", label: "Table 2 (by fire rating) is fully right" },
  { id: "by_set", label: "Table 3 (by hardware set) is fully right" },
  { id: "total_openings", label: "Grand total: openings" },
  { id: "total_leaves", label: "Grand total: leaves" },
  { id: "total_cost", label: "Grand total: hardware cost" },
];

const clean = (s) => String(s ?? "").replace(/[*_`]/g, "").trim();

export function normRating(s) {
  const t = clean(s).toUpperCase().replace(/[\s._-]+/g, " ").trim();
  if (/^(NR|NON ?RATED|NOT RATED|NONE|UNRATED)$/.test(t)) return "NR";
  const m = t.match(/^(\d+)\s*(MIN|MINS|MINUTE|MINUTES|M)?$/);
  if (m) return `${m[1]} MIN`;
  return t;
}

export function normSet(s) {
  const t = clean(s).toUpperCase().replace(/\s+/g, "");
  const m = t.match(/^(?:HW|SET|HWSET)?[-#]?(\d+)$/);
  if (m) return `HW-${Number(m[1])}`;
  return t;
}

export function parseNumber(s) {
  const t = clean(s).replace(/[$,\s]/g, "").replace(/USD$/i, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

// Pull every markdown table out of the text as { headers, rows }.
export function parseTables(text) {
  const tables = [];
  let cur = null;
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("|") && line.includes("|", 1)) {
      const cells = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const isDivider = cells.every((c) => /^:?-{2,}:?$/.test(c) || c === "");
      if (!cur) {
        cur = { headers: cells.map((c) => clean(c).toLowerCase()), rows: [] };
        tables.push(cur);
      } else if (!isDivider) {
        cur.rows.push(cells);
      }
    } else {
      cur = null;
    }
  }
  return tables;
}

const colIndex = (headers, ...needles) => headers.findIndex((h) => needles.some((n) => h.includes(n)));

function readTable(t) {
  const iRating = colIndex(t.headers, "fire rating", "rating");
  const iSet = colIndex(t.headers, "hardware set", "hw set", "set");
  const iOpen = colIndex(t.headers, "opening");
  const iLeaves = colIndex(t.headers, "leaves", "leaf");
  const iCost = colIndex(t.headers, "cost");
  const rows = t.rows.map((cells) => ({
    rating: iRating >= 0 ? normRating(cells[iRating]) : null,
    set: iSet >= 0 ? normSet(cells[iSet]) : null,
    openings: iOpen >= 0 ? parseNumber(cells[iOpen]) : null,
    leaves: iLeaves >= 0 ? parseNumber(cells[iLeaves]) : null,
    cost: iCost >= 0 ? parseNumber(cells[iCost]) : null,
    label: clean(cells[0]).toLowerCase(),
  }));
  const hasNumbers = iOpen >= 0 && iLeaves >= 0 && iCost >= 0;
  return { hasRating: iRating >= 0, hasSet: iSet >= 0, hasNumbers, rows };
}

const isTotalRow = (r) => /total/.test(r.label);

export function scoreOutput(text, key) {
  const parsed = parseTables(text).map(readTable).filter((t) => t.hasNumbers);
  const t1 = parsed.find((t) => t.hasRating && t.hasSet);
  const t2 = parsed.find((t) => t.hasRating && !t.hasSet);
  const t3 = parsed.find((t) => !t.hasRating && t.hasSet);
  const t4 = parsed.find((t) => !t.hasRating && !t.hasSet);

  const results = {};
  const set = (id, pass, detail) => { results[id] = { pass: Boolean(pass), detail }; };

  set("format", t1 && t2 && t3 && t4,
    [!t1 && "Table 1", !t2 && "Table 2", !t3 && "Table 3", !t4 && "Table 4"].filter(Boolean).join(", ")
      ? `Missing: ${[!t1 && "Table 1", !t2 && "Table 2", !t3 && "Table 3", !t4 && "Table 4"].filter(Boolean).join(", ")}`
      : "All four tables found");

  // ---- Table 1 ----
  const keyGroups = new Map(key.groups.map((g) => [`${normRating(g.fire_rating)}|${normSet(g.hardware_set)}`, g]));
  const gotGroups = new Map();
  let dupGroup = false;
  for (const r of t1 ? t1.rows.filter((r) => !isTotalRow(r)) : []) {
    const k = `${r.rating}|${r.set}`;
    if (gotGroups.has(k)) dupGroup = true;
    gotGroups.set(k, r);
  }
  const missing = [...keyGroups.keys()].filter((k) => !gotGroups.has(k));
  const extra = [...gotGroups.keys()].filter((k) => !keyGroups.has(k));
  set("groups", t1 && !dupGroup && missing.length === 0 && extra.length === 0,
    !t1 ? "Table 1 not found"
      : `${keyGroups.size} expected, ${gotGroups.size} found` +
        (missing.length ? `; missing ${missing.join(", ")}` : "") +
        (extra.length ? `; extra ${extra.join(", ")}` : "") +
        (dupGroup ? "; a group is listed twice" : ""));

  const fieldCheck = (id, field, keyField) => {
    if (!t1) return set(id, false, "Table 1 not found");
    const wrong = [];
    for (const [k, g] of keyGroups) {
      const got = gotGroups.get(k);
      if (!got || got[field] !== g[keyField]) wrong.push(`${k.replace("|", " / ")}: expected ${g[keyField]}, got ${got ? got[field] : "nothing"}`);
    }
    set(id, wrong.length === 0, wrong.length ? `${wrong.length} wrong. ${wrong.slice(0, 3).join("; ")}` : `All ${keyGroups.size} right`);
  };
  fieldCheck("group_openings", "openings", "openings");
  fieldCheck("group_leaves", "leaves", "leaves");
  fieldCheck("group_cost", "cost", "hardware_cost_usd");

  // ---- Tables 2 and 3 ----
  const subtotalCheck = (id, table, keyRows, keyName, norm, rowField, tableName) => {
    if (!table) return set(id, false, `${tableName} not found`);
    const got = new Map(table.rows.filter((r) => !isTotalRow(r)).map((r) => [r[rowField], r]));
    const wrong = [];
    for (const g of keyRows) {
      const k = norm(g[keyName]);
      const r = got.get(k);
      if (!r || r.openings !== g.openings || r.leaves !== g.leaves || r.cost !== g.hardware_cost_usd) {
        wrong.push(`${k}: expected ${g.openings}/${g.leaves}/${g.hardware_cost_usd}, got ${r ? `${r.openings}/${r.leaves}/${r.cost}` : "nothing"}`);
      }
    }
    if (got.size !== keyRows.length) wrong.push(`expected ${keyRows.length} rows, found ${got.size}`);
    set(id, wrong.length === 0, wrong.length ? `${wrong.slice(0, 3).join("; ")}` : `All ${keyRows.length} rows right`);
  };
  subtotalCheck("by_rating", t2, key.by_fire_rating, "fire_rating", normRating, "rating", "Table 2");
  subtotalCheck("by_set", t3, key.by_hardware_set, "hardware_set", normSet, "set", "Table 3");

  // ---- Grand total ----
  const total = t4 ? t4.rows[t4.rows.length - 1] : null;
  const totalCheck = (id, field, expected) =>
    set(id, total && total[field] === expected, total ? `expected ${expected}, got ${total[field]}` : "Table 4 not found");
  totalCheck("total_openings", "openings", key.grand_total.openings);
  totalCheck("total_leaves", "leaves", key.grand_total.leaves);
  totalCheck("total_cost", "cost", key.grand_total.hardware_cost_usd);

  const items = CHECKLIST.map((c) => ({ id: c.id, label: c.label, pass: results[c.id].pass, detail: results[c.id].detail }));
  return { passed: items.filter((i) => i.pass).length, total: CHECKLIST.length, items };
}

// Writes a perfect answer from the key. Used by tests and by Demo mode.
export function renderAnswer(key) {
  const money = (n) => `$${Number(n).toLocaleString("en-US")}`;
  const lines = [];
  lines.push("**Table 1: By fire rating and hardware set**", "",
    "| Fire Rating | Hardware Set | Openings | Leaves | Hardware Cost |", "|---|---|---|---|---|");
  for (const g of key.groups) lines.push(`| ${g.fire_rating} | ${g.hardware_set} | ${g.openings} | ${g.leaves} | ${money(g.hardware_cost_usd)} |`);
  lines.push("", "**Table 2: By fire rating**", "", "| Fire Rating | Openings | Leaves | Hardware Cost |", "|---|---|---|---|");
  for (const g of key.by_fire_rating) lines.push(`| ${g.fire_rating} | ${g.openings} | ${g.leaves} | ${money(g.hardware_cost_usd)} |`);
  lines.push("", "**Table 3: By hardware set**", "", "| Hardware Set | Openings | Leaves | Hardware Cost |", "|---|---|---|---|");
  for (const g of key.by_hardware_set) lines.push(`| ${g.hardware_set} | ${g.openings} | ${g.leaves} | ${money(g.hardware_cost_usd)} |`);
  lines.push("", "**Table 4: Grand total**", "", "| Openings | Leaves | Hardware Cost |", "|---|---|---|");
  lines.push(`| ${key.grand_total.openings} | ${key.grand_total.leaves} | ${money(key.grand_total.hardware_cost_usd)} |`);
  return lines.join("\n") + "\n";
}
