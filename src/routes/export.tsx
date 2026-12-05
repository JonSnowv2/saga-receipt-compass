import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileDown } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { Btn, Confirm } from "@/components/ui-kit";
import { clientsQuery, docsQuery, setStatus } from "@/lib/data";
import { pageHead } from "@/lib/head";
import { exportSaga } from "@/lib/export";
import { fmtDate, fmtMoney, type Doc } from "@/lib/receipts";

export const Route = createFileRoute("/export")({
  validateSearch: (s: Record<string, unknown>): { client?: string } =>
    typeof s["client"] === "string" ? { client: s["client"] } : {},
  head: () => pageHead("Export", "Generează fișierele XML pentru importul bonurilor aprobate în SAGA."),
  component: ExportPage,
});

function ExportPage() {
  const { run } = useApp();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const clients = useQuery(clientsQuery).data ?? [];
  const allDocs = useQuery(docsQuery).data ?? [];
  const [unexport, setUnexport] = useState<Doc | null>(null);

  const client = clients.find((c) => c.cui === search.client) ?? clients[0];
  const docs = allDocs.filter((d) => d.client_id === client?.id);
  const ready = docs.filter((d) => d.status === "approved" && !!d.receipt_data);
  const exported = docs.filter((d) => d.status === "exported");

  const generate = () => client && void run(() => exportSaga(client, docs));

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-xl font-semibold">Export</h1>
      <section className="rounded-lg border border-border bg-card p-5">
        <label className="block text-sm">
          <span className="text-muted-foreground">Client</span>
          <select
            value={client?.cui ?? ""}
            onChange={(e) => void navigate({ search: { client: e.target.value } })}
            className="mt-1 block rounded-lg border border-input bg-card px-3 py-1.5 text-sm"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.cui}>{c.name}</option>
            ))}
          </select>
        </label>
        <p className="mt-4 text-sm">
          <span className="font-mono text-lg">{ready.length}</span> bonuri aprobate gata de export
        </p>
        <Btn variant="primary" className="mt-3" disabled={!ready.length} onClick={generate}>
          <FileDown className="size-4" />
          Generează export SAGA
        </Btn>
        <p className="mt-4 text-sm text-muted-foreground">Import în SAGA: Documente → Import facturi furnizori</p>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Bonuri exportate</h2>
        {exported.length ? (
          <ul className="mt-3 divide-y divide-border">
            {exported.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {d.receipt_data?.supplier_name ?? "—"}{" "}
                  <span className="font-mono text-muted-foreground">
                    · nr. {d.receipt_data?.receipt_number ?? "—"} · {fmtDate(d.receipt_data?.receipt_date ?? null)} ·{" "}
                    {fmtMoney(d.receipt_data?.total ?? null)} RON
                  </span>
                </span>
                <Btn onClick={() => setUnexport(d)}>Marchează ca neexportat</Btn>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Niciun bon exportat.</p>
        )}
      </section>

      {unexport && (
        <Confirm
          text="Un nou import în SAGA poate crea dubluri"
          onConfirm={() => void run(() => setStatus([unexport.id], "approved"))}
          onClose={() => setUnexport(null)}
        />
      )}
    </div>
  );
}
