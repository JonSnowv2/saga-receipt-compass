import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ClientSelect, useClient } from "@/components/ClientSelect";
import { invoicesQuery } from "@/lib/data";
import { pageHead } from "@/lib/head";
import { fmtDate, fmtMoney } from "@/lib/receipts";

export const Route = createFileRoute("/facturi")({
  validateSearch: (s: Record<string, unknown>): { client?: string } =>
    typeof s["client"] === "string" ? { client: s["client"] } : {},
  head: () => pageHead("Facturi", "Facturile fiecărui client, importate din SPV (e-Factura), doar pentru context."),
  component: Facturi,
});

const HEAD = ["Furnizor", "CUI furnizor", "Nr.", "Data", "Total"];

function Facturi() {
  const navigate = Route.useNavigate();
  const { clients, client } = useClient(Route.useSearch().client);
  const invoices = (useQuery(invoicesQuery).data ?? []).filter((i) => i.client_id === client?.id);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Facturi</h1>
      <ClientSelect clients={clients} client={client} onSelect={(cui) => void navigate({ search: { client: cui } })} />
      <p className="text-sm text-muted-foreground">Importate din SPV (e-Factura) — doar pentru context</p>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              {HEAD.map((h) => (
                <th key={h} className={`px-3 py-2 font-medium ${h === "Total" ? "text-right" : ""}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id} className="border-b border-border last:border-0">
                <td className="px-3 py-2">{i.supplier_name || "—"}</td>
                <td className="px-3 py-2 font-mono">{i.supplier_cui}</td>
                <td className="px-3 py-2 font-mono">{i.number}</td>
                <td className="px-3 py-2 font-mono">{fmtDate(i.issue_date)}</td>
                <td className="px-3 py-2 text-right font-mono">{fmtMoney(i.total)}</td>
              </tr>
            ))}
            {!invoices.length && (
              <tr>
                <td colSpan={HEAD.length} className="px-3 py-8 text-center text-muted-foreground">
                  Nicio factură pentru acest client.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
