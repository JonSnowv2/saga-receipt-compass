import { useQuery } from "@tanstack/react-query";
import { CircleHelp, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { APPROVAL_OPTIONS } from "@/lib/agents/schemas";
import { docsQuery } from "@/lib/data";
import { useApp, type Approval } from "./app-context";
import { Btn } from "./ui-kit";

function ApprovalCard({ approval, label }: { approval: Approval; label: string }) {
  const { answerApproval } = useApp();
  const [note, setNote] = useState("");
  return (
    <li className="rounded-lg border border-primary p-3 text-sm">
      <div className="flex items-center gap-1.5 font-medium text-primary">
        <CircleHelp className="size-4" />
        Necesită decizie
      </div>
      <p className="mt-1 font-mono text-xs text-muted-foreground">{label}</p>
      <p className="mt-1.5">{approval.question}</p>
      <label className="mt-2 block text-xs text-muted-foreground">
        Notă (opțional)
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          className="mt-1 w-full rounded-lg border border-input bg-card px-2 py-1 text-sm text-foreground"
        />
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {approval.options.map((option, i) => (
          <Btn key={option} variant={i === 0 ? "primary" : "outline"} onClick={() => answerApproval(approval, option, note.trim())}>
            {option}
          </Btn>
        ))}
      </div>
    </li>
  );
}

/** What the agent wrote during its runs, with A2A exchanges as expandable cards. */
export function AgentLog({ technical = true }: { technical?: boolean }) {
  const { agentLog: all, agentRunning } = useApp();
  const agentLog = technical ? all : all.filter((line) => typeof line === "string");
  return (
    <>
      {agentLog.length ? (
        <ol className="space-y-1.5 text-sm">
          {agentLog.map((line, i) =>
            typeof line === "string" ? (
              <li key={i} className="border-l-2 border-border pl-2">{line}</li>
            ) : (
              <li key={i} className="rounded-lg border border-border">
                <details>
                  <summary className="cursor-pointer px-2 py-1.5 text-xs font-medium">{line.title}</summary>
                  <pre className="max-h-64 overflow-auto border-t border-border p-2 font-mono text-xs">
                    {JSON.stringify(line.json, null, 2)}
                  </pre>
                </details>
              </li>
            ),
          )}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Nicio activitate a agentului.</p>
      )}
      {agentRunning && <p className="mt-2 text-sm text-primary">Agent lucrează…</p>}
    </>
  );
}

export function AgentPanel() {
  const { agentLog, approvals, setAgentOpen } = useApp();
  const docs = useQuery(docsQuery).data ?? [];
  const end = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  // One card per receipt waiting for a decision. The agent's question is used when this browser received it;
  // otherwise (another device, cleared storage) the card is rebuilt from the uncertain lines.
  const open = docs.flatMap((d) => {
    const r = d.receipt_data;
    if (d.status !== "needs_decision" || !r) return [];
    const uncertain = r.lines.filter((l) => l.verdict === "uncertain");
    const approval = approvals.find((a) => a.document_id === d.id) ?? {
      toolCallId: `local-${d.id}`,
      document_id: d.id,
      question: uncertain.map((l) => `${l.description}: ${l.reason ?? "linie incertă"}`).join(" ") || "Cum tratăm acest bon?",
      options: [...APPROVAL_OPTIONS],
    };
    return [{ approval, label: `${r.supplier_name ?? "—"} · nr. ${r.receipt_number ?? "—"}` }];
  });

  // Follow new log lines only while the accountant is already at the end and no decision card is waiting,
  // so the panel never moves away from a card being answered.
  const waiting = open.length > 0;
  useEffect(() => {
    if (atBottom.current && !waiting) end.current?.scrollIntoView({ block: "nearest" });
  }, [agentLog.length, waiting]);

  return (
    // Docked beside the page (not over it), so the screens stay usable while the agent works.
    <aside aria-label="Panou agent" className="sticky top-0 flex h-screen w-[360px] shrink-0 flex-col border-l border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-base font-semibold">Panou agent</h2>
        <a
          href="/api/public/reader-agent/.well-known/agent-card.json"
          target="_blank"
          rel="noreferrer"
          className="ml-auto mr-2 text-xs text-primary underline"
        >
          Agent card Termen Reader
        </a>
        <button type="button" aria-label="Închide panoul agentului" onClick={() => setAgentOpen(false)} className="rounded-lg p-1 hover:bg-muted">
          <X className="size-4" />
        </button>
      </header>
      <div
        className="flex-1 overflow-y-auto p-4"
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
      {open.length > 0 && (
        <ul className="mb-4 space-y-2">
          {open.map(({ approval, label }) => (
            <ApprovalCard key={approval.toolCallId} approval={approval} label={label} />
          ))}
        </ul>
      )}
      <AgentLog />
      <div ref={end} />
      </div>
    </aside>
  );
}
