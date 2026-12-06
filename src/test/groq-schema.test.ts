import { afterEach, expect, it, vi } from "vitest";
import { groqJson, TEXT_MODEL } from "@/lib/agents/groq.server";
import { JudgeOutput } from "@/lib/agents/schemas";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("requires schema-constrained receipt judgements without changing the model or low reasoning", async () => {
  vi.stubEnv("GROQ_API_KEY", "test-key");
  const output = { lines: [], flags: [], confidence: 0.9, question: null };
  const send = vi.fn().mockResolvedValue(Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] }));
  vi.stubGlobal("fetch", send);
  expect(await groqJson(TEXT_MODEL, [], undefined, { schema: JudgeOutput })).toEqual(output);
  const call = send.mock.calls[0];
  if (!call) throw new Error("Missing Groq request");
  const body = JSON.parse(call[1].body);
  expect(body.model).toBe("openai/gpt-oss-120b");
  expect(body.reasoning_effort).toBe("low");
  expect(body.response_format.type).toBe("json_schema");
  expect(body.response_format.json_schema.strict).toBe(true);
  expect(body.response_format.json_schema.schema.additionalProperties).toBe(false);
  expect(body.response_format.json_schema.schema.required).toEqual(["lines", "flags", "confidence", "question"]);
});