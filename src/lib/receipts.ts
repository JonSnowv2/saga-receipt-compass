// Shared types and pure rules for receipts (no network access here, so tests can import it).
export type DocStatus =
  | "processing"
  | "ok"
  | "flagged"
  | "needs_decision"
  | "approved"
  | "rejected"
  | "exported"
  | "error";

export type Line = {
  line_no: number;
  description: string;
  qty: number;
  unit_price: number;
  vat_rate: number;
  line_total: number;
  verdict?: string | null;
  deductibility?: string | null;
  account_code?: string | null;
  reason?: string | null;
  overridden_by_human?: boolean;
};

export type Flag = {
  id: string;
  document_id: string;
  code: string;
  severity: "medium" | "critical";
  explanation: string;
  suggested_action: string;
  status: "open" | "resolved" | "dismissed";
  resolved_by: "human" | "agent" | null;
  note: string | null;
};

export type Receipt = {
  document_id: string;
  supplier_name: string | null;
  supplier_cui: string | null;
  buyer_cui: string | null;
  receipt_number: string | null;
  receipt_date: string | null;
  total: number | null;
  is_fiscal_receipt: boolean | null;
  human_edited_fields: string[];
  lines: Line[];
};

export type Doc = {
  id: string;
  client_id: string;
  file_path: string;
  demo_key: string | null;
  status: DocStatus;
  created_at: string;
  receipt_data: Receipt | null;
  flags: Flag[];
};

export type Client = {
  id: string;
  name: string;
  cui: string;
  caen_code: string;
  caen_label: string;
  client_profile: string;
};

export type ProfileVersion = {
  id: string;
  client_id: string;
  profile: string;
  source: "seed" | "agent" | "human";
  note: string | null;
  created_at: string;
};

export type Invoice = {
  id: string;
  client_id: string;
  supplier_name: string;
  supplier_cui: string;
  number: string;
  issue_date: string;
  total: number;
};

/** Throws on a failed database call, otherwise returns its data. */
export const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

/** One document with its read data and flags, as selected with DOC_SELECT. */
export const DOC_SELECT = "*, receipt_data(*), flags(*)";
export const toDoc = (row: unknown): Doc => {
  const d = row as Omit<Doc, "receipt_data"> & { receipt_data: Receipt | Receipt[] | null };
  return { ...d, receipt_data: Array.isArray(d.receipt_data) ? (d.receipt_data[0] ?? null) : d.receipt_data };
};

export type DisplayState = DocStatus | "critical";

const REVIEWABLE: DocStatus[] = ["ok", "flagged", "needs_decision"];
export const isReviewable = (d: Pick<Doc, "status">) => REVIEWABLE.includes(d.status);

const openFlags = (flags: Pick<Flag, "status" | "severity">[]) =>
  flags.filter((f) => f.status === "open");
export const hasOpenCritical = (d: Pick<Doc, "flags">) =>
  openFlags(d.flags).some((f) => f.severity === "critical");

/** What the Stare chip shows: an open critical flag turns a reviewable receipt into "Critic". */
export const displayState = (d: Pick<Doc, "status" | "flags">): DisplayState =>
  isReviewable(d) && hasOpenCritical(d) ? "critical" : d.status;

const ORDER: DisplayState[] = ["critical", "needs_decision", "flagged", "ok"];
const rank = (d: Pick<Doc, "status" | "flags">) => {
  const i = ORDER.indexOf(displayState(d));
  return i === -1 ? ORDER.length : i;
};
/** Critic, Necesită decizie, Semnalat, OK, then the rest. */
export const sortForReview = <T extends Pick<Doc, "status" | "flags">>(docs: T[]): T[] =>
  [...docs].sort((a, b) => rank(a) - rank(b));

/** The state a receipt returns to after "Anulează" or after its flags change. */
export const baseStatus = (flags: Pick<Flag, "status" | "severity">[]): DocStatus =>
  openFlags(flags).length > 0 ? "flagged" : "ok";

export const shortName = (name: string) => name.replace(/ SRL.*$/, "");
export const fmtDate = (iso: string | null) =>
  iso ? iso.slice(0, 10).split("-").reverse().join(".") : "—";
export const fmtMoney = (n: number | null) => (n == null ? "—" : n.toFixed(2));

/** Panou columns: each receipt is counted once, under the state its Stare chip shows. */
export const PANEL_COLUMNS = [
  ["processing", "În procesare"],
  ["needs_decision", "Necesită decizie"],
  ["flagged", "Semnalate"],
  ["critical", "Critice"],
  ["approved", "Aprobate"],
  ["exported", "Exportate"],
] as const satisfies readonly (readonly [DisplayState, string])[];
export type PanelCounts = Record<(typeof PANEL_COLUMNS)[number][0], number>;

export const panelCounts = (docs: Pick<Doc, "status" | "flags">[]): PanelCounts => {
  const states = docs.map(displayState);
  return Object.fromEntries(PANEL_COLUMNS.map(([k]) => [k, states.filter((s) => s === k).length])) as PanelCounts;
};

/** Panou order: most Critice first, then most Necesită decizie. */
export const sortForPanel = <T extends { counts: PanelCounts }>(rows: T[]): T[] =>
  [...rows].sort(
    (a, b) => b.counts.critical - a.counts.critical || b.counts.needs_decision - a.counts.needs_decision,
  );

/** Client search: part of the name or of the CUI, ignoring case. */
export const matchesClient = (c: Pick<Client, "name" | "cui">, q: string) => {
  const needle = q.trim().toLowerCase();
  return c.name.toLowerCase().includes(needle) || c.cui.toLowerCase().includes(needle);
};
