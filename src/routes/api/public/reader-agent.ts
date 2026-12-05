import { createFileRoute } from "@tanstack/react-router";
import { A2ARequest, ReaderInput } from "@/lib/agents/schemas";
import { isLocalAgentRequest, readerToken } from "@/lib/agents/local-config";

// Reader requires a server-only bearer: hosted service key or an explicit local-development token.
export const Route = createFileRoute("/api/public/reader-agent")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const local = isLocalAgentRequest(import.meta.env.DEV, request.url, Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]));
        const key = readerToken(local, process.env["SUPABASE_SERVICE_ROLE_KEY"], process.env["LOCAL_AGENT_TOKEN"]);
        if (!key || request.headers.get("authorization") !== `Bearer ${key}`)
          return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } }, { status: 401 });

        const rpc = A2ARequest.safeParse(await request.json().catch(() => null));
        if (!rpc.success)
          return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }, { status: 400 });
        const input = ReaderInput.safeParse(rpc.data.params.message.parts.find((p) => p.kind === "data")?.data);
        if (!input.success)
          return Response.json({ jsonrpc: "2.0", id: rpc.data.id, error: { code: -32602, message: "Invalid params" } }, { status: 400 });

        try {
          const { readReceipt } = await import("@/lib/agents/reader.server");
          const { output, fallback } = await readReceipt(input.data, local);
          return Response.json({
            jsonrpc: "2.0",
            id: rpc.data.id,
            result: {
              kind: "task",
              id: crypto.randomUUID(),
              contextId: input.data.document_id,
              status: { state: "completed" },
              // true when the vision model failed and the saved demo result was returned instead
              metadata: { fallback },
              artifacts: [{ artifactId: crypto.randomUUID(), parts: [{ kind: "data", data: output }] }],
            },
          });
        } catch (e) {
          console.error("reader-agent failed", e);
          return Response.json({ jsonrpc: "2.0", id: rpc.data.id, error: { code: -32603, message: "Internal error" } }, { status: 500 });
        }
      },
    },
  },
});
