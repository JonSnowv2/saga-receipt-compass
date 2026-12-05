import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { clientsQuery, docsQuery } from "@/lib/data";
import { pageHead } from "@/lib/head";
import { matchesClient, PANEL_COLUMNS, panelCounts, sortForPanel } from "@/lib/receipts";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { q?: string } =>
    typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {},
  head: () => pageHead("Panou", "Situația bonurilor fiscale pe fiecare client, în decembrie 2026."),
  component: Index,
});

const COLORS: Partial<Record<(typeof PANEL_COLUMNS)[number][0], string>> = {
  critical: "text-destructive",
  flagged: "text-warning",
  needs_decision: "text-primary",
};

function Index() {
  const { q = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const clients = useQuery(clientsQuery).data ?? [];
  const docs = useQuery(docsQuery).data ?? [];
  const rows = sortForPanel(
    clients
      .filter((c) => matchesClient(c, q))
      .map((client) => ({ client, counts: panelCounts(docs.filter((d) => d.client_id === client.id)) })),
  );

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Panou</h1>
      <input
        type="search"
        value={q}
        onChange={(e) => void navigate({ search: e.target.value ? { q: e.target.value } : {}, replace: true })}
        placeholder="Caută după nume sau CUI"
        aria-label="Caută client"
        className="w-80 max-w-full rounded-lg border border-input bg-card px-3 py-1.5 text-sm"
      />
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-3 py-2 font-medium">Client</th>
              <th className="px-3 py-2 font-medium">CUI</th>
              {PANEL_COLUMNS.map(([k, label]) => (
                <th key={k} className="px-3 py-2 text-right font-medium">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ client, counts }) => (
              <tr
                key={client.id}
                onClick={() => void navigate({ to: "/client/$cui", params: { cui: client.cui } })}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-muted"
              >
                <td className="px-3 py-2 font-medium">
                  <Link to="/client/$cui" params={{ cui: client.cui }} onClick={(e) => e.stopPropagation()}>
                    {client.name}
                  </Link>
                </td>
                <td className="px-3 py-2 font-mono">{client.cui}</td>
                {PANEL_COLUMNS.map(([k]) => (
                  <td key={k} className={`px-3 py-2 text-right font-mono ${counts[k] ? (COLORS[k] ?? "") : "text-muted-foreground"}`}>
                    {counts[k]}
                  </td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={PANEL_COLUMNS.length + 2} className="px-3 py-8 text-center text-muted-foreground">
                  Niciun client găsit.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
