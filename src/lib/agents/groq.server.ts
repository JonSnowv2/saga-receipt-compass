import { z } from "zod";

export const VISION_MODEL = "qwen/qwen3.8-27b";
export const TEXT_MODEL = "openai/gpt-oss-120b";
/** Only for understanding a chat message (intent + short reply). The Groq account has no llama-3.1-8b-instant. */
export const CHAT_MODEL = "openai/gpt-oss-20b";

const MAX_RETRIES = 8;

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type GroqMessage = { role: "system" | "user"; content: string | Part[] };

const Completion = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) });

/** One Groq chat completion that must answer with a JSON object. The key never leaves the server. */
/** onWait is called once if the per-minute limit makes the call wait. */
export async function groqJson(
  model: string,
  messages: GroqMessage[],
  onWait?: () => void,
  options: { maxRetries?: number; timeoutMs?: number; schema?: z.ZodType } = {},
): Promise<unknown> {
  const key = process.env["GROQ_API_KEY"];
  if (!key) throw new Error("GROQ_API_KEY is missing. Set it in .env.local and restart the dev command for local use.");
  const send = () =>
    fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      ...(options.timeoutMs ? { signal: AbortSignal.timeout(options.timeoutMs) } : {}),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: options.schema
          ? { type: "json_schema", json_schema: { name: "receipt_result", strict: true, schema: z.toJSONSchema(options.schema) } }
          : { type: "json_object" },
        // Less thinking, faster answers; only the gpt-oss models take this setting.
        ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
        messages,
      }),
    });
  let res = await send();
  // The account's per-minute limit is easy to reach in a run of several receipts: wait as told and try again.
  for (let attempt = 0; res.status === 429 && attempt < (options.maxRetries ?? MAX_RETRIES); attempt++) {
    if (attempt === 0) onWait?.();
    const seconds = Math.min(Number(res.headers.get("retry-after")) || 5, 30) + 1;
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    res = await send();
  }
  if (!res.ok) throw new Error(`Groq ${model} answered ${res.status}: ${await res.text()}`);
  const content = Completion.parse(await res.json()).choices[0]?.message.content ?? "";
  return JSON.parse(content);
}
