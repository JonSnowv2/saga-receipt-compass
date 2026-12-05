// Demo receipts, in upload order (R10 repeats R01 and must be created after it).
export type DemoLine = [description: string, qty: number, price: number, vat: 21 | 11];
export type DemoReceipt = {
  key: string;
  clientCui: string;
  supplier: string;
  supplierCui: string;
  nr: string;
  date: string;
  buyerCui: string | null;
  lines: DemoLine[];
};

const CN = "RO10000001";
const PS = "RO10000002";
const DEDEMAN = { supplier: "Dedeman (fictiv)", supplierCui: "RO20000001" };
const PROFI = { supplier: "Profi (fictiv)", supplierCui: "RO20000008" };
const CIMENT: DemoLine[] = [["CIMENT 40KG", 10, 32.0, 21]];

export const DEMO_RECEIPTS: DemoReceipt[] = [
  { key: "R01", clientCui: CN, ...DEDEMAN, nr: "1001", date: "2026-12-02", buyerCui: CN, lines: CIMENT },
  { key: "R02", clientCui: PS, ...DEDEMAN, nr: "1002", date: "2026-12-02", buyerCui: PS, lines: CIMENT },
  {
    key: "R03", clientCui: CN, supplier: "OMV (fictiv)", supplierCui: "RO20000002", nr: "2001", date: "2026-12-04", buyerCui: CN,
    lines: [["MOTORINA", 60, 7.5, 21], ["SPALATORIE AUTO", 1, 30.0, 21], ["SANDWICH PUI", 1, 15.0, 11]],
  },
  {
    key: "R04", clientCui: PS, supplier: "Kaufland (fictiv)", supplierCui: "RO20000003", nr: "3001", date: "2026-12-06", buyerCui: PS,
    lines: [["CAFEA BOABE", 1, 89.99, 11], ["APA 6X2L", 1, 17.99, 11], ["VIN ROSU", 2, 39.99, 21], ["CHIPSURI", 2, 8.99, 11], ["DETERGENT VASE", 1, 14.99, 21]],
  },
  { key: "R08", clientCui: CN, supplier: "Lidl (fictiv)", supplierCui: "RO20000006", nr: "6001", date: "2026-12-10", buyerCui: null, lines: [["MANUSI LUCRU", 5, 12.0, 21]] },
  { key: "R09", clientCui: CN, supplier: "Brico Depot (fictiv)", supplierCui: "RO20000007", nr: "7001", date: "2026-12-03", buyerCui: CN, lines: [["ADEZIV GRESIE", 25, 50.0, 21]] },
  { key: "R10", clientCui: CN, ...DEDEMAN, nr: "1001", date: "2026-12-02", buyerCui: CN, lines: CIMENT },
  { key: "R11", clientCui: CN, ...PROFI, nr: "8001", date: "2026-12-11", buyerCui: CN, lines: [["PIZZA", 4, 35.0, 11], ["SUC", 4, 7.0, 11]] },
  { key: "R12", clientCui: CN, ...PROFI, nr: "8002", date: "2026-12-15", buyerCui: CN, lines: [["SANDVIS", 6, 12.0, 11], ["APA", 6, 2.5, 11]] },
];
