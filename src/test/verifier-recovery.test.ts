import { afterEach, expect, it, vi } from "vitest";

const { agentDatabase, groqJson } = vi.hoisted(() => ({ agentDatabase: vi.fn(), groqJson: vi.fn() }));
vi.mock("@/lib/agents/database.server", () => ({ agentDatabase }));
vi.mock("@/lib/agents/groq.server", () => ({ groqJson, TEXT_MODEL: "openai/gpt-oss-120b" }));
import { runVerifier } from "@/lib/agents/verifier.server";

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

it("preserves a reviewed receipt when learning triggers an invalid AI rejudgement", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const updates: { table: string; patch: unknown }[] = [];
  const sourceId = "00000000-0000-4000-8000-000000000001";
  const otherId = "00000000-0000-4000-8000-000000000002";
  agentDatabase.mockResolvedValue({ from: (table: string) => {
    let id = sourceId;
    const query = {
      select: () => query, insert: () => query,
      update: (patch: unknown) => { updates.push({ table, patch }); return query; },
      eq: (key: string, value: string) => { if (key === "id") id = value; return query; },
      neq: () => query, in: () => query, order: () => query, limit: () => query,
      single: async () => ({ error: null, data: table === "flags" ? { document_id: sourceId }
        : table === "clients" ? { id: "client", client_profile: "Profil", name: "Client", caen_code: "4120", caen_label: "Construcții" }
        : { id, client_id: "client", status: "flagged", flags: [], receipt_data: {
          supplier_name: "Profi", receipt_date: "2026-12-11", lines: [{ line_no: 1, description: "PIZZA" }],
        } } }),
      then: (resolve: (result: { data: unknown; error: null }) => unknown) =>
        Promise.resolve(resolve({ data: table === "documents" ? [{ id: otherId }] : null, error: null })),
    };
    return query;
  } });
  groqJson.mockResolvedValueOnce({ profile: "Profil actualizat" }).mockResolvedValueOnce({ lines: [] });
  const events: unknown[] = [];
  await runVerifier({ threadId: "thread", runId: "run", forwardedProps: {
    mode: "learn", flag_id: sourceId, note: "Mese pentru muncitori", demo_mode: true,
  } }, "http://localhost:8080", (event) => events.push(event));
  // One profile call, then the judgement and its single retry.
  expect(groqJson).toHaveBeenCalledTimes(3);
  expect(updates.filter((u) => u.table === "documents")).toEqual([]);
  expect(updates.filter((u) => u.table === "receipt_data")).toEqual([]);
  expect(events).toContainEqual(expect.objectContaining({ type: "RUN_FINISHED" }));
});

it("finishes the run and keeps the receipt when the note cannot be learned", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const updates: string[] = [];
  agentDatabase.mockResolvedValue({ from: (table: string) => {
    const query = {
      select: () => query, update: () => { updates.push(table); return query; }, eq: () => query,
      single: async () => ({ error: null, data: table === "flags" ? { document_id: "d" }
        : table === "clients" ? { id: "client", client_profile: "Profil" }
        : { id: "d", client_id: "client", status: "flagged", flags: [], receipt_data: null } }),
    };
    return query;
  } });
  groqJson.mockRejectedValue(new Error("Groq answered 429"));
  const events: unknown[] = [];
  await runVerifier({ threadId: "thread", runId: "run", forwardedProps: {
    mode: "learn", flag_id: "00000000-0000-4000-8000-000000000001", note: "o notă", demo_mode: true,
  } }, "http://localhost:8080", (event) => events.push(event));
  expect(updates).toEqual([]);
  expect(events).toContainEqual(expect.objectContaining({ type: "RUN_FINISHED" }));
  expect(events).not.toContainEqual(expect.objectContaining({ type: "RUN_ERROR" }));
});
