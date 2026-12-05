import { createFileRoute } from "@tanstack/react-router";
import { Send } from "lucide-react";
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

function Asistent() {
  const { chat, sendChat, chatAction, agentLog } = useApp();
  const [text, setText] = useState("");
  const chatEnd = useRef<HTMLDivElement>(null);
  const feedEnd = useRef<HTMLDivElement>(null);
  // Braces on purpose: newer browsers return a promise from scrollIntoView, which an effect must not return.
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: "nearest" });
  }, [chat.length]);
  useEffect(() => {
    feedEnd.current?.scrollIntoView({ block: "nearest" });
  }, [agentLog.length]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    sendChat(text.trim());
    setText("");
  };

  return (
    <div className="flex h-[calc(100dvh-6.5rem)] flex-col gap-4 lg:flex-row">
      <section aria-label="Conversație" className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-border bg-card">
        <h1 className="border-b border-border px-4 py-3 text-base font-semibold">Asistent</h1>
        <div className="flex-1 space-y-3 overflow-y-auto bg-background p-4">
          {!chat.length && (
            <p className="text-sm text-muted-foreground">
              Scrie ce ai nevoie, de exemplu „Încarcă bonuri la Construcții Nord” sau „Verifică bonurile pentru Construcții Nord și
              exportă”.
            </p>
          )}
          {chat.map((item, i) =>
            item.role === "a2ui" ? (
              <A2uiSurface key={i} messages={item.messages} disabled={!!item.used} onAction={chatAction} />
            ) : item.role === "user" ? (
              <p key={i} className="ml-auto w-fit max-w-[80%] rounded-lg border border-primary bg-card px-3 py-1.5 text-sm">{item.text}</p>
            ) : (
              <p key={i} className="max-w-xl text-sm">{item.text}</p>
            ),
          )}
          <div ref={chatEnd} />
        </div>
        <form onSubmit={submit} className="flex gap-2 border-t border-border p-3">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Mesaj"
            placeholder="Scrie o cerere…"
            className="min-w-0 flex-1 rounded-lg border border-input bg-card px-3 py-1.5 text-sm"
          />
          <Btn type="submit" variant="primary" disabled={!text.trim()}>
            <Send className="size-4" />
            Trimite
          </Btn>
        </form>
      </section>
      <aside aria-label="Activitate" className="flex max-h-48 min-h-0 shrink-0 flex-col rounded-lg border border-border bg-card lg:max-h-none lg:w-80">
        <h2 className="border-b border-border px-4 py-3 text-base font-semibold">Activitate</h2>
        <div className="flex-1 overflow-y-auto p-4">
          <AgentLog />
          <div ref={feedEnd} />
        </div>
      </aside>
    </div>
  );
}
