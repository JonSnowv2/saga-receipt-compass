import { createFileRoute } from "@tanstack/react-router";
import { Activity, Loader, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { A2uiSurface } from "@/components/A2ui";
import { AgentLog } from "@/components/AgentPanel";
import { useApp } from "@/components/app-context";
import { Btn } from "@/components/ui-kit";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/asistent")({
  head: () => pageHead("Asistent", "Cere în scris încărcarea, verificarea și exportul bonurilor; agentul lucrează, contabilul decide."),
  component: Asistent,
});

/** Ready-made requests for the empty conversation; the chat then asks for the client. */
const SUGGESTIONS = ["Încarcă bonuri", "Verifică bonurile și exportă", "Arată situația unui client"];

function Asistent() {
  const { chat, sendChat, chatAction, agentLog, agentRunning } = useApp();
  const [text, setText] = useState("");
  // The feed sits on the right on wide windows; on narrower ones it opens over the chat, so the chat keeps its size.
  const [feedOpen, setFeedOpen] = useState(false);
  const [technical, setTechnical] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);
  const feedEnd = useRef<HTMLDivElement>(null);
  // Braces on purpose: newer browsers return a promise from scrollIntoView, which an effect must not return.
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: "nearest" });
  }, [chat.length, agentRunning]);
  useEffect(() => {
    feedEnd.current?.scrollIntoView({ block: "nearest" });
  }, [agentLog.length, feedOpen]);

  const lastLine = [...agentLog].reverse().find((line) => typeof line === "string");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    sendChat(text.trim());
    setText("");
  };

  return (
    <div className="relative flex h-full gap-3">
      <section aria-label="Conversație" className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-2">
          <h1 className="text-base font-semibold">Asistent</h1>
          <Btn className="xl:hidden" onClick={() => setFeedOpen(true)}>
            <Activity className="size-4" />
            Activitate
          </Btn>
        </div>
        <div className="flex-1 overflow-y-auto bg-background p-3 md:p-5">
          <div className="mx-auto flex max-w-3xl flex-col gap-3 text-[15px] leading-relaxed">
            {!chat.length && (
              <div className="py-6 text-center">
                <p className="text-xl font-semibold">Cu ce te ajut?</p>
                <p className="mt-1 text-muted-foreground">Alege una dintre variante sau scrie cu vorbele tale.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <Btn key={s} className="px-4 py-2 text-[15px]" onClick={() => sendChat(s)}>
                      {s}
                    </Btn>
                  ))}
                </div>
              </div>
            )}
            {chat.map((item, i) =>
              item.role === "a2ui" ? (
                <A2uiSurface key={i} messages={item.messages} disabled={!!item.used} onAction={chatAction} />
              ) : item.role === "user" ? (
                <p key={i} className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary px-3.5 py-2 text-primary-foreground">{item.text}</p>
              ) : (
                <p key={i} className="w-fit max-w-[85%] rounded-lg border border-border bg-card px-3.5 py-2">{item.text}</p>
              ),
            )}
            {agentRunning && (
              <p role="status" className="flex items-center gap-2 text-primary">
                <Loader className="size-4 shrink-0 animate-spin" />
                {lastLine || "Lucrez…"}
              </p>
            )}
            <div ref={chatEnd} />
          </div>
        </div>
        <form onSubmit={submit} className="border-t border-border p-3">
          <div className="mx-auto flex max-w-3xl gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Mesaj"
              placeholder="Scrie aici ce ai nevoie…"
              className="min-w-0 flex-1 rounded-lg border border-input bg-card px-3.5 py-2.5 text-base"
            />
            <Btn type="submit" variant="primary" className="px-4" disabled={!text.trim()}>
              <Send className="size-4" />
              Trimite
            </Btn>
          </div>
        </form>
      </section>
      <aside
        aria-label="Activitate"
        className={`${feedOpen ? "flex" : "hidden"} absolute inset-y-0 right-0 z-10 w-80 max-w-full min-h-0 flex-col rounded-lg border border-border bg-card shadow-lg xl:static xl:flex xl:w-72 xl:shrink-0 xl:shadow-none`}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2">
          <h2 className="text-base font-semibold">Activitate</h2>
          <button type="button" aria-label="Închide activitatea" onClick={() => setFeedOpen(false)} className="rounded-lg p-1 hover:bg-muted xl:hidden">
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <AgentLog technical={technical} />
          <div ref={feedEnd} />
        </div>
        <label className="flex cursor-pointer items-center gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={technical} onChange={(e) => setTechnical(e.target.checked)} />
          Arată detalii tehnice (A2A)
        </label>
      </aside>
    </div>
  );
}
