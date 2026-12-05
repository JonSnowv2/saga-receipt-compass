import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Upload } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { Btn } from "@/components/ui-kit";
import { UploadDialog } from "@/components/UploadDialog";
import { clientsQuery, saveProfile, versionsQuery } from "@/lib/data";
import { pageHead } from "@/lib/head";
import type { Client, ProfileVersion } from "@/lib/receipts";

export const Route = createFileRoute("/client/$cui")({
  head: () => pageHead("Client", "Profilul clientului, istoricul profilului și încărcarea bonurilor."),
  component: ClientPage,
});

const SOURCES: Record<ProfileVersion["source"], string> = { seed: "Inițial", agent: "Agent", human: "Contabil" };
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("ro-RO", { dateStyle: "short", timeStyle: "short" });

function ClientDetails({ client, versions }: { client: Client; versions: ProfileVersion[] }) {
  const { run } = useApp();
  const [profile, setProfile] = useState(client.client_profile);
  const [uploading, setUploading] = useState(false);

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{client.name}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <span className="font-mono">{client.cui}</span> · CAEN <span className="font-mono">{client.caen_code}</span>{" "}
            {client.caen_label}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/revizuire"
            search={{ client: client.cui }}
            className="inline-flex items-center rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted"
          >
            Vezi bonurile
          </Link>
          <Btn variant="primary" onClick={() => setUploading(true)}>
            <Upload className="size-4" />
            Încarcă bonuri
          </Btn>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div>
          <label className="text-sm font-medium" htmlFor="profile">
            Profilul clientului (învățat de agent)
          </label>
          <textarea
            id="profile"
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
          <h2 className="text-sm font-medium">Istoric profil</h2>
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

function ClientPage() {
  const { cui } = Route.useParams();
  const clients = useQuery(clientsQuery);
  const versions = useQuery(versionsQuery).data ?? [];
  const client = clients.data?.find((c) => c.cui === cui);
  return (
    <div className="space-y-4">
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Panou
      </Link>
      {client ? (
        <ClientDetails
          key={client.id + client.client_profile}
          client={client}
          versions={versions.filter((v) => v.client_id === client.id)}
        />
      ) : (
        clients.isSuccess && <p className="text-sm text-muted-foreground">Client inexistent.</p>
      )}
    </div>
  );
}
