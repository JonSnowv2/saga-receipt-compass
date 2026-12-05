import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { Btn } from "@/components/ui-kit";
import { UploadDialog } from "@/components/UploadDialog";
import { clientsQuery, docsQuery, saveProfile, versionsQuery } from "@/lib/data";
import { pageHead } from "@/lib/head";
import type { Client, Doc, DocStatus, ProfileVersion } from "@/lib/receipts";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => pageHead("Panou", "Situația bonurilor fiscale pe fiecare client, în decembrie 2026."),
  component: Index,
});

const COUNTS: [DocStatus, string][] = [
  ["processing", "În procesare"],
  ["ok", "OK"],
  ["flagged", "Semnalate"],
  ["needs_decision", "Necesită decizie"],
  ["approved", "Aprobate"],
  ["exported", "Exportate"],
];
const SOURCES: Record<ProfileVersion["source"], string> = { seed: "Inițial", agent: "Agent", human: "Contabil" };
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("ro-RO", { dateStyle: "short", timeStyle: "short" });

function ClientCard({ client, docs, versions }: { client: Client; docs: Doc[]; versions: ProfileVersion[] }) {
  const { run } = useApp();
  const [profile, setProfile] = useState(client.client_profile);
  const [uploading, setUploading] = useState(false);
  const open = docs.flatMap((d) => d.flags).filter((f) => f.status === "open");
  const critical = open.filter((f) => f.severity === "critical").length;

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{client.name}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <span className="font-mono">{client.cui}</span> · CAEN <span className="font-mono">{client.caen_code}</span>{" "}
            {client.caen_label}
          </p>
        </div>
        <Btn variant="primary" onClick={() => setUploading(true)}>
          <Upload className="size-4" />
          Încarcă bonuri
        </Btn>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 lg:grid-cols-6">
        {COUNTS.map(([status, label]) => (
          <div key={status} className="rounded-lg border border-border px-3 py-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-mono text-lg">{docs.filter((d) => d.status === status).length}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm">
        Semnalări deschise: <span className="font-mono text-destructive">{critical}</span> critice /{" "}
        <span className="font-mono text-warning">{open.length - critical}</span> medii
      </p>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div>
          <label className="text-sm font-medium" htmlFor={`profile-${client.id}`}>
            Profilul clientului (învățat de agent)
          </label>
          <textarea
            id={`profile-${client.id}`}
            value={profile}
            onChange={(e) => setProfile(e.target.value)}
            rows={5}
            className="mt-2 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
          />
          <Btn
            className="mt-2"
            disabled={profile === client.client_profile}
            onClick={() => void run(() => saveProfile(client.id, profile))}
          >
            Salvează
          </Btn>
        </div>
        <div>
          <h3 className="text-sm font-medium">Istoric profil</h3>
          <ul className="mt-2 space-y-2">
            {versions.map((v) => (
              <li key={v.id} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    <span className="font-medium text-foreground">{SOURCES[v.source]}</span> ·{" "}
                    <span className="font-mono">{fmtDateTime(v.created_at)}</span>
                  </span>
                  <Btn
                    className="px-2! py-1! text-xs!"
                    disabled={v.profile === client.client_profile}
                    onClick={() =>
                      void run(() =>
                        saveProfile(client.id, v.profile, `Revenire la versiunea din ${fmtDateTime(v.created_at)}`),
                      )
                    }
                  >
                    Revino la această versiune
                  </Btn>
                </div>
                <p className="mt-1.5">{v.profile}</p>
                {v.note && <p className="mt-1 text-xs text-muted-foreground">Notă: {v.note}</p>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {uploading && <UploadDialog client={client} onClose={() => setUploading(false)} />}
    </section>
  );
}

function Index() {
  const clients = useQuery(clientsQuery).data ?? [];
  const docs = useQuery(docsQuery).data ?? [];
  const versions = useQuery(versionsQuery).data ?? [];
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Panou</h1>
      {clients.map((c) => (
        <ClientCard
          key={c.id + c.client_profile}
          client={c}
          docs={docs.filter((d) => d.client_id === c.id)}
          versions={versions.filter((v) => v.client_id === c.id)}
        />
      ))}
    </div>
  );
}
