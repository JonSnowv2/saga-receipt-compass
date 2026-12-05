import { describe, expect, it } from "vitest";
import { finalCard, matchClients, type A2uiMessage } from "@/lib/a2ui";
import type { Doc, Flag } from "@/lib/receipts";

const clients = [{ name: "Construcții Nord SRL (fictiv)" }, { name: "Pixel Studio SRL (fictiv)" }];

describe("chat client match", () => {
  it("finds a client by part of the name, ignoring case", () => {
    expect(matchClients(clients, "construcții nord")).toEqual([clients[0]]);
  });
  it("finds none or several when the name is missing or ambiguous, so the chat asks which client", () => {
    expect(matchClients(clients, null)).toHaveLength(0);
    expect(matchClients(clients, "Altă Firmă")).toHaveLength(0);
    expect(matchClients(clients, "srl")).toHaveLength(2);
  });
});

const doc = (id: string, status: Doc["status"], severity?: Flag["severity"]): Doc => ({
  id,
  client_id: "c1",
  file_path: "",
  demo_key: null,
  status,
  created_at: "",
  receipt_data: null,
  flags: severity ? [{ severity, status: "open" } as Flag] : [],
});

describe("final approval card", () => {
  const messages = finalCard("final-1", { id: "c1" }, [
    doc("ok1", "ok"),
    doc("medium1", "flagged", "medium"),
    doc("critical1", "flagged", "critical"),
    doc("approved1", "approved"),
    doc("pending1", "needs_decision"),
  ]);
  const part = <K extends string>(key: K) =>
    (messages.find((m) => key in m) as Extract<A2uiMessage, Record<K, unknown>> | undefined)?.[key];

  it("is sent as surfaceUpdate, dataModelUpdate, beginRendering", () => {
    expect(messages.map((m) => Object.keys(m)[0])).toEqual(["surfaceUpdate", "dataModelUpdate", "beginRendering"]);
  });

  it("asks to approve the receipts without critical flags and leaves the critical ones unticked", () => {
    const components = part("surfaceUpdate")?.components ?? [];
    const texts = components.map((c) => (c.component["Text"]?.["text"] as { literalString: string } | undefined)?.literalString);
    expect(texts).toContain("Aprob 2 bonuri OK și export SAGA?");
    expect(part("dataModelUpdate")?.contents).toEqual([{ key: "selected", valueMap: [{ key: "critical1", valueBoolean: false }] }]);
    const action = components.find((c) => c.component["Button"])?.component["Button"]?.["action"];
    expect(action).toEqual({
      name: "approve_export",
      context: [
        { key: "client_id", value: { literalString: "c1" } },
        { key: "ok1", value: { literalBoolean: true } },
        { key: "medium1", value: { literalBoolean: true } },
        { key: "critical1", value: { path: "/selected/critical1" } },
      ],
    });
  });
});
