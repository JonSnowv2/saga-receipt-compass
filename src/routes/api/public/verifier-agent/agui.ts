import { createFileRoute } from "@tanstack/react-router";
import { isLocalAgentRequest } from "@/lib/agents/local-config";

// Verifier agent: orchestrates a run and streams AG-UI events as SSE.
// The app has no real accounts (the user's decision), so the caller is checked against the app's public key only.
export const Route = createFileRoute("/api/public/verifier-agent/agui")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
        if (!key || request.headers.get("apikey") !== key || request.headers.get("authorization") !== `Bearer ${key}`)
          return new Response("Unauthorized", { status: 401 });
        const body: unknown = await request.json().catch(() => null);
        const origin = new URL(request.url).origin;
        const local = isLocalAgentRequest(import.meta.env.DEV, request.url, Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]));
        if (local && (!process.env["LOCAL_AGENT_TOKEN"] || !process.env["GROQ_API_KEY"]))
          return new Response("Local agents require GROQ_API_KEY and LOCAL_AGENT_TOKEN in .env.local; restart the dev command after adding them.", { status: 503 });
        const { runVerifier } = await import("@/lib/agents/verifier.server");

        const encoder = new TextEncoder();
        // If the browser leaves mid-run, events are dropped but the run still finishes its documents.
        let open = true;
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            void runVerifier(body, origin, (event) => {
              if (open) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            }, local)
              .catch((e) => console.error("verifier-agent failed", e))
              .finally(() => open && controller.close());
          },
          cancel() {
            open = false;
          },
        });
        return new Response(stream, {
          headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
        });
      },
    },
  },
});
