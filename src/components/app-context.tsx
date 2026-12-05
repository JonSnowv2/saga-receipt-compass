import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type AppState = {
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  agentRunning: boolean;
  setAgentRunning: (v: boolean) => void;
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
    () => ({ demoMode, setDemoMode, agentRunning, setAgentRunning, agentOpen, setAgentOpen, run, error, clearError: () => setError(null) }),
    [demoMode, agentRunning, agentOpen, run, error],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return v;
}
