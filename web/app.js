// Dashboard code. It asks the local server for the current state every second
// and a half, and redraws only the parts that changed.
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let S = null;            // overall state from the server
let view = null;         // the session being looked at, with its summary
let viewId = null;
let followActive = true; // jump to the running session automatically
let mode = localStorage.getItem("mst-mode") || "api";
let meterSource = "auto";
let notice = "";
const openSetups = new Set();
const openAnswers = new Set();
const drawn = {};        // last drawn input per section, to skip needless redraws
const tips = [];

async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : {
    method: "POST", headers: { "content-type": "application/json", "x-mst": "1" }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
  return data;
}
function fail(e) { notice = e.message || String(e); drawNotice(); }
function drawNotice() { $("notice").hidden = !notice; $("notice").textContent = notice; }

// ---------- formatting ----------
const usd = (v) => {
  if (v === null || v === undefined) return "n/a";
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(3)}`;
  if (v === 0) return "$0";
  return `$${v.toFixed(5)}`;
};
const pct = (v) => (v === null || v === undefined ? "n/a" : v >= 1 ? `${v.toFixed(1)}%` : v === 0 ? "0%" : `${v.toFixed(3)}%`);
const int = (v) => (v === null || v === undefined ? "n/a" : Math.round(v).toLocaleString("en-US"));
const dur = (ms) => (ms === null || ms === undefined ? "n/a" : ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`);
const when = (iso) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const modelLabel = (m) => S?.prices.models[m]?.label || m;
const setupLabel = (s) => `${esc(modelLabel(s.model))} <span class="eff">· ${esc(s.effort)}</span>`;
const MODE_NAMES = { api: "API", meter: "Meter", demo: "Demo", paste: "Pasted by hand", handoff: "Run elsewhere (handoff)" };
const stat = (s, f) => (s.n === 0 ? "n/a" : `${f(s.median)}<small>${s.n > 1 ? `${f(s.min)} to ${f(s.max)}` : "one run"}</small>`);

function redraw(key, input, fn) {
  const sig = JSON.stringify(input);
  if (drawn[key] === sig) return;
  const host = $(key);
  if (host && host.contains(document.activeElement) && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName) && drawn[key] !== undefined) return; // don't yank a box someone is typing in
  drawn[key] = sig;
  fn();
}

// ---------- left column ----------
function drawPills() {
  redraw("pills", [S.keys, S.features.gemini, S.claudeCode, S.version], () => {
    const cc = S.claudeCode;
    $("pills").innerHTML =
      `<span class="pill"><span class="dot ${S.keys.anthropic.set ? "good" : "bad"}"></span>Claude key <b>${S.keys.anthropic.set ? "saved" : "missing"}</b></span>` +
      (S.features.gemini ? `<span class="pill"><span class="dot ${S.keys.google.set ? "good" : "bad"}"></span>Gemini key <b>${S.keys.google.set ? "saved" : "missing"}</b></span>` : "") +
      `<span class="pill"><span class="dot ${cc.found ? "good" : cc.checking ? "warn" : "bad"}"></span>Claude Code <b>${cc.found ? "found" : cc.checking ? "checking" : "not found"}</b></span>` +
      `<span class="pill">v${esc(S.version)}</span>`;
  });
}

const KEY_INFO = {
  anthropic: { name: "Claude", placeholder: "sk-ant-...", link: "https://platform.claude.com/", site: "platform.claude.com", what: "Runs the Claude rows in API mode." },
  google: { name: "Gemini", placeholder: "Gemini API key", link: "https://aistudio.google.com/apikey", site: "aistudio.google.com", what: "Runs the Gemini rows in API mode." },
};
function drawKey() {
  const shown = ["anthropic", ...(S.features.gemini ? ["google"] : [])];
  redraw("key-body", [S.keys, shown], () => {
    $("key-body").innerHTML = `<p class="hint">Needed for API mode only. A key is saved to a file on this computer that is never uploaded.</p>` + shown.map((id) => {
      const k = S.keys[id], info = KEY_INFO[id];
      return k.set
        ? `<div class="row keyrow"><span class="dot good"></span><span class="grow"><b>${info.name}</b> key saved, ending in <b>${esc(k.hint)}</b><span class="small">Read from the ${esc(k.source)}.</span></span>
           ${k.source === ".env.local file" ? `<button class="btn" data-key-clear="${id}" data-track="key-remove-${id}">Remove</button>` : ""}</div>`
        : `<div class="keyrow"><label class="small" for="key-input-${id}"><b>${info.name} key.</b> ${info.what} Get one at <a href="${info.link}" target="_blank" rel="noopener" style="color:var(--accent)">${info.site}</a>.</label>
           <div class="row"><input class="grow" type="password" id="key-input-${id}" placeholder="${info.placeholder}" autocomplete="off">
           <button class="btn primary" data-key-save="${id}" data-track="key-save-${id}">Save</button></div></div>`;
    }).join("");
    $("key-body").querySelectorAll("[data-key-save]").forEach((b) => { b.onclick = async () => {
      const id = b.dataset.keySave;
      try { await api("/api/key", { provider: id, key: $(`key-input-${id}`).value }); notice = ""; drawNotice(); delete drawn["key-body"]; await poll(); } catch (e) { fail(e); }
    }; });
    $("key-body").querySelectorAll("[data-key-clear]").forEach((b) => { b.onclick = async () => {
      try { await api("/api/key", { provider: b.dataset.keyClear, clear: true }); delete drawn["key-body"]; await poll(); } catch (e) { fail(e); }
    }; });
  });
}

function readMatrix() {
  return [...document.querySelectorAll("#matrix-body tr[data-i]")].map((tr) => ({
    enabled: tr.querySelector("input[type=checkbox]").checked,
    model: tr.querySelector("input[type=text]").value.trim(),
    effort: tr.querySelector("select").value,
  }));
}
async function saveMatrix(rows) {
  try { await api("/api/matrix", { rows }); delete drawn["matrix-body"]; await poll(); } catch (e) { fail(e); }
}
function drawMatrix() {
  redraw("matrix-body", [S.matrix, S.features.runMatrix, S.features.runsPerSetup, S.running, Object.keys(S.prices.models), S.task.id], () => {
    const on = S.features.runMatrix;
    const firstOn = S.matrix.findIndex((r) => r.enabled);
    const rows = S.matrix.map((r, i) => {
      const counted = on ? r.enabled : i === firstOn;
      return `<tr data-i="${i}" class="${counted ? "" : "off"}">
        <td><input type="checkbox" ${r.enabled ? "checked" : ""} title="Include this row" data-track="matrix-enable"></td>
        <td style="width:55%"><input type="text" list="model-list" value="${esc(r.model)}" style="width:100%" title="Model name"></td>
        <td><select title="${r.provider === "google" ? "Thinking level" : "Effort level"}">${S.providers[r.provider].efforts.map((e) => `<option ${e === r.effort ? "selected" : ""}>${e}</option>`).join("")}</select></td>
        <td><button class="btn icon" data-del="${i}" title="Remove this row" data-track="matrix-remove">✕</button></td></tr>`;
    }).join("");
    const active = on ? S.matrix.filter((r) => r.enabled).length : Math.min(1, S.matrix.filter((r) => r.enabled).length);
    $("matrix-body").innerHTML =
      `<p class="hint">One row is one setup: a model plus an effort level (Gemini calls it thinking level). ${on ? "" : "<b>The run matrix switch is off, so only the first ticked row runs.</b>"}</p>
       <datalist id="model-list">${Object.keys(S.prices.models).map((m) => `<option value="${esc(m)}">${esc(modelLabel(m))}</option>`).join("")}</datalist>
       <table class="matrix"><tbody>${rows}</tbody></table>
       <div class="row" style="margin-top:8px">
         <button class="btn" id="matrix-add" data-track="matrix-add">+ Add a row</button>
         <span class="grow"></span>
         <label class="row">Runs per setup
           <input type="number" id="runs-per" min="1" max="5" value="${S.features.runsPerSetup}" style="width:58px"></label>
       </div>
       <p class="status-line">${active} setup${active === 1 ? "" : "s"} × ${S.features.runsPerSetup} run${S.features.runsPerSetup === 1 ? "" : "s"} = <b>${active * S.features.runsPerSetup} runs</b> · Task: <b>${esc(S.task.name)}</b></p>`;
    $("matrix-body").querySelectorAll("tr[data-i] input, tr[data-i] select").forEach((el) => { el.onchange = () => saveMatrix(readMatrix()); });
    $("matrix-body").querySelectorAll("[data-del]").forEach((b) => { b.onclick = () => saveMatrix(readMatrix().filter((_, i) => i !== Number(b.dataset.del))); });
    $("matrix-add").onclick = () => saveMatrix([...readMatrix(), { model: Object.keys(S.prices.models)[0] || "claude-haiku-5-5", effort: "medium", enabled: true }]);
    $("runs-per").onchange = async () => { try { await api("/api/features", { runsPerSetup: Number($("runs-per").value) }); delete drawn["matrix-body"]; await poll(); } catch (e) { fail(e); } };
  });
}

function availableModes() {
  return ["api", "meter", "demo"].filter((m) => S.features[`${m}Mode`]);
}
function drawRun() {
  const modes = availableModes();
  if (!modes.includes(mode)) mode = modes[0] || null;
  const live = S.running && view && view.id === S.activeId ? view : null;
  const done = live ? live.runs.filter((r) => !["queued", "running"].includes(r.status)).length : 0;
  redraw("run-body", [modes, mode, meterSource, S.running, S.keys, S.features.gemini, S.claudeCode, S.features.meterGuardPct, done, live?.runs.length, S.matrix.filter((r) => r.enabled).map((r) => r.provider)], () => {
    if (!mode) { $("run-body").innerHTML = `<p class="hint">Every mode is switched off. Turn on API mode, Meter mode or Demo mode below.</p>`; return; }
    const about = {
      api: "Pays per token with your API keys. Token counts come straight from the API, so the dollar figures are exact.",
      meter: "Runs on your Claude plan through Claude Code, and reads how far your plan usage meter moved. Claude rows only.",
      demo: "Practice mode. Made-up numbers, no cost. Good for trying the buttons.",
    }[mode];
    let blocker = "";
    let heads = "";
    const ticked = S.matrix.filter((r) => r.enabled);
    const geminiTicked = ticked.filter((r) => r.provider === "google").length;
    // Rows that will really run in this mode.
    const runnable = ticked.filter((r) => r.provider !== "google" || (S.features.gemini && mode !== "meter"));
    if (ticked.length === 0) blocker = "Tick at least one setup above.";
    else if (runnable.length === 0) blocker = mode === "meter" ? "Meter mode reads a Claude plan. Gemini rows run in API mode." : "The Gemini models switch is off. Turn it on below, or tick a Claude row.";
    else if (mode === "api" && runnable.some((r) => r.provider === "anthropic") && !S.keys.anthropic.set) blocker = "Paste your Claude key in step 1 first, or untick the Claude rows.";
    else if (mode === "api" && runnable.some((r) => r.provider === "google") && !S.keys.google.set) blocker = "Paste your Gemini key in step 1 first, or untick the Gemini rows.";
    if (!blocker && geminiTicked && runnable.length < ticked.length) heads = `${geminiTicked} Gemini row${geminiTicked > 1 ? "s" : ""} will be skipped${mode === "meter" ? ": Meter mode reads a Claude plan" : ": the Gemini models switch is off"}.`;
    else if (mode === "meter" && !S.claudeCode.found) blocker = S.claudeCode.checking ? "Looking for Claude Code…" : "Claude Code was not found on this computer. Install it, or use the paste-by-hand option below.";
    const meterExtras = mode !== "meter" ? "" : `
      <div class="row" style="margin-bottom:8px">
        <select id="meter-source" class="grow">
          <option value="auto" ${meterSource === "auto" ? "selected" : ""}>Read the plan meter automatically</option>
          <option value="manual" ${meterSource === "manual" ? "selected" : ""}>I will type the meter percent</option>
        </select>
      </div>
      <label class="row" style="margin-bottom:8px">Stop if the meter is at or above
        <input type="number" id="meter-guard" min="0" max="100" value="${S.features.meterGuardPct}" style="width:64px"> %</label>
      <p class="hint">The guard keeps a test from pushing your plan into paid overage. Set it to 0 to turn it off. For clean numbers, don't use Claude for anything else while a meter test runs.</p>
      ${S.claudeCode.found ? "" : `<button class="btn" id="cc-recheck" data-track="claude-code-recheck" style="margin-bottom:8px">Look for Claude Code again</button>`}`;
    const pasteForm = mode !== "meter" ? "" : `
      <details style="margin-top:12px"><summary class="hint" style="cursor:pointer">Or run one by hand and paste the answer</summary>
        <p class="hint">Copy the task, run it in the Claude or Gemini app with the model and effort you pick here, then paste the answer back. Write down your plan meter percent before and after if the app shows one.</p>
        <button class="btn" id="paste-copy" data-track="paste-copy-task">Copy the task</button>
        <div class="row" style="margin:8px 0">
          <input type="text" id="paste-model" list="model-list" placeholder="model" class="grow" value="claude-haiku-5-5">
          <select id="paste-effort">${[...new Set(Object.values(S.providers).flatMap((p) => p.efforts))].map((e) => `<option ${e === "medium" ? "selected" : ""}>${e}</option>`).join("")}</select>
        </div>
        <div class="row" style="margin-bottom:8px">
          <input type="number" id="paste-before" placeholder="meter % before" class="grow" min="0" max="100" step="0.1">
          <input type="number" id="paste-after" placeholder="meter % after" class="grow" min="0" max="100" step="0.1">
        </div>
        <textarea id="paste-output" placeholder="Paste the model's answer here"></textarea>
        <button class="btn" id="paste-save" data-track="paste-save" style="margin-top:8px">Score and save</button>
      </details>`;
    $("run-body").innerHTML = `
      <div class="seg">${modes.map((m) => `<button data-mode="${m}" data-track="mode-${m}" class="${m === mode ? "on" : ""}" ${S.running ? "disabled" : ""}>${MODE_NAMES[m]}</button>`).join("")}</div>
      <p class="hint">${about}</p>
      ${meterExtras}
      ${S.running
        ? `<button class="btn big danger" id="run-stop" data-track="run-stop">Stop</button>
           <div class="progress"><div style="width:${live && live.runs.length ? (done / live.runs.length) * 100 : 0}%"></div></div>
           <p class="status-line">${live ? `${done} of ${live.runs.length} runs done` : "Starting…"}</p>`
        : `<button class="btn big primary" id="run-start" data-track="run-start" ${blocker ? "disabled" : ""}>Start test</button>
           ${blocker || heads ? `<p class="status-line">${esc(blocker || heads)}</p>` : ""}`}
      ${pasteForm}`;
    $("run-body").querySelectorAll("[data-mode]").forEach((b) => { b.onclick = () => { mode = b.dataset.mode; localStorage.setItem("mst-mode", mode); delete drawn["run-body"]; drawRun(); }; });
    if ($("run-start")) $("run-start").onclick = async () => {
      try { notice = ""; drawNotice(); const r = await api("/api/run/start", { mode, meterSource }); viewId = r.id; followActive = true; await poll(); } catch (e) { fail(e); }
    };
    if ($("run-stop")) $("run-stop").onclick = () => api("/api/run/cancel", {}).then(poll).catch(fail);
    if ($("meter-source")) $("meter-source").onchange = () => { meterSource = $("meter-source").value; };
    if ($("meter-guard")) $("meter-guard").onchange = () => api("/api/features", { meterGuardPct: Number($("meter-guard").value) }).then(poll).catch(fail);
    if ($("cc-recheck")) $("cc-recheck").onclick = () => api("/api/claude-code/recheck", {}).then(poll).catch(fail);
    if ($("paste-copy")) $("paste-copy").onclick = async () => {
      try { const t = await api("/api/task"); await navigator.clipboard.writeText(t.prompt); $("paste-copy").textContent = "Copied"; } catch (e) { fail(e); }
    };
    if ($("paste-save")) $("paste-save").onclick = async () => {
      try {
        const r = await api("/api/run/paste", { model: $("paste-model").value.trim(), effort: $("paste-effort").value,
          output: $("paste-output").value, meterBefore: $("paste-before").value, meterAfter: $("paste-after").value });
        viewId = r.id; followActive = false; notice = ""; delete drawn["run-body"]; await poll();
      } catch (e) { fail(e); }
    };
  });
}

function drawSwitches() {
  redraw("switch-body", [S.features, S.running], () => {
    const rows = S.featureList.map((f) => `
      <div class="switch"><b>${esc(f.label)}</b>
        <label class="toggle"><input type="checkbox" data-feature="${f.key}" data-track="switch-${f.key}" ${S.features[f.key] ? "checked" : ""} ${f.locked ? "disabled" : ""} aria-label="${esc(f.label)}"><span></span></label>
        <p class="hint">${esc(f.help)}${f.locked ? " Always on." : ""}</p></div>`).join("");
    $("switch-body").innerHTML = rows + `
      <div class="switch"><b>Pro features</b>
        <label class="toggle"><input type="checkbox" disabled aria-label="Pro features"><span></span></label>
        <p class="hint">Placeholder. Nothing is built here yet. Stays off.</p></div>`;
    $("switch-body").querySelectorAll("[data-feature]").forEach((el) => {
      el.onchange = () => api("/api/features", { [el.dataset.feature]: el.checked }).then(poll).catch(fail);
    });
  });
}

// ---------- right column ----------
function drawSessionBar() {
  redraw("session-bar", [S.sessions, viewId, S.features.export, S.features.importResults, view?.status, view?.statusNote, view?.notes, S.running], () => {
    const canImport = S.features.importResults;
    if (S.sessions.length === 0 && !canImport) { $("session-bar").hidden = true; return; }
    $("session-bar").hidden = false;
    const opts = S.sessions.map((s) => `<option value="${s.id}" ${s.id === viewId ? "selected" : ""}>${esc(when(s.startedAt))} · ${MODE_NAMES[s.mode] || esc(s.mode)} · ${s.setups} setup${s.setups === 1 ? "" : "s"}${s.hard ? " · hard task" : ""} · ${esc(s.status)}</option>`).join("");
    const notes = [view?.task?.name && `Task: ${view.task.name}`, view?.statusNote, ...(view?.notes || [])].filter(Boolean);
    $("session-bar").innerHTML = `
      <div class="row"><b>Test</b>
        ${S.sessions.length ? `<select id="session-pick" class="grow" data-track="session-pick">${opts}</select>` : `<span class="grow hint" style="margin:0">No tests yet.</span>`}
        ${S.features.export && viewId ? `<a class="btn" href="/api/export/${viewId}.csv" data-track="export-csv">Export CSV</a><a class="btn" href="/api/export/${viewId}.json" data-track="export-json">Export JSON</a>` : ""}
        ${canImport ? `<button class="btn" id="import-btn" data-track="import-results" title="Bring in the .json results file from a test run somewhere else with the handoff package">Import results</button><input type="file" id="import-file" accept=".json,application/json" hidden>` : ""}</div>
      ${notes.map((n) => `<p class="status-line">${esc(n)}</p>`).join("")}`;
    if ($("session-pick")) $("session-pick").onchange = async () => { viewId = $("session-pick").value; followActive = false; view = null; await poll(); };
    if ($("import-btn")) {
      $("import-btn").onclick = () => $("import-file").click();
      $("import-file").onchange = async () => {
        const file = $("import-file").files[0];
        if (!file) return;
        try {
          let data;
          try { data = JSON.parse(await file.text()); } catch { throw new Error("That file could not be read. Pick the .json file from the handoff package's results folder."); }
          const r = await api("/api/import", data);
          viewId = r.id; followActive = false; view = null; notice = ""; drawNotice(); delete drawn["session-bar"]; await poll();
        } catch (e) { fail(e); }
      };
    }
  });
}

function bestSetup(sum) {
  const ok = sum.setups.filter((s) => s.costPerPassingItem !== null);
  return ok.length ? ok.reduce((a, b) => (b.costPerPassingItem < a.costPerPassingItem ? b : a)) : null;
}

function drawTiles() {
  redraw("tiles", [view?.summary.totals, view?.summary.check, view && bestSetup(view.summary)?.setupId, view?.mode, view?.id], () => {
    if (!view) { $("tiles").innerHTML = ""; return; }
    const sum = view.summary, best = bestSetup(sum), c = sum.check;
    const possible = sum.totals.runsDone * 10;
    const mathTile = c.runsCounted === 0
      ? `<div class="tile"><div class="k">Math check</div><div class="v">n/a</div><div class="d">No token counts to check yet.</div></div>`
      : `<div class="tile"><div class="k">Math check</div>
          <div class="v"><span class="dot ${c.ok ? "good" : "bad"}" style="display:inline-block;margin-right:6px"></span>${c.ok ? "Adds up" : "Does not add up"}</div>
          <div class="d">Re-added from raw tokens: ${usd(c.recomputedTotal)}. Off by ${c.diffPct.toFixed(2)}%.${c.reportedTotal !== undefined ? ` Claude Code's own figure: ${usd(c.reportedTotal)} (${c.reportedDiffPct.toFixed(2)}% apart).` : ""}</div></div>`;
    $("tiles").innerHTML = `
      <div class="tile"><div class="k">Best value so far</div><div class="v">${best ? setupLabel(best) : "n/a"}</div>
        <div class="d">${best ? `${usd(best.costPerPassingItem)} per passing item. Middle score ${best.score.median} of 10.` : "No setup has passed an item yet."}</div></div>
      <div class="tile"><div class="k">Spent on this test</div><div class="v">${view.mode === "paste" ? "n/a" : usd(sum.totals.totalCost)}</div>
        <div class="d">${view.mode === "meter" ? "Dollar value at API list prices. Your plan is not billed this." : view.mode === "demo" ? "Made-up demo figure." : `${sum.totals.runsDone} runs`}${sum.totals.meterPctUsed !== null ? ` Plan meter moved ${pct(sum.totals.meterPctUsed)}.` : ""}</div></div>
      <div class="tile"><div class="k">Checklist items passed</div><div class="v">${int(sum.totals.totalPassed)} <span style="font-size:14px;color:var(--text-2)">of ${int(possible)}</span></div>
        <div class="d">10 checks per run, graded against the answer key.</div></div>
      ${mathTile}`;
  });
}

function barChart(hostId, rows, fmt) {
  const host = $(hostId);
  const max = Math.max(...rows.flatMap((r) => [r.value ?? 0, r.hi ?? 0]), 0);
  host.innerHTML = rows.map((r) => {
    if (r.value === null) return `<div class="chart-row"><div class="chart-label">${r.label}</div><div class="chart-none">${esc(r.none)}</div></div>`;
    const w = max > 0 ? (r.value / max) * 78 : 0; // leave room on the right for the number
    const lo = max > 0 && r.lo !== null ? (r.lo / max) * 78 : null;
    const hi = max > 0 && r.hi !== null ? (r.hi / max) * 78 : null;
    const end = Math.max(w, hi ?? 0);
    tips.push(r.tip);
    return `<div class="chart-row" data-tip="${tips.length - 1}" tabindex="0">
      <div class="chart-label">${r.label}</div>
      <div class="chart-track">
        <div class="chart-bar" style="width:${w}%"></div>
        ${lo !== null && hi !== null && hi > lo ? `<div class="chart-range" style="left:${lo}%;width:${hi - lo}%"></div>` : ""}
        <div class="chart-value" style="left:${end}%">${fmt(r.value)}</div>
      </div></div>`;
  }).join("");
}

function drawChart() {
  redraw("chart-card", [view?.summary.setups, S.features.costChart], () => {
    const show = S.features.costChart && view && view.summary.setups.some((s) => s.runsDone > 0);
    $("chart-card").hidden = !show;
    if (!show) return;
    tips.length = 0;
    const setups = view.summary.setups;
    barChart("chart", setups.map((s) => ({
      label: setupLabel(s), value: s.costPerPassingItem, lo: s.costPerPassingItemRange.min, hi: s.costPerPassingItemRange.max,
      none: s.runsDone === 0 ? "waiting" : s.totalCost === null ? "no dollar cost for this run" : "no items passed",
      tip: `<b>${setupLabel(s)}</b>${usd(s.costPerPassingItem)} per passing item<br>${usd(s.totalCost)} spent ÷ ${s.totalPassed} items passed<br>Single runs: ${usd(s.costPerPassingItemRange.min)} to ${usd(s.costPerPassingItemRange.max)}<br>Score: ${s.score.median ?? "n/a"} of 10 (middle run)`,
    })), usd);
    const meterRows = setups.filter((s) => s.meter.pctPerPassingItem !== null || s.meter.estPctPerPassingItem !== null);
    $("chart-meter-wrap").hidden = meterRows.length === 0;
    if (meterRows.length) {
      barChart("chart-meter", setups.map((s) => {
        const measured = s.meter.pctPerPassingItem;
        const v = measured ?? s.meter.estPctPerPassingItem;
        return {
          label: setupLabel(s), value: v, lo: null, hi: null, none: "meter did not move",
          tip: `<b>${setupLabel(s)}</b>${pct(v)} of plan per passing item${measured === null ? " (estimated)" : ""}<br>Meter moved ${pct(s.meter.pctUsed)} during this setup${measured === null ? `<br>Estimate: its share of the whole test's meter movement, split by dollar value` : ""}`,
        };
      }), pct);
    }
  });
}

function drawResults() {
  redraw("results-card", [view?.summary.setups, view?.mode], () => {
    const show = view && view.summary.setups.length > 0;
    $("results-card").hidden = !show;
    $("empty-card").hidden = Boolean(view);
    if (!show) return;
    const best = bestSetup(view.summary);
    const hasMeter = view.summary.setups.some((s) => s.meter.pctUsed !== null);
    const hasCost = view.mode !== "paste";
    $("results").innerHTML = `<thead><tr><th>Setup</th><th class="num">Score (of 10)</th>
      ${hasCost ? `<th class="num">Cost per run</th><th class="num">Cost per passing item</th><th class="num">Output tokens</th><th class="num">Time</th>` : ""}
      ${hasMeter ? `<th class="num">Plan % per run</th><th class="num">Plan % per passing item</th>` : ""}
      <th>Notes</th></tr></thead><tbody>` +
      view.summary.setups.map((s) => {
        const m = s.meter;
        const planPer = m.pctPerPassingItem !== null ? pct(m.pctPerPassingItem) : m.estPctPerPassingItem !== null ? `${pct(m.estPctPerPassingItem)}<small>estimated</small>` : m.pctUsed === null ? "n/a" : `too small to read<small>meter did not move</small>`;
        return `<tr class="${best && best.setupId === s.setupId ? "best" : ""}">
          <td><b>${setupLabel(s)}</b><small>${s.runsDone} of ${s.runsPlanned} runs done</small></td>
          <td class="num">${stat(s.score, (v) => String(v))}</td>
          ${hasCost ? `<td class="num">${stat(s.costPerRun, usd)}</td>
          <td class="num">${s.costPerPassingItem === null ? "n/a" : `<b>${usd(s.costPerPassingItem)}</b><small>${s.costPerPassingItemRange.n > 1 ? `${usd(s.costPerPassingItemRange.min)} to ${usd(s.costPerPassingItemRange.max)}` : "one run"}</small>`}</td>
          <td class="num">${stat(s.outputTokens, int)}</td>
          <td class="num">${stat(s.durationMs, dur)}</td>` : ""}
          ${hasMeter ? `<td class="num">${stat(m.pctPerRun, pct)}</td><td class="num">${planPer}</td>` : ""}
          <td>${best && best.setupId === s.setupId ? `<span class="tag">best value</span>` : ""}${s.flags.map((f) => `<span class="tag ${/fail|declin/.test(f) ? "bad" : "warn"}">${esc(f)}</span>`).join("")}</td></tr>`;
      }).join("") + "</tbody>";
  });
}

function drawRuns() {
  redraw("runs-card", [view?.runs.map((r) => [r.id, r.status, r.manualScore, r.score?.passed, r.costUsd]), [...openSetups], [...openAnswers], view?.autoScoring], () => {
    const show = view && view.runs.length > 0;
    $("runs-card").hidden = !show;
    if (!show) return;
    $("runs").innerHTML = view.setups.map((s) => {
      const runs = view.runs.filter((r) => r.setupId === s.id);
      const rows = runs.map((r) => {
        const u = r.usage;
        const key = `${view.id}/${r.id}`;
        const checks = r.score ? `<span class="checks" title="${r.score.passed} of 10 passed">${r.score.items.map((i) => `<i class="${i.pass ? "" : "f"}" title="${esc(i.label)}: ${i.pass ? "pass" : "fail"}"></i>`).join("")}</span> ${r.score.passed}/10`
          : ["queued", "running", "skipped"].includes(r.status) ? "" : r.status === "error" ? "not scored"
          : `<input type="number" min="0" max="10" style="width:58px" value="${r.manualScore ?? ""}" data-score="${r.id}" title="Type a score from 0 to 10"> /10`;
        const statusTag = { ok: "", queued: "waiting", running: "running…", skipped: "skipped", error: "failed", refused: "declined", truncated: "cut off" }[r.status] ?? r.status;
        const open = openAnswers.has(key);
        return `<tr><td>Run ${r.runIndex}${statusTag ? `<small>${esc(statusTag)}</small>` : ""}</td>
          <td>${checks}</td>
          <td class="num">${u ? `${int((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0))} in<small>${int(u.output_tokens)} out${u.thinking_tokens ? `, ${int(u.thinking_tokens)} of that thinking` : ""}</small>` : ""}</td>
          <td class="num">${typeof r.costUsd === "number" ? usd(r.costUsd) : ""}</td>
          <td class="num">${r.durationMs ? dur(r.durationMs) : ""}</td>
          <td class="num">${r.meter && r.meter.deltaPct !== null ? `${pct(r.meter.deltaPct)}<small>${r.meter.beforePct}% → ${r.meter.afterPct}%</small>` : ""}</td>
          <td>${r.effortNote ? `<span class="tag warn">${esc(r.effortNote)}</span>` : ""}${r.error ? `<span class="tag bad">${esc(r.error)}</span>` : ""}
            ${r.output ? `<button class="btn icon" data-answer="${esc(key)}" data-track="view-answer">${open ? "Hide answer" : "View answer"}</button>` : ""}</td></tr>
          ${open ? `<tr><td colspan="7">${r.score ? `<ul class="checklist">${r.score.items.map((i) => `<li>${i.pass ? "✓" : "✗"} <b>${esc(i.label)}</b> ${i.pass ? "" : `· ${esc(i.detail)}`}</li>`).join("")}</ul>` : ""}<pre class="answer" data-out="${esc(r.id)}"></pre></td></tr>` : ""}`;
      }).join("");
      return `<details class="setup" data-setup="${s.id}" ${openSetups.has(s.id) ? "open" : ""}>
        <summary data-track="setup-expand"><b>${setupLabel(s)}</b><span class="small" style="display:inline">${runs.filter((r) => !["queued", "running", "skipped"].includes(r.status)).length} of ${runs.length} runs</span></summary>
        <div class="scroll"><table><thead><tr><th>Run</th><th>Score</th><th class="num">Tokens</th><th class="num">Cost</th><th class="num">Time</th><th class="num">Plan meter</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
    }).join("");
    // Model answers are untrusted text, so they go in as plain text, never as HTML.
    $("runs").querySelectorAll("pre[data-out]").forEach((pre) => { pre.textContent = view.runs.find((r) => r.id === pre.dataset.out)?.output || ""; });
    $("runs").querySelectorAll("details.setup").forEach((d) => { d.ontoggle = () => { d.open ? openSetups.add(d.dataset.setup) : openSetups.delete(d.dataset.setup); }; });
    $("runs").querySelectorAll("[data-answer]").forEach((b) => { b.onclick = () => { const k = b.dataset.answer; openAnswers.has(k) ? openAnswers.delete(k) : openAnswers.add(k); drawRuns(); }; });
    $("runs").querySelectorAll("[data-score]").forEach((el) => {
      el.onchange = async () => { try { view = await api("/api/score", { sessionId: view.id, runId: el.dataset.score, score: el.value }); drawAll(); } catch (e) { fail(e); } };
    });
  });
}

async function drawUsage() {
  try {
    const u = await api("/api/usage");
    const names = { app_open: "Times opened", run_started: "Tests started", toggle_changed: "Switch changes", export: "Exports", click: "Button clicks", matrix_changed: "Setup list edits" };
    $("usage").innerHTML = `<div class="usage-grid">${Object.entries(names).map(([k, label]) => `<div><div class="v">${u.counts[k] || 0}</div><div class="k">${label}</div></div>`).join("")}</div>
      <p class="status-line">Saved at <code>${esc(u.file)}</code></p>`;
  } catch { /* the log is optional on screen */ }
}

function drawModal() {
  redraw("modal", [S.meterPrompt], () => {
    const p = S.meterPrompt;
    $("modal").hidden = !p;
    if (!p) { $("modal").innerHTML = ""; return; }
    $("modal").innerHTML = `<div class="card"><h2>Plan meter reading</h2>
      <p>${esc(p.text)}</p>
      <p class="hint">In the Claude app, open Settings, then Usage, and type the percent you see.</p>
      <div class="row"><input type="number" id="meter-value" min="0" max="100" step="0.1" class="grow" placeholder="for example 42">
        <button class="btn primary" id="meter-ok" data-track="meter-typed">Save</button>
        <button class="btn" id="meter-skip" data-track="meter-skip">Skip</button></div></div>`;
    $("meter-ok").onclick = () => api("/api/run/meter-input", { value: $("meter-value").value }).then(poll).catch(fail);
    $("meter-skip").onclick = () => api("/api/run/meter-input", { value: null }).then(poll).catch(fail);
    $("meter-value").focus();
  });
}

function drawAll() {
  $("demo-banner").hidden = !(view && view.mode === "demo");
  drawNotice(); drawPills(); drawKey(); drawMatrix(); drawRun(); drawSwitches();
  drawSessionBar(); drawTiles(); drawChart(); drawResults(); drawRuns(); drawModal();
}

let polling = false;
async function poll() {
  if (polling) return;
  polling = true;
  try {
    S = await api("/api/state");
    if (S.running && followActive) viewId = S.activeId;
    if (!viewId && S.sessions.length) viewId = S.sessions[0].id;
    if (viewId && (!view || view.id !== viewId || view.status === "running" || S.activeId === viewId)) {
      view = await api(`/api/session/${viewId}`).catch(() => null);
    }
    drawAll();
  } catch (e) {
    notice = "Lost contact with the tool. Is the black window still open? Start it again and refresh this page.";
    drawNotice();
  } finally { polling = false; }
}

// ---------- chart hover ----------
function showTip(el, x, y) {
  const t = $("tooltip");
  t.innerHTML = tips[Number(el.dataset.tip)] || "";
  t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = `${Math.min(window.innerWidth - w - 8, x + 14)}px`;
  t.style.top = `${Math.min(window.innerHeight - h - 8, y + 14)}px`;
}
document.addEventListener("mousemove", (e) => {
  const row = e.target.closest?.("[data-tip]");
  if (row) showTip(row, e.clientX, e.clientY); else $("tooltip").hidden = true;
});
document.addEventListener("focusin", (e) => {
  const row = e.target.closest?.("[data-tip]");
  if (row) { const b = row.getBoundingClientRect(); showTip(row, b.left + 180, b.top); }
});
document.addEventListener("focusout", () => { $("tooltip").hidden = true; });

// ---------- local-only click log ----------
document.addEventListener("click", (e) => {
  const el = e.target.closest?.("[data-track]");
  if (!el) return;
  api("/api/track", { event: "click", target: el.dataset.track,
    x: Math.round((e.clientX / window.innerWidth) * 1000) / 1000, y: Math.round((e.clientY / window.innerHeight) * 1000) / 1000 }).catch(() => {});
}, true);

$("usage-refresh").onclick = drawUsage;
api("/api/track", { event: "app_open" }).catch(() => {}).then(drawUsage);
poll();
setInterval(poll, 1500);
