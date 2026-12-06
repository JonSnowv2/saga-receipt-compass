// Code checks C1, C2, C3: implemented once here, called by the verifier agent (server)
// and after the accountant corrects a field (browser). The caller passes its own database client.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { baseStatus, DOC_SELECT, must, toDoc, type Receipt } from "./receipts";

export type CheckFlag = {
  code: "C1" | "C2" | "C3";
  severity: "critical";
  explanation: string;
  suggested_action: string;
};
type ReceiptKey = Pick<Receipt, "supplier_cui" | "receipt_number" | "receipt_date">;
export type CheckContext = {
  clientCui: string;
  invoices: { supplier_cui: string; number: string; issue_date: string; total: number }[];
  /** Receipts of the same client uploaded before this one. */
  earlier: ReceiptKey[];
};

// A CUI is digits only, so a photo read as "R0…" (zero instead of the letter O) is still the "RO" prefix.
const cui = (s: string | null) => (s ?? "").replace(/\s/g, "").toUpperCase().replace(/^R[O0]/, "");
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** C2 Dublură bon–factură: the invoice with the same supplier, date ±2 days, total ±1%. */
export function matchingInvoice<I extends CheckContext["invoices"][number]>(
  r: Pick<Receipt, "supplier_cui" | "receipt_date" | "total">,
  invoices: I[],
): I | undefined {
  const { receipt_date: date, total } = r;
  if (!date || total == null) return undefined;
  return invoices.find(
    (i) =>
      cui(i.supplier_cui) === cui(r.supplier_cui) &&
      daysApart(i.issue_date, date) <= 2 &&
      Math.abs(i.total - total) <= i.total * 0.01,
  );
}

export function codeChecks(r: Receipt, ctx: CheckContext): CheckFlag[] {
  const flags: CheckFlag[] = [];
  const add = (code: CheckFlag["code"], explanation: string, suggested_action: string) =>
    flags.push({ code, severity: "critical", explanation, suggested_action });

  // C1 Lipsă CUI cumpărător
  if (!cui(r.buyer_cui) || cui(r.buyer_cui) !== cui(ctx.clientCui))
    add("C1", "TVA nedeductibil fără CUI-ul firmei pe bon.", "Cere bon sau factură cu CUI.");

  const invoice = matchingInvoice(r, ctx.invoices);
  if (invoice) add("C2", `Achiziția apare și pe factura ${invoice.number}.`, "Înregistrează doar factura.");

  // C3 Bon duplicat: only the later upload is flagged
  const same = (e: ReceiptKey) =>
    !!r.supplier_cui && !!r.receipt_number && !!r.receipt_date &&
    cui(e.supplier_cui) === cui(r.supplier_cui) &&
    e.receipt_number === r.receipt_number &&
    e.receipt_date === r.receipt_date;
  if (ctx.earlier.some(same)) add("C3", "Bon încărcat de două ori.", "Șterge duplicatul.");

  return flags;
}

/** Re-runs C1–C3 for one document and brings its C flags (and ok/flagged status) in line with the result. */
export async function runCodeChecks(db: SupabaseClient<Database>, documentId: string): Promise<void> {
  const doc = toDoc(must(await db.from("documents").select(DOC_SELECT).eq("id", documentId).single()));
  if (!doc.receipt_data) return;
  const [client, invoices, earlier] = await Promise.all([
    db.from("clients").select("cui").eq("id", doc.client_id).single().then(must),
    db.from("invoices").select("supplier_cui, number, issue_date, total").eq("client_id", doc.client_id).then(must),
    db
      .from("documents")
      .select("receipt_data(supplier_cui, receipt_number, receipt_date)")
      .eq("client_id", doc.client_id)
      .lt("created_at", doc.created_at)
      .then(must),
  ]);
  const wanted = codeChecks(doc.receipt_data, {
    clientCui: client?.cui ?? "",
    invoices: invoices ?? [],
    earlier: (earlier ?? []).flatMap((d) => (d.receipt_data as unknown as ReceiptKey | ReceiptKey[] | null) ?? []),
  });

  const current = doc.flags.filter((f) => f.code.startsWith("C"));
  const gone = current.filter((f) => !wanted.some((w) => w.code === f.code));
  const added = wanted.filter((w) => !current.some((f) => f.code === w.code));
  if (gone.length) must(await db.from("flags").delete().in("id", gone.map((f) => f.id)));
  if (added.length) must(await db.from("flags").insert(added.map((f) => ({ ...f, document_id: doc.id }))));

  if (doc.status === "ok" || doc.status === "flagged") {
    const flags = [...doc.flags.filter((f) => !gone.includes(f)), ...added.map((f) => ({ ...f, status: "open" as const }))];
    must(await db.from("documents").update({ status: baseStatus(flags) }).eq("id", doc.id));
  }
}
