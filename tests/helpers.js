// Stand-in servers for the tests. They run on this computer and speak just
// enough of each maker's API for the tool to talk to. No real model is called.
import http from "node:http";

function sse(res, events) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const e of events) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  res.end();
}
export function fakeClaudeApi({ answer }) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const body = JSON.parse(raw);
      seen.push(body);
      if (body.model === "no-such-model") {
        res.writeHead(404, { "content-type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "model: no-such-model" } }));
      }
      if (body.model === "old-model" && body.output_config) {
        res.writeHead(400, { "content-type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "this model does not support the effort parameter" } }));
      }
      const usage = { input_tokens: 2100, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
      sse(res, [
        { type: "message_start", message: { id: "msg_test", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage } },
        { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: answer } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1800, output_tokens_details: { thinking_tokens: 900 } } },
        { type: "message_stop" },
      ]);
    });
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, seen, url: `http://127.0.0.1:${srv.address().port}` })));
}

// A stand-in for Google's Gemini API (generateContent). The behaviour depends
// on the model name so each case the tool must handle can be exercised.
export function fakeGeminiApi({ answer, key = "g-test-key" }) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const reply = (status, obj) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
      const m = req.url.match(/^\/v1beta\/models\/([^:]+):generateContent$/);
      if (req.method !== "POST" || !m) return reply(404, { error: { code: 404, message: "unknown path", status: "NOT_FOUND" } });
      const model = decodeURIComponent(m[1]);
      const body = JSON.parse(raw);
      seen.push({ model, key: req.headers["x-goog-api-key"], body });
      // Copied from the live API's reply to a bad key (2026-11-30): HTTP 400 with a reason code.
      if (req.headers["x-goog-api-key"] !== key) return reply(400, { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "API_KEY_INVALID", domain: "googleapis.com" }] } });
      const level = body.generationConfig?.thinkingConfig?.thinkingLevel;
      // Copied from the live API's busy reply (2026-12-02). gemini-busy is busy twice, then answers.
      const busy = { error: { code: 503, message: "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.", status: "UNAVAILABLE" } };
      // Copied from the live API (2026-12-02): a model with no free quota on a key without billing.
      if (model === "gemini-paid") return reply(429, { error: { code: 429, message: "You exceeded your current quota, please check your plan and billing details.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-paid", status: "RESOURCE_EXHAUSTED" } });
      if (model === "gemini-down") return reply(503, busy);
      if (model === "gemini-busy" && seen.filter((x) => x.model === model).length <= 2) return reply(503, busy);
      if (model === "gemini-busy") return reply(200, { candidates: [{ content: { parts: [{ text: answer }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 } });
      if (model === "gemini-nope") return reply(404, { error: { code: 404, message: "models/gemini-nope is not found", status: "NOT_FOUND" } });
      if (model === "gemini-3.8-flash" && level === "minimal") return reply(400, { error: { code: 400, message: "thinking level minimal is not supported by this model", status: "INVALID_ARGUMENT" } });
      if (model === "gemini-broken") return reply(400, { error: { code: 400, message: "request is malformed", status: "INVALID_ARGUMENT" } });
      if (model === "gemini-blocked") return reply(200, { promptFeedback: { blockReason: "SAFETY" }, usageMetadata: { promptTokenCount: 1500, totalTokenCount: 1500 } });
      const parts = [{ text: "private reasoning", thought: true }, { text: answer }];
      const out = (usageMetadata, finishReason = "STOP") => reply(200, { candidates: [{ content: { role: "model", parts }, finishReason }], usageMetadata, modelVersion: model });
      if (model === "gemini-incl") return out({ promptTokenCount: 1000, candidatesTokenCount: 900, thoughtsTokenCount: 600, totalTokenCount: 1900 });
      if (model === "gemini-cut") return out({ promptTokenCount: 1500, candidatesTokenCount: 200, thoughtsTokenCount: 5000, totalTokenCount: 6700 }, "MAX_TOKENS");
      if (model === "gemini-3.8-flash") return out({ promptTokenCount: 1500, cachedContentTokenCount: 1024, candidatesTokenCount: 400, thoughtsTokenCount: 300, totalTokenCount: 2200 });
      return out({ promptTokenCount: 1500, candidatesTokenCount: 400, thoughtsTokenCount: 1200, totalTokenCount: 3100 });
    });
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, seen, url: `http://127.0.0.1:${srv.address().port}` })));
}
