import { HttpAgent } from "@ag-ui/client";
import { useQueryClient } from "@tanstack/react-query";
import type { A2uiMessage } from "@/lib/a2ui";
import { loadClients, loadDocs, resetDemo as resetDemoData } from "@/lib/data";
import { exportSaga } from "@/lib/export";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export type Approval = { toolCallId: string; document_id: string; question: string; options: string[] };
/** A line the agent wrote, or one A2A exchange shown as an expandable card. */
export type LogItem = string | { title: string; json: unknown };
type ToolResult = { toolCallId: string; content: { document_id: string; answer: string; note: string | null } };

/** One entry of the Asistent conversation: a typed request, a reply, or an A2UI card (used = already answered). */
export type ChatItem = { role: "user" | "agent"; text: string } | { role: "a2ui"; messages: A2uiMessage[]; used?: boolean };

const AGENT_URL = "/api/public/verifier-agent/agui";
const PUBLIC_KEY: string = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const APPROVALS_KEY = "termen_approvals";
const CHAT_KEY = "termen_chat";
/** The client the Asistent conversation is about, until another one is named. */
const CHAT_CLIENT_KEY = "termen_chat_client";
const chatClient = () => localStorage.getItem(CHAT_CLIENT_KEY) ?? undefined;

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
  /** The Asistent conversation; kept while navigating and across a reload. */
  chat: ChatItem[];
  sendChat: (text: string) => void;
  /** A click on an A2UI card: marks the card answered and starts a new run. */
  chatAction: (surfaceId: string, action: string, context: Record<string, unknown>) => void;
  /** Empties the demo data and the conversation, open questions and agent log kept in the browser. */
  resetDemo: () => Promise<void>;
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
  const [chat, setChat] = useState<ChatItem[]>(() => JSON.parse(localStorage.getItem(CHAT_KEY) ?? "[]") as ChatItem[]);
  useEffect(() => localStorage.setItem(CHAT_KEY, JSON.stringify(chat)), [chat]);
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
            id: crypto.randomUUID(),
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
                if (event.name === "a2ui") setChat((c) => [...c, { role: "a2ui", messages: event.value as A2uiMessage[] }]);
                if (event.name === "client") localStorage.setItem(CHAT_CLIENT_KEY, (event.value as { client_id: string }).client_id);
                if (event.name === "chat") setChat((c) => [...c, { role: "agent", text: (event.value as { text: string }).text }]);
                // Sent only after the accountant clicked "Aprobă și exportă": build the ZIP here, as the Export screen does.
                if (event.name === "export") {
                  const { client_id } = event.value as { client_id: string };
                  void (async () => {
                    try {
                      // Read directly, not through the query cache: the refresh at the end of the run would cancel a cached fetch.
                      const [clients, docs] = await Promise.all([loadClients(), loadDocs()]);
                      const client = clients.find((c) => c.id === client_id);
                      if (client) await exportSaga(client, docs);
                    } catch (e) {
                      console.error(e);
                      setError("Exportul nu a reușit. Încearcă din ecranul Export.");
                    } finally {
                      await queryClient.invalidateQueries();
                    }
                  })();
                }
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

  const sendChat = useCallback(
    (text: string) => {
      setChat((c) => [...c, { role: "user", text }]);
      startAgent({ mode: "chat", text, client_id: chatClient() });
    },
    [startAgent],
  );
  const chatAction = useCallback(
    (surfaceId: string, action: string, context: Record<string, unknown>) => {
      setChat((c) =>
        c.map((item) =>
          item.role === "a2ui" && item.messages.some((m) => "beginRendering" in m && m.beginRendering.surfaceId === surfaceId)
            ? { ...item, used: true }
            : item,
        ),
      );
      startAgent({ mode: "chat", userAction: { surfaceId, action, context }, client_id: chatClient() });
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

  const resetDemo = useCallback(async () => {
    // The screen is emptied first, so a message written while the data is being deleted is not wiped afterwards.
    setChat([]);
    localStorage.removeItem(CHAT_CLIENT_KEY);
    setApprovals([]);
    setAgentLog([]);
    await run(resetDemoData);
  }, [run]);

  const value = useMemo(
    () => ({ demoMode, setDemoMode, agentRunning, agentLog, approvals, startAgent, answerApproval, chat, sendChat, chatAction, resetDemo, agentOpen, setAgentOpen, run, error, clearError: () => setError(null) }),
    [demoMode, agentRunning, agentLog, approvals, startAgent, answerApproval, chat, sendChat, chatAction, resetDemo, agentOpen, run, error],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return v;
}
