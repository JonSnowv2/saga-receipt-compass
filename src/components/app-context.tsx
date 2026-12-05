import { HttpAgent } from "@ag-ui/client";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { randomUUID } from "@/lib/utils";

export type Approval = { toolCallId: string; document_id: string; question: string; options: string[] };
/** A line the agent wrote, or one A2A exchange shown as an expandable card. */
export type LogItem = string | { title: string; json: unknown };
type ToolResult = { toolCallId: string; content: { document_id: string; answer: string; note: string | null } };

const AGENT_URL = "/api/public/verifier-agent/agui";
const PUBLIC_KEY: string = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const APPROVALS_KEY = "termen_approvals";

type AppState = {
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  agentRunning: boolean;
  /** What the agent wrote during its runs, oldest first. */
  agentLog: LogItem[];
  /** Questions the agent is waiting on. */
  approvals: Approval[];
  /** Starts a verifier run; runs are queued one after another. */
  startAgent: (props: Record<string, unknown>, toolResult?: ToolResult) => void;
  answerApproval: (approval: Approval, answer: string, note: string) => void;
  agentOpen: boolean;
  setAgentOpen: (v: boolean) => void;
  /** Runs a change, refreshes the data and reports failures in the top banner. Resolves to true on success. */
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  error: string | null;
  clearError: () => void;
};

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [demoMode, setDemoMode] = useState(true);
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agentLog, setAgentLog] = useState<LogItem[]>([]);
  // Open questions survive a reload; this provider only mounts in the browser, after the login gate.
  const [approvals, setApprovals] = useState<Approval[]>(
    () => JSON.parse(localStorage.getItem(APPROVALS_KEY) ?? "[]") as Approval[],
  );
  useEffect(() => localStorage.setItem(APPROVALS_KEY, JSON.stringify(approvals)), [approvals]);
  const demoRef = useRef(demoMode);
  demoRef.current = demoMode;
  const queue = useRef<Promise<void>>(Promise.resolve());

  const startAgent = useCallback(
    (props: Record<string, unknown>, toolResult?: ToolResult) => {
      queue.current = queue.current.then(async () => {
        setAgentRunning(true);
        const agent = new HttpAgent({
          url: AGENT_URL,
          headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${PUBLIC_KEY}` },
        });
        if (toolResult)
          agent.addMessage({
            id: randomUUID(),
            role: "tool",
            toolCallId: toolResult.toolCallId,
            content: JSON.stringify(toolResult.content),
          });
        try {
          await agent.runAgent(
            { forwardedProps: { ...props, demo_mode: demoRef.current } },
            {
              onTextMessageStartEvent: () => setAgentLog((l) => [...l, ""]),
              onTextMessageContentEvent: ({ event }) =>
                setAgentLog((l) => {
                  const last = l[l.length - 1];
                  return typeof last === "string" ? [...l.slice(0, -1), last + event.delta] : l;
                }),
              onCustomEvent: ({ event }) => {
                if (event.name === "a2a") setAgentLog((l) => [...l, event.value as { title: string; json: unknown }]);
              },
              // Every document status change arrives as a state delta: refresh tables and counts.
              onStateDeltaEvent: () => void queryClient.invalidateQueries(),
              onToolCallEndEvent: ({ event, toolCallName, toolCallArgs }) => {
                if (toolCallName !== "request_approval") return;
                const args = toolCallArgs as Omit<Approval, "toolCallId">;
                setApprovals((a) => [
                  ...a.filter((x) => x.document_id !== args.document_id),
                  { ...args, toolCallId: event.toolCallId },
                ]);
              },
              onRunErrorEvent: ({ event }) => setError(event.message),
            },
          );
        } catch (e) {
          console.error(e);
          setError("Agentul nu a putut rula. Încearcă din nou.");
        } finally {
          setAgentRunning(false);
          await queryClient.invalidateQueries();
        }
      });
    },
    [queryClient],
  );

  const answerApproval = useCallback(
    (approval: Approval, answer: string, note: string) => {
      setApprovals((a) => a.filter((x) => x.toolCallId !== approval.toolCallId));
      startAgent({}, { toolCallId: approval.toolCallId, content: { document_id: approval.document_id, answer, note: note || null } });
    },
    [startAgent],
  );

  // The agent panel opens by itself during a run.
  useEffect(() => {
    if (agentRunning) setAgentOpen(true);
  }, [agentRunning]);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        return true;
      } catch (e) {
        console.error(e);
        setError("Operațiunea nu a reușit. Încearcă din nou.");
        return false;
      } finally {
        await queryClient.invalidateQueries();
      }
    },
    [queryClient],
  );

  const value = useMemo(
    () => ({ demoMode, setDemoMode, agentRunning, agentLog, approvals, startAgent, answerApproval, agentOpen, setAgentOpen, run, error, clearError: () => setError(null) }),
    [demoMode, agentRunning, agentLog, approvals, startAgent, answerApproval, agentOpen, run, error],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return v;
}
