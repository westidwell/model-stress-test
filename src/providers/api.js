// API mode. Sends the task to the Claude API with the official Anthropic SDK and
// reads the exact token counts off the response.
import Anthropic from "@anthropic-ai/sdk";

// Note: no automatic fallback to another model. If a model declines or fails,
// the run is recorded as failed. Quietly answering with a different model would
// make the comparison meaningless.

function describeError(error) {
  if (error instanceof Anthropic.AuthenticationError) return "The API key was rejected. Check the key and paste it again.";
  if (error instanceof Anthropic.PermissionDeniedError) return "This API key is not allowed to use that model.";
  if (error instanceof Anthropic.NotFoundError) return "The API does not know that model name.";
  if (error instanceof Anthropic.RateLimitError) return "Rate limited by the API. Wait a minute and run again.";
  if (error instanceof Anthropic.APIUserAbortError) return "Stopped.";
  if (error instanceof Anthropic.APIConnectionError) return "Could not reach the API. Check the internet connection.";
  if (error instanceof Anthropic.APIError) return `API error ${error.status ?? ""}: ${error.message}`.trim();
  return String(error?.message || error);
}

export async function runApi({ apiKey, baseURL, model, effort, prompt, signal }) {
  const client = new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}) });
  const base = { model, max_tokens: 64000, messages: [{ role: "user", content: prompt }] };
  let thinkingTokens = null;
  const send = async (withEffort) => {
    const stream = client.messages.stream(withEffort ? { ...base, output_config: { effort } } : base, { signal });
    // The thinking-token breakdown arrives in the closing usage update, so read it as it streams by.
    for await (const event of stream) {
      if (event.type === "message_delta") thinkingTokens = event.usage?.output_tokens_details?.thinking_tokens ?? thinkingTokens;
    }
    return stream.finalMessage();
  };

  let message;
  let effortApplied = true;
  let effortNote = null;
  try {
    message = await send(true);
  } catch (error) {
    if (!(error instanceof Anthropic.BadRequestError)) return { status: "error", error: describeError(error) };
    // The API said the request was not acceptable. The usual cause is a model
    // that does not take an effort setting. Try once more without it. If that
    // works, effort was the problem; if it fails too, report the real error.
    try {
      message = await send(false);
      effortApplied = false;
      effortNote = "effort not supported: ran at the model's default";
    } catch (second) {
      return { status: "error", error: describeError(second) };
    }
  }

  const u = message.usage || {};
  const output = (message.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  let status = "ok";
  if (message.stop_reason === "refusal") status = "refused";
  else if (message.stop_reason === "max_tokens") status = "truncated";
  return {
    status,
    output,
    stopReason: message.stop_reason,
    effortApplied,
    effortNote,
    servedModel: message.model,
    usage: {
      input_tokens: u.input_tokens || 0,
      output_tokens: u.output_tokens || 0, // includes thinking tokens
      cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
      cache_creation_1h_input_tokens: u.cache_creation?.ephemeral_1h_input_tokens || 0,
      cache_read_input_tokens: u.cache_read_input_tokens || 0,
      thinking_tokens: thinkingTokens ?? u.output_tokens_details?.thinking_tokens ?? null,
    },
  };
}
