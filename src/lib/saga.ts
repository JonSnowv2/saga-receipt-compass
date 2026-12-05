import type { Client, Line, Receipt } from "./receipts";

const r2 = (n: number) => n.toFixed(2);
const net = (l: Line) => Number(r2(l.line_total / (1 + l.vat_rate / 100)));
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tag = (name: string, value: string) => `<${name}>${esc(value)}</${name}>`;

/** The fields of one <Linie>, in SAGA order. Prices on receipts include VAT. */
export const SAGA_LINE_FIELDS: [name: string, value: (l: Line, index: number) => string][] = [
  ["LinieNrCrt", (_l, i) => String(i + 1)],
  ["Descriere", (l) => l.description],
  ["UM", () => "buc"],
  ["Cantitate", (l) => String(l.qty)],
  ["Pret", (l) => r2(l.unit_price / (1 + l.vat_rate / 100))],
  ["Valoare", (l) => r2(net(l))],
  ["ProcTVA", (l) => String(l.vat_rate)],
  ["TVA", (l) => r2(l.line_total - net(l))],
  ["Cont", (l) => l.account_code ?? ""],
  ["InformatiiSuplimentare", (l) => (l.deductibility === "half" ? "Deductibil 50%" : "")],
];

export const sagaFileName = (r: Receipt) =>
  `F_${r.supplier_cui ?? ""}_${r.receipt_number ?? ""}_${r.receipt_date ?? ""}.xml`;

export const sagaArchiveName = (cui: string) => `SAGA_${cui}.zip`;

export function sagaXml(r: Receipt, client: Pick<Client, "name" | "cui">): string {
  const date = (r.receipt_date ?? "").split("-").reverse().join(".");
  const lines = r.lines
    .filter((l) => l.verdict !== "personal")
    .map((l, i) => `<Linie>${SAGA_LINE_FIELDS.map(([n, v]) => tag(n, v(l, i))).join("")}</Linie>`)
    .join("");
  const antet = [
    tag("FurnizorNume", r.supplier_name ?? ""),
    tag("FurnizorCIF", r.supplier_cui ?? ""),
    tag("ClientNume", client.name),
    tag("ClientCIF", client.cui),
    tag("FacturaNumar", r.receipt_number ?? ""),
    tag("FacturaData", date),
    tag("FacturaTaxareInversa", "Nu"),
    tag("FacturaTVAIncasare", "Nu"),
    tag("FacturaMoneda", "RON"),
    tag("FacturaInformatiiSuplimentare", "Bon fiscal"),
  ].join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Facturi><Factura><Antet>${antet}</Antet><Detalii><Continut>${lines}</Continut></Detalii></Factura></Facturi>`;
}
