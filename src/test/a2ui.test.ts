import { describe, expect, it } from "vitest";
import { finalCard, flagCard, flagChoices, flagsToResolve, matchClients, pickClient, summaryCard, type A2uiMessage } from "@/lib/a2ui";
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

describe("chat current client", () => {
  const known = [{ id: "c1", name: "Construcții Nord SRL (fictiv)" }, { id: "c2", name: "Pixel Studio SRL (fictiv)" }];
  it("uses the named client, and keeps the current one when no client is named", () => {
    expect(pickClient(known, "pixel", "c1")?.id).toBe("c2");
    expect(pickClient(known, null, "c1")?.id).toBe("c1");
  });
  it("has no client, so the chat asks, only when none was named yet", () => {
    expect(pickClient(known, null)).toBeUndefined();
  });
});

const doc = (id: string, status: Doc["status"], severity?: Flag["severity"], code = "A1"): Doc => ({
  id,
  client_id: "c1",
  file_path: "",
  demo_key: null,
  status,
  created_at: "",
  receipt_data: null,
  flags: severity ? [{ id: `${id}-${code}`, code, severity, status: "open", explanation: "E", suggested_action: "S" } as Flag] : [],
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

describe("critical flag cards", () => {
  it("offers the buttons the accountant asked for, by flag code", () => {
    const titles = (code: string) => flagChoices(code).map(([, title]) => title);
    expect(titles("C1")).toEqual(["Respinge bonul", "Aprobă oricum", "Ignoră (cu notă)"]);
    expect(titles("C2")).toEqual(["Respinge bonul (păstrez factura)", "Ignoră (cu notă)"]);
    expect(titles("C3")).toEqual(["Șterge duplicatul", "Ignoră (cu notă)"]);
  });

  it("goes through the open critical flags of receipts still under review, one by one", () => {
    const docs = [
      doc("a", "flagged", "critical", "C1"),
      doc("b", "flagged", "medium", "A3"),
      doc("c", "rejected", "critical", "C2"),
      doc("d", "flagged", "critical", "C3"),
    ];
    expect(flagsToResolve(docs).map((x) => x.flag.id)).toEqual(["a-C1", "d-C3"]);
  });

  it("goes through every open flag when asked for the rest: critical ones first, then the others", () => {
    const docs = [doc("b", "flagged", "medium", "A3"), doc("a", "flagged", "critical", "C1"), doc("c", "rejected", "medium", "A2")];
    expect(flagsToResolve(docs, true).map((x) => x.flag.id)).toEqual(["a-C1", "b-A3"]);
    expect(flagChoices("A3", "medium").map(([, title]) => title)).toEqual(["Ignoră (cu notă)", "Respinge bonul"]);
  });

  it("offers the next step on the summary: what is left, then approval and export", () => {
    const intent = (docs: Parameters<typeof summaryCard>[2]) => JSON.stringify(summaryCard("s", { id: "c1", name: "X" }, docs)).match(/"literalString":"(resolve_all|full)"/)?.[1];
    expect(intent([doc("b", "flagged", "medium", "A3")])).toBe("resolve_all");
    expect(intent([doc("n", "needs_decision")])).toBe("resolve_all");
    expect(intent([doc("ok1", "ok")])).toBe("full");
    expect(intent([doc("e", "exported")])).toBeUndefined();
  });

  it("asks for confirmation only before deleting the duplicate", () => {
    const d = doc("d", "flagged", "critical", "C3");
    const [first] = flagCard("flag-1", d, d.flags[0]!);
    const buttons = (first && "surfaceUpdate" in first ? first.surfaceUpdate.components : []).map((c) => c.component["Button"]);
    expect(buttons.filter((b) => b !== undefined).map((b) => b["confirm"])).toEqual([{ literalString: "Ștergerea nu poate fi anulată" }, undefined]);
  });
});

describe("final card duplicate", () => {
  it('marks the receipt uploaded twice with "(duplicat)"', () => {
    const json = JSON.stringify(finalCard("final-2", { id: "c1" }, [doc("ok1", "ok"), doc("dup", "flagged", "critical", "C3")]));
    expect(json.match(/\(duplicat\)/g)).toHaveLength(1);
  });
});
