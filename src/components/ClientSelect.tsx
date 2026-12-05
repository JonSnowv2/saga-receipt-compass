import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { clientsQuery } from "@/lib/data";
import { matchesClient, type Client } from "@/lib/receipts";

const LAST_CLIENT_KEY = "termen_client";

/** The client named in the URL, else the last one chosen in this browser, else the first. */
export function useClient(cui: string | undefined) {
  const clients = useQuery(clientsQuery).data ?? [];
  // Safe to read here: pages render only in the browser, after the login gate.
  const client =
    clients.find((c) => c.cui === cui) ??
    clients.find((c) => c.cui === localStorage.getItem(LAST_CLIENT_KEY)) ??
    clients[0];
  const current = client?.cui;
  useEffect(() => {
    if (current) localStorage.setItem(LAST_CLIENT_KEY, current);
  }, [current]);
  return { clients, client };
}

export function ClientSelect({
  clients,
  client,
  onSelect,
}: {
  clients: Client[];
  client: Client | undefined;
  onSelect: (cui: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const found = clients.filter((c) => matchesClient(c, q));
  return (
    <div className="relative w-80 max-w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Client"
        onClick={() => {
          setOpen(!open);
          setQ("");
        }}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-left text-sm font-medium"
      >
        <span className="min-w-0 truncate">{client?.name ?? "Alege clientul"}</span>
        <ChevronDown className="size-4 shrink-0" />
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-card p-2 shadow-lg">
          <input
            autoFocus
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            placeholder="Caută după nume sau CUI"
            aria-label="Caută client"
            className="w-full rounded-lg border border-input bg-card px-2 py-1 text-sm"
          />
          <ul role="listbox" className="mt-2 max-h-64 overflow-y-auto">
            {found.map((c) => (
              <li key={c.id} role="option" aria-selected={c.id === client?.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onSelect(c.cui);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted ${c.id === client?.id ? "font-medium" : ""}`}
                >
                  <span className="min-w-0 truncate">{c.name}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">{c.cui}</span>
                </button>
              </li>
            ))}
            {!found.length && <li className="px-2 py-1.5 text-sm text-muted-foreground">Niciun client găsit.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
