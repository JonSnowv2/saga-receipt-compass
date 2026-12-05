import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { matchingInvoice } from "@/lib/checks";
import { invoicesQuery, saveLines, saveReceiptFields, signedUrlQuery, updateFlag } from "@/lib/data";
import { fmtDate, fmtMoney, isReviewable, type Doc, type Flag, type Line, type Receipt } from "@/lib/receipts";
import { useApp } from "./app-context";
import { Btn, Drawer, StatusChip } from "./ui-kit";
import { displayState } from "@/lib/receipts";

const FIELDS = [
  ["supplier_name", "Furnizor", "text"],
  ["supplier_cui", "CUI furnizor", "text"],
  ["buyer_cui", "CUI client", "text"],
  ["receipt_number", "Nr. bon", "text"],
  ["receipt_date", "Data", "date"],
  ["total", "Total (RON)", "number"],
] as const;
type FieldKey = (typeof FIELDS)[number][0];

// Choices for the per-line judgement. "personal" lines are left out of the export; "half" exports as "Deductibil 50%".
const LINE_CHOICES = {
  verdict: [["business", "Firmă"], ["personal", "Personal"], ["uncertain", "Incert"]],
  deductibility: [["full", "100%"], ["half", "50%"], ["none", "Nedeductibil"]],
  account_code: [
    ["6022", "6022 — Cheltuieli privind combustibilii"],
    ["6028", "6028 — Cheltuieli privind alte materiale consumabile"],
    ["6021", "6021 — Cheltuieli cu materialele auxiliare"],
    ["6231", "6231 — Cheltuieli de protocol"],
    ["611", "611 — Cheltuieli cu întreținerea și reparațiile"],
    ["628", "628 — Alte cheltuieli cu serviciile executate de terți"],
  ],
} as const;
type LineKey = keyof typeof LINE_CHOICES;

const input = "w-full rounded-lg border border-input bg-card px-2 py-1 text-sm";

function FieldsForm({ doc, receipt }: { doc: Doc; receipt: Receipt }) {
  const { run } = useApp();
  const initial = Object.fromEntries(FIELDS.map(([k]) => [k, String(receipt[k] ?? "")])) as Record<FieldKey, string>;
  const [form, setForm] = useState(initial);
  const changed = FIELDS.filter(([k]) => form[k] !== initial[k]);

  const save = () => {
    const patch: Record<string, string | number | null> = {};
    for (const [k] of changed) patch[k] = k === "total" ? Number(form[k]) : form[k] || null;
    void run(() => saveReceiptFields(doc, patch as Partial<Receipt>));
  };

  return (
    <section>
      <p className="mb-2 text-xs font-medium text-primary">Citit de Termen Reader (AI) prin A2A</p>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map(([k, label, type]) => (
          <label key={k} className="text-xs text-muted-foreground">
            {label}
            {receipt.human_edited_fields.includes(k) && <span className="ml-1 text-primary">· corectat de om</span>}
            <input
              type={type}
              step="0.01"
              value={form[k]}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              className={`${input} mt-1 text-foreground ${k === "supplier_name" ? "" : "font-mono"}`}
            />
          </label>
        ))}
      </div>
      <Btn className="mt-3" disabled={!changed.length || !Number.isFinite(Number(form.total))} onClick={save}>
        Salvează câmpurile
      </Btn>
    </section>
  );
}

function LinesTable({ doc, lines }: { doc: Doc; lines: Line[] }) {
  const { run } = useApp();
  const change = (lineNo: number, key: LineKey, value: string) =>
    void run(() =>
      saveLines(
        doc.id,
        lines.map((l) => (l.line_no === lineNo ? { ...l, [key]: value || null, overridden_by_human: true } : l)),
      ),
    );

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-border">
            {["Descriere", "Cant.", "Preț", "TVA", "Verdict", "Deductibilitate", "Cont", "Motiv (AI)"].map((h) => (
              <th key={h} className="px-2 py-1.5 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.line_no} className="border-b border-border align-top">
              <td className="px-2 py-1.5">{l.description}</td>
              <td className="px-2 py-1.5 font-mono">{l.qty}</td>
              <td className="px-2 py-1.5 font-mono">{fmtMoney(l.unit_price)}</td>
              <td className="px-2 py-1.5 font-mono">{l.vat_rate}%</td>
              {(Object.keys(LINE_CHOICES) as LineKey[]).map((key) => {
                const value = l[key] ?? "";
                const known = LINE_CHOICES[key].some(([v]) => v === value);
                return (
                  <td key={key} className="px-2 py-1.5">
                    <select
                      aria-label={key}
                      value={value}
                      onChange={(e) => change(l.line_no, key, e.target.value)}
                      className={`${input} ${key === "account_code" ? "font-mono" : ""}`}
                    >
                      <option value="">—</option>
                      {!known && value && <option value={value}>{value}</option>}
                      {LINE_CHOICES[key].map(([v, label]) => (
                        <option key={v} value={v}>{label}</option>
                      ))}
                    </select>
                  </td>
                );
              })}
              <td className="px-2 py-1.5 text-xs text-muted-foreground">
                {l.reason ?? "—"}
                {l.overridden_by_human && <span className="block text-primary">modificat de om</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FlagCard({ doc, flag }: { doc: Doc; flag: Flag }) {
  const { run, startAgent } = useApp();
  const [note, setNote] = useState<string | null>(null);
  const critical = flag.severity === "critical";
  const byAgent = flag.status === "resolved" && flag.resolved_by === "agent";
  const Icon = critical ? X : AlertTriangle;
  // A C2 flag shows the invoice it matched.
  const invoices = useQuery({ ...invoicesQuery, enabled: flag.code === "C2" }).data ?? [];
  const invoice =
    flag.code === "C2" && doc.receipt_data
      ? matchingInvoice(doc.receipt_data, invoices.filter((i) => i.client_id === doc.client_id))
      : undefined;

  return (
    <li className="rounded-lg border border-border p-3 text-sm">
      <div className={`flex items-center gap-1.5 font-medium ${critical ? "text-destructive" : "text-warning"}`}>
        <Icon className="size-4" />
        {critical ? "Critic" : "Mediu"}
        <span className="font-mono text-xs text-muted-foreground">{flag.code}</span>
        <span className="ml-auto text-xs text-muted-foreground">
          {flag.status === "open" ? "Deschisă" : byAgent ? "Rezolvat de agent" : flag.status === "dismissed" ? "Ignorată" : "Rezolvată"}
        </span>
      </div>
      <p className="mt-1.5">{flag.explanation}</p>
      {invoice && (
        <p className="mt-1.5 rounded-lg border border-border px-2 py-1.5">
          Factura <span className="font-mono">{invoice.number}</span> · {invoice.supplier_name} ·{" "}
          <span className="font-mono">{fmtDate(invoice.issue_date)}</span> ·{" "}
          <span className="font-mono">{fmtMoney(invoice.total)}</span> RON ·{" "}
          <Link to="/facturi" className="text-primary underline">Vezi în Facturi</Link>
        </p>
      )}
      {flag.suggested_action && (
        <p className="mt-1 text-muted-foreground">
          <span className="font-medium text-foreground">Acțiune sugerată:</span> {flag.suggested_action}
        </p>
      )}
      {flag.note && <p className="mt-1 text-muted-foreground">Notă: {flag.note}</p>}
      {flag.status === "open" && note === null && (
        <Btn className="mt-2" onClick={() => setNote("")}>OK — ignoră</Btn>
      )}
      {flag.status === "open" && note !== null && (
        <div className="mt-2">
          <label className="text-xs text-muted-foreground">
            De ce e în regulă pentru acest client?
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${input} mt-1 text-foreground`} />
          </label>
          <div className="mt-2 flex gap-2">
            <Btn
              variant="primary"
              onClick={() => {
                setNote(null);
                void run(() => updateFlag(doc, flag, { status: "dismissed", resolved_by: "human", note: note || null })).then(
                  // A note teaches the agent: it rewrites the client profile and re-judges similar receipts.
                  (ok) => ok && note.trim() && startAgent({ mode: "learn", flag_id: flag.id, note: note.trim() }),
                );
              }}
            >
              Confirmă
            </Btn>
            <Btn onClick={() => setNote(null)}>Renunță</Btn>
          </div>
        </div>
      )}
      {(flag.status === "dismissed" || byAgent) && (
        <Btn
          className="mt-2"
          onClick={() => void run(() => updateFlag(doc, flag, { status: "open", resolved_by: null, note: flag.note }))}
        >
          Redeschide
        </Btn>
      )}
    </li>
  );
}

export function DocumentDrawer({
  doc,
  onApprove,
  onReject,
  onClose,
}: {
  doc: Doc;
  onApprove: () => void;
  onReject: () => void;
  onClose: () => void;
}) {
  const image = useQuery(signedUrlQuery(doc.file_path));
  const r = doc.receipt_data;
  const heading = "mb-2 text-sm font-semibold";

  return (
    <Drawer title="Detalii bon" width={760} backdrop onClose={onClose}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <StatusChip state={displayState(doc)} />
          {isReviewable(doc) && (
            <div className="flex gap-2">
              <Btn variant="primary" onClick={onApprove}>Aprobă</Btn>
              <Btn variant="danger" onClick={onReject}>Respinge</Btn>
            </div>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
          <div className="rounded-lg border border-border bg-background p-2">
            {image.data ? (
              <img src={image.data} alt="Imaginea bonului" className="w-full" />
            ) : (
              <p className="p-4 text-center text-sm text-muted-foreground">Se încarcă imaginea…</p>
            )}
          </div>
          {r ? (
            <FieldsForm key={FIELDS.map(([k]) => r[k]).join("|")} doc={doc} receipt={r} />
          ) : (
            <p className="text-sm text-muted-foreground">Bonul nu a fost citit încă.</p>
          )}
        </div>
        {r && (
          <section>
            <h3 className={heading}>Linii</h3>
            <LinesTable doc={doc} lines={r.lines} />
          </section>
        )}
        <section>
          <h3 className={heading}>Semnalări</h3>
          {doc.flags.length ? (
            <ul className="space-y-2">
              {doc.flags.map((f) => (
                <FlagCard key={f.id} doc={doc} flag={f} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nicio semnalare.</p>
          )}
        </section>
      </div>
    </Drawer>
  );
}
