// Turns token counts into dollars, using the prices in config/prices.json.
//
//   cost = (input tokens x input price + output tokens x output price) / 1,000,000
//
// Thinking tokens are already inside the output token count, so they are billed
// at the output price. Cache tokens only show up in Meter mode (Claude Code
// caches its own setup text); in API mode they are zero.

// A price entry can list changes that start on a known date, for example the end
// of an introductory price:  "changes": [{ "from": "2027-01-01", "input_per_mtok": 1.5, ... }]
// This returns the price in force on the given day (today unless told otherwise).
export function priceFor(prices, model, onDate = new Date().toISOString().slice(0, 10)) {
  const entry = prices?.models?.[model];
  if (!entry) return null;
  const { changes, ...price } = entry;
  const due = (Array.isArray(changes) ? changes : [])
    .filter((c) => c && typeof c.from === "string" && c.from <= onDate)
    .sort((a, b) => (a.from < b.from ? -1 : 1));
  for (const { from, ...patch } of due) Object.assign(price, patch, { price_effective_from: from });
  return price;
}

export function promptTokens(usage) {
  return (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
}

export function computeCost(usage, price) {
  if (!usage || !price) return null;
  let p = price;
  if (price.long_prompt && promptTokens(usage) > price.long_prompt.over_prompt_tokens) p = price.long_prompt;
  const write1h = usage.cache_creation_1h_input_tokens || 0;
  const write5m = Math.max(0, (usage.cache_creation_input_tokens || 0) - write1h);
  const dollars =
    (usage.input_tokens || 0) * p.input_per_mtok +
    (usage.output_tokens || 0) * p.output_per_mtok +
    write5m * (p.cache_write_5m_per_mtok ?? p.input_per_mtok * 1.25) +
    write1h * (p.cache_write_1h_per_mtok ?? p.input_per_mtok * 2) +
    (usage.cache_read_input_tokens || 0) * (p.cache_read_per_mtok ?? p.input_per_mtok * 0.1);
  return dollars / 1_000_000;
}
