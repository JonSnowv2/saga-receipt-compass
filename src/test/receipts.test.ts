import { describe, expect, it } from "vitest";
import { baseStatus, displayState, sortForReview, type Doc, type Flag, type Receipt } from "@/lib/receipts";
import { SAGA_LINE_FIELDS, sagaFileName, sagaXml } from "@/lib/saga";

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
