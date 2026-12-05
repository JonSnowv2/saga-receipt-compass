import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { DocumentDrawer } from "@/components/DocumentDrawer";
import { Btn, Confirm, StatusChip } from "@/components/ui-kit";
import { clientsQuery, deleteDoc, docsQuery, setStatus } from "@/lib/data";
import { pageHead } from "@/lib/head";
import { baseStatus, displayState, fmtDate, fmtMoney, hasOpenCritical, isReviewable, shortName, sortForReview, type Doc } from "@/lib/receipts";

export const Route = createFileRoute("/revizuire")({
  validateSearch: (s: Record<string, unknown>): { client?: string } =>
    typeof s["client"] === "string" ? { client: s["client"] } : {},
  head: () => pageHead("Revizuire", "Verifică, aprobă sau respinge bonurile fiscale ale fiecărui client."),
  component: Revizuire,
});

const HEAD = ["Stare", "Data", "Furnizor", "CUI furnizor", "Nr. bon", "Total (RON)", "Semnalări", "Acțiuni"];

function Revizuire() {
  const { run } = useApp();
  const search = Route.useSearch();
  const clients = useQuery(clientsQuery).data ?? [];
  const allDocs = useQuery(docsQuery).data ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ text: string; action: () => void } | null>(null);

  const client = clients.find((c) => c.cui === search.client) ?? clients[0];
  const docs = sortForReview(allDocs.filter((d) => d.client_id === client?.id));
  const opened = docs.find((d) => d.id === openId);
  const allOk = docs.filter((d) => displayState(d) === "ok");

  const status = (d: Doc, s: Doc["status"]) => void run(() => setStatus([d.id], s));
  const approve = (d: Doc) =>
    hasOpenCritical(d)
      ? setConfirm({ text: "Aprobi deși există semnalări critice?", action: () => status(d, "approved") })
      : status(d, "approved");
  const remove = (d: Doc) =>
    setConfirm({
      text: "Ștergerea nu poate fi anulată",
      action: () => {
        setOpenId(null);
        void run(() => deleteDoc(d));
      },
    });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Revizuire</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex gap-1">
          {clients.map((c) => (
            <Link
              key={c.id}
              to="/revizuire"
              search={{ client: c.cui }}
              role="tab"
              aria-selected={c.id === client?.id}
              className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${c.id === client?.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
            >
              {shortName(c.name)}
            </Link>
          ))}
        </div>
        <Btn disabled={!allOk.length} onClick={() => void run(() => setStatus(allOk.map((d) => d.id), "approved"))}>
          Aprobă toate OK
        </Btn>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              {HEAD.map((h) => (
                <th key={h} className="px-3 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => {
              const r = d.receipt_data;
              const open = d.flags.filter((f) => f.status === "open");
              const critical = open.filter((f) => f.severity === "critical").length;
              return (
                <tr key={d.id} onClick={() => setOpenId(d.id)} className="cursor-pointer border-b border-border last:border-0 hover:bg-muted">
                  <td className="px-3 py-2"><StatusChip state={displayState(d)} /></td>
                  <td className="px-3 py-2 font-mono">{fmtDate(r?.receipt_date ?? null)}</td>
                  <td className="px-3 py-2">{r?.supplier_name ?? "—"}</td>
                  <td className="px-3 py-2 font-mono">{r?.supplier_cui ?? "—"}</td>
                  <td className="px-3 py-2 font-mono">{r?.receipt_number ?? "—"}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtMoney(r?.total ?? null)}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {open.length ? (
                      <>
                        {critical > 0 && <span className="text-destructive">{critical} critice </span>}
                        {open.length - critical > 0 && <span className="text-warning">{open.length - critical} medii</span>}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <div className="flex gap-1.5">
                      {isReviewable(d) && (
                        <>
                          <Btn onClick={() => approve(d)}>Aprobă</Btn>
                          <Btn onClick={() => status(d, "rejected")}>Respinge</Btn>
                        </>
                      )}
                      {(d.status === "approved" || d.status === "rejected") && (
                        <Btn onClick={() => status(d, baseStatus(d.flags))}>Anulează</Btn>
                      )}
                      <Btn variant="danger" onClick={() => remove(d)}>Șterge</Btn>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!docs.length && (
              <tr>
                <td colSpan={HEAD.length} className="px-3 py-8 text-center text-muted-foreground">
                  Niciun bon pentru acest client. Încarcă bonuri din Panou.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {opened && (
        <DocumentDrawer
          doc={opened}
          onApprove={() => approve(opened)}
          onReject={() => status(opened, "rejected")}
          onClose={() => setOpenId(null)}
        />
      )}
      {confirm && <Confirm text={confirm.text} onConfirm={confirm.action} onClose={() => setConfirm(null)} />}
    </div>
  );
}
