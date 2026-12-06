import { describe, expect, it } from "vitest";
import { baseStatus, displayState, matchesClient, panelCounts, sortForPanel, sortForReview, type Doc, type Flag, type Receipt } from "@/lib/receipts";
import { codeChecks } from "@/lib/checks";
import { SAGA_LINE_FIELDS, sagaArchiveName, sagaFileName, sagaXml } from "@/lib/saga";

const flag = (severity: Flag["severity"], status: Flag["status"] = "open") => ({ severity, status }) as Flag;
const doc = (status: Doc["status"], flags: Flag[] = []) => ({ status, flags });

describe("review order", () => {
  it("sorts Critic, Necesită decizie, Semnalat, OK, then the rest", () => {
    const sorted = sortForReview([
      doc("approved"),
      doc("ok"),
      doc("flagged", [flag("medium")]),
      doc("needs_decision"),
      doc("flagged", [flag("critical")]),
    ]);
    expect(sorted.map(displayState)).toEqual(["critical", "needs_decision", "flagged", "ok", "approved"]);
  });

  it("shows Critic only while a critical flag is open", () => {
    expect(displayState(doc("flagged", [flag("critical", "dismissed")]))).toBe("flagged");
  });

  it("returns a receipt to flagged or ok depending on open flags", () => {
    expect(baseStatus([flag("medium")])).toBe("flagged");
    expect(baseStatus([flag("medium", "dismissed")])).toBe("ok");
  });
});

describe("SAGA export", () => {
  it("names the archive by client without a fixed month", () => {
    expect(sagaArchiveName("RO10000001")).toBe("SAGA_RO10000001.zip");
  });
  const receipt: Receipt = {
    document_id: "d",
    supplier_name: "Dedeman (fictiv)",
    supplier_cui: "RO20000001",
    buyer_cui: "RO10000001",
    receipt_number: "1001",
    receipt_date: "2026-12-02",
    total: 335,
    is_fiscal_receipt: true,
    human_edited_fields: [],
    lines: [
      { line_no: 1, description: "CIMENT 40KG", qty: 10, unit_price: 32, vat_rate: 21, line_total: 320, verdict: "business", deductibility: "half", account_code: "3021" },
      { line_no: 2, description: "SANDWICH PUI", qty: 1, unit_price: 15, vat_rate: 11, line_total: 15, verdict: "personal" },
    ],
  };
  const xml = sagaXml(receipt, { name: "Construcții Nord SRL (fictiv)", cui: "RO10000001" });

  it("names the file F_<supplier_cui>_<receipt_number>_<YYYY-MM-DD>.xml", () => {
    expect(sagaFileName(receipt)).toBe("F_RO20000001_1001_2026-12-02.xml");
  });

  it("writes the client CUI and the date as DD.MM.YYYY", () => {
    expect(xml).toContain("<ClientCIF>RO10000001</ClientCIF>");
    expect(xml).toContain("<FacturaData>02.12.2026</FacturaData>");
  });

  it("leaves personal lines out", () => {
    expect(xml.match(/<Linie>/g)).toHaveLength(1);
    expect(xml).not.toContain("SANDWICH");
  });

  it("writes prices without VAT and marks half deductibility", () => {
    expect(xml).toContain("<Pret>26.45</Pret><Valoare>264.46</Valoare><ProcTVA>21</ProcTVA><TVA>55.54</TVA><Cont>3021</Cont><InformatiiSuplimentare>Deductibil 50%</InformatiiSuplimentare>");
  });

  it("keeps the Linie fields in SAGA order", () => {
    expect(SAGA_LINE_FIELDS.map(([n]) => n)).toEqual(["LinieNrCrt", "Descriere", "UM", "Cantitate", "Pret", "Valoare", "ProcTVA", "TVA", "Cont", "InformatiiSuplimentare"]);
  });
});

describe("code checks", () => {
  const receipt: Receipt = {
    document_id: "d",
    supplier_name: "Brico Depot (fictiv)",
    supplier_cui: "RO20000007",
    buyer_cui: "RO10000001",
    receipt_number: "7001",
    receipt_date: "2026-12-03",
    total: 1250,
    is_fiscal_receipt: true,
    human_edited_fields: [],
    lines: [],
  };
  const ctx = { clientCui: "RO10000001", invoices: [], earlier: [] };
  const invoice = { supplier_cui: "RO20000007", number: "BD-1001", issue_date: "2026-12-03", total: 1250 };
  const codes = (r: Receipt, c: Parameters<typeof codeChecks>[1]) => codeChecks(r, c).map((f) => f.code);

  it("passes a receipt with the client's CUI, no matching invoice and no earlier copy", () => {
    expect(codeChecks(receipt, ctx)).toEqual([]);
  });

  it("C1: flags a missing or different buyer CUI as critical", () => {
    expect(codeChecks({ ...receipt, buyer_cui: null }, ctx)).toEqual([
      { code: "C1", severity: "critical", explanation: "TVA nedeductibil fără CUI-ul firmei pe bon.", suggested_action: "Cere bon sau factură cu CUI." },
    ]);
    expect(codes({ ...receipt, buyer_cui: "RO10000002" }, ctx)).toEqual(["C1"]);
    // A photo read with a zero instead of the letter O is still the same CUI.
    expect(codes({ ...receipt, buyer_cui: ctx.clientCui.replace(/^RO/, "R0") }, ctx)).not.toContain("C1");
  });

  it("C2: flags an invoice from the same supplier within 2 days and 1% of the total", () => {
    const flags = codeChecks({ ...receipt, receipt_date: "2026-12-05", total: 1260 }, { ...ctx, invoices: [invoice] });
    expect(flags.map((f) => [f.code, f.explanation, f.suggested_action])).toEqual([
      ["C2", "Achiziția apare și pe factura BD-1001.", "Înregistrează doar factura."],
    ]);
  });

  it("C2: ignores an invoice 3 days away, more than 1% off, or from another supplier", () => {
    expect(codes({ ...receipt, receipt_date: "2026-12-06" }, { ...ctx, invoices: [invoice] })).toEqual([]);
    expect(codes({ ...receipt, total: 1270 }, { ...ctx, invoices: [invoice] })).toEqual([]);
    expect(codes({ ...receipt, supplier_cui: "RO20000001" }, { ...ctx, invoices: [invoice] })).toEqual([]);
  });

  it("C3: flags a receipt whose supplier, number and date match an earlier upload", () => {
    const earlier = [{ supplier_cui: "RO20000007", receipt_number: "7001", receipt_date: "2026-12-03" }];
    const flags = codeChecks(receipt, { ...ctx, earlier });
    expect(flags.map((f) => [f.code, f.explanation, f.suggested_action])).toEqual([
      ["C3", "Bon încărcat de două ori.", "Șterge duplicatul."],
    ]);
    expect(codes({ ...receipt, receipt_number: "7002" }, { ...ctx, earlier })).toEqual([]);
  });
});

describe("Panou", () => {
  const counts = (critical: number, needs_decision: number) => ({
    counts: { processing: 0, needs_decision, flagged: 0, critical, approved: 0, exported: 0 },
  });

  it("sorts clients by Critice descending, then Necesită decizie descending", () => {
    const sorted = sortForPanel([counts(0, 5), counts(2, 0), counts(2, 3), counts(0, 1)]);
    expect(sorted.map((r) => [r.counts.critical, r.counts.needs_decision])).toEqual([[2, 3], [2, 0], [0, 5], [0, 1]]);
  });

  it("counts each receipt once, under the state its chip shows", () => {
    expect(
      panelCounts([doc("flagged", [flag("critical")]), doc("flagged", [flag("medium")]), doc("needs_decision"), doc("approved"), doc("ok")]),
    ).toEqual({ processing: 0, needs_decision: 1, flagged: 1, critical: 1, approved: 1, exported: 0 });
  });

  it("finds a client by part of its name or CUI", () => {
    const c = { name: "Construcții Nord SRL (fictiv)", cui: "RO10000001" };
    expect([matchesClient(c, "nord"), matchesClient(c, "0001"), matchesClient(c, "pixel"), matchesClient(c, "")]).toEqual([true, true, false, true]);
  });
});

describe("reader output", () => {
  it('corrects a CUI read as "R0…" to "RO…" before it is saved', async () => {
    const { ReaderOutput } = await import("@/lib/agents/schemas");
    const out = ReaderOutput.parse({
      supplier_name: "OMV (fictiv)", supplier_cui: "R020000002", buyer_cui: "R010000001", receipt_number: "2001",
      receipt_date: "2026-12-04", is_fiscal_receipt: true, lines: [], total: 495,
    });
    expect([out.supplier_cui, out.buyer_cui]).toEqual(["RO20000002", "RO10000001"]);
  });
});
