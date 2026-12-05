import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/permisiuni")({
  head: () => pageHead("Ce poate face agentul", "Ce poate face agentul și ce rămâne la decizia contabilului."),
  component: Permisiuni,
});

const ROWS: [string, string, string][] = [
  ["Încărcare bon (Create)", "Doar om", "max 10"],
  ["Citire bon / OCR (Create date)", "Agent", "doar prin linkuri temporare de 5 min"],
  ["Judecată pe linii și semnalări (Create)", "Agent", "nedistructiv"],
  ["Vizualizare date (Read)", "Agent + om", "—"],
  ["Corectare câmp (Update)", "Doar om", "agentul nu suprascrie un câmp corectat de om"],
  ["Modificare verdict pe linie (Update)", "Doar om", "—"],
  ["Cerere de decizie", "Agent", "când încrederea < 70% sau o linie e incertă"],
  ["Răspuns la cererea agentului", "Doar om", "—"],
  ["Ignorare semnalare (Update)", "Doar om", "anulare: „Redeschide”"],
  ["Rezolvare semnalări proprii (Update)", "Agent (limitat)", "doar după o notă a contabilului; anulare: „Redeschide”"],
  ["Actualizare profil client (Update)", "Agent (din notițe) + om", "fiecare versiune salvată; „Revino la această versiune”"],
  ["Aprobare / respingere (Update)", "Doar om", "anulare: „Anulează” până la export"],
  ["Export SAGA", "Doar om", "doar bonuri aprobate; „Marchează ca neexportat”"],
  ["Ștergere bon (Delete)", "Doar om", "ireversibil, cu confirmare"],
  ["Comenzi în chat", "Agent", "doar pașii de mai sus; aprobarea și exportul doar prin click-ul omului"],
];

function Permisiuni() {
  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-xl font-semibold">Ce poate face agentul</h1>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              {["Operație (CRUD)", "Cine", "Limite / anulare"].map((h) => (
                <th key={h} className="px-3 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([op, who, limits]) => (
              <tr key={op} className="border-b border-border last:border-0">
                <td className="px-3 py-2">{op}</td>
                <td className="px-3 py-2 font-medium">{who}</td>
                <td className="px-3 py-2 text-muted-foreground">{limits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm">
        Agentul creează și propune; deciziile, ștergerea și exportul rămân la om. Acțiunile agentului pot fi anulate.
      </p>
    </div>
  );
}
