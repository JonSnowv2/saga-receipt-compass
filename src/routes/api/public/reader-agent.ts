import { createFileRoute } from "@tanstack/react-router";
import { isLocalAgentRequest } from "@/lib/agents/local-config";

// Reader agent (A2A server); authorization and the answer are in handleReader.
export const Route = createFileRoute("/api/public/reader-agent")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const local = isLocalAgentRequest(import.meta.env.DEV, request.url, Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]));
        const { handleReader } = await import("@/lib/agents/reader-a2a.server");
        return handleReader(request, local);
      },
    },
  },
});
