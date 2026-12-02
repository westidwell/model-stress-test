// API mode for Gemini models. Sends the task to Google's Gemini API over plain
// HTTPS (no extra library) and reads the exact token counts off the response.
//
// From Google's docs (ai.google.dev, checked 2026-11-30):
//   POST {base}/v1beta/models/{model}:generateContent   header: x-goog-api-key
//   thinking is set with generationConfig.thinkingConfig.thinkingLevel
//   usageMetadata reports the answer (candidatesTokenCount) and the thinking
//   (thoughtsTokenCount) separately; both are billed at the output price.
//
// As with Claude, there is no fallback to another model. A failed or declined
// run is recorded as failed.
//
// Busy-server replies (429, 500, 503) are tried again up to two more times
// after a short wait, the same as the Claude library does for Claude rows.
// Seen on the live API (2026-12-02): 503 "This model is currently experiencing
// high demand" on several runs in a row. The retry is noted on the run.

import http from "node:http";
import https from "node:https";

const DEFAULT_BASE = "https://generativelanguage.googleapis.com";
// A long thinking run can take more than five minutes before Google sends
// its first byte. Node's built-in fetch gives up at exactly 300 seconds
// (seen live 2026-12-02: three high-thinking runs cut off at 301 s), so the
// call is made with Node's own https module and a 20-minute limit instead.
const CALL_LIMIT_MS = 20 * 60 * 1000;

function post(url, headers, body, signal) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = (u.protocol === "http:" ? http : https).request(u, { method: "POST", headers: { ...headers, "content-length": Buffer.byteLength(body) }, signal }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.setTimeout(CALL_LIMIT_MS, () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    req.end(body);
  });
}
// Reasons the API gives when it stops because it will not answer.
const DECLINED = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"]);

const noFreeQuota = (message) => /free_tier[\w]*,\s*limit:\s*0\b/.test(String(message));

function describe(status, message, reason) {
  // Seen on the live API (2026-11-30): a bad key comes back as HTTP 400 with the
  // reason code API_KEY_INVALID, not as 401 or 403.
  if (reason === "API_KEY_INVALID") return "The Gemini API key was rejected. Check the key and paste it again.";
  if (status === 400) return `The Gemini API did not accept the request: ${message}`;
  if (status === 401 || status === 403) return "The Gemini API key was rejected, or it is not allowed to use that model. Check the key and paste it again.";
  // Seen live (2026-12-02): a model still listed by the API can answer 404
  // "no longer available to new users", with the replacement in the message.
  if (status === 404) return `The Gemini API does not know that model name, or it is closed to this key. Google says: ${message}`.trim();
  // Seen live (2026-12-02): a model with no free quota answers 429 with
  // "generate_content_free_tier_requests, limit: 0". Waiting will not help.
  if (status === 429 && noFreeQuota(message)) return "This model has no free quota on this key. Turn on billing for the key in Google AI Studio to run it.";
  if (status === 429) return "Rate limited by the Gemini API, or the key's quota is used up. Wait a minute and run again.";
  return `Gemini API error ${status}: ${message}`.trim();
}

const BUSY = new Set([429, 500, 503]);
const DEFAULT_WAITS_MS = [10_000, 30_000];
const sleep = (ms, signal) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener?.("abort", () => { clearTimeout(t); resolve(); }, { once: true });
});

export async function runGemini({ apiKey, baseURL, model, effort, prompt, signal, retryWaitsMs = DEFAULT_WAITS_MS }) {
  const name = String(model).replace(/^models\//, "");
  const url = `${(baseURL || DEFAULT_BASE).replace(/\/$/, "")}/v1beta/models/${encodeURIComponent(name)}:generateContent`;
  // Sampling settings and an output limit are left out on purpose: Google's
  // guidance for its current models is not to send them.
  const base = { contents: [{ parts: [{ text: prompt }] }] };

  let retries = 0;
  const sendOnce = async (withEffort) => {
    const body = withEffort ? { ...base, generationConfig: { thinkingConfig: { thinkingLevel: effort } } } : base;
    let res;
    try {
      res = await post(url, { "content-type": "application/json", "x-goog-api-key": apiKey }, JSON.stringify(body), signal);
    } catch (e) {
      if (signal?.aborted) return { fail: "Stopped." };
      return { fail: "Could not reach the Gemini API. Check the internet connection." };
    }
    const text = res.text;
    let data = null;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) {
      // Google puts a short machine-readable reason code in the error details.
      const reason = (data?.error?.details || []).find((d) => typeof d?.reason === "string")?.reason || null;
      const message = data?.error?.message || text.slice(0, 200);
      return { httpStatus: res.status, reason, noFreeQuota: res.status === 429 && noFreeQuota(message), fail: describe(res.status, message, reason) };
    }
    if (!data) return { fail: "The Gemini API sent back something that could not be read." };
    return { data };
  };
  const send = async (withEffort) => {
    let r = await sendOnce(withEffort);
    for (const wait of retryWaitsMs) {
      if (!BUSY.has(r.httpStatus) || r.noFreeQuota || signal?.aborted) break;
      await sleep(wait, signal);
      if (signal?.aborted) return { fail: "Stopped." };
      retries += 1;
      r = await sendOnce(withEffort);
    }
    return r;
  };

  let effortApplied = true;
  let effortNote = null;
  let r = await send(true);
  if (r.httpStatus === 400 && r.reason !== "API_KEY_INVALID") {
    // Not accepted. The usual cause is a thinking level this model does not
    // have. Try once without it. If that works, the level was the problem.
    const second = await send(false);
    if (second.fail) return { status: "error", error: second.httpStatus === 400 ? r.fail : second.fail };
    r = second;
    effortApplied = false;
    effortNote = "effort not supported: ran at the model's default";
  }
  const retryNote = retries ? `server was busy; tried again ${retries} time${retries > 1 ? "s" : ""}` : null;
  if (r.fail) return { status: "error", error: retries ? `${r.fail} (Tried ${retries + 1} times.)` : r.fail };

  const data = r.data;
  const cand = data.candidates?.[0];
  const output = (cand?.content?.parts || []).filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
  const reason = cand?.finishReason || data.promptFeedback?.blockReason || null;
  let status = "ok";
  if (!cand || DECLINED.has(reason)) status = "refused";
  else if (reason === "MAX_TOKENS") status = "truncated";

  const u = data.usageMetadata;
  let usage = null;
  let usageNote = null;
  if (u) {
    const promptAll = u.promptTokenCount || 0;
    const cached = Math.min(u.cachedContentTokenCount || 0, promptAll);
    const answer = u.candidatesTokenCount || 0;
    const thoughts = u.thoughtsTokenCount || 0;
    let billedOut = answer + thoughts;
    // Self-check against the API's own total. Google documents the answer and
    // thinking counts as separate. If the total only adds up when the answer
    // count already contains the thinking, believe the total and do not add twice.
    const tools = u.toolUsePromptTokenCount || 0;
    if (thoughts > 0 && typeof u.totalTokenCount === "number"
      && u.totalTokenCount !== promptAll + tools + answer + thoughts && u.totalTokenCount === promptAll + tools + answer) {
      billedOut = answer;
      usageNote = "the API's answer count already included thinking";
    }
    usage = {
      input_tokens: promptAll - cached,
      output_tokens: billedOut, // answer plus thinking, both billed as output
      cache_creation_input_tokens: 0, cache_creation_1h_input_tokens: 0,
      cache_read_input_tokens: cached, // Google may cache a repeated prompt by itself; that part is billed at the cache price
      thinking_tokens: thoughts,
    };
  }
  return {
    status, output, stopReason: reason, effortApplied,
    effortNote: [effortNote, usageNote, retryNote].filter(Boolean).join("; ") || null,
    servedModel: data.modelVersion || null,
    ...(usage ? { usage } : {}),
  };
}
