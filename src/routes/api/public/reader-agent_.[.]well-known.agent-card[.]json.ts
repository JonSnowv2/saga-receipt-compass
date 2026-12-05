import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/reader-agent_/.well-known/agent-card.json")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const host = request.headers.get("x-forwarded-host") ?? url.host;
        const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
        return Response.json({
          name: "Termen Reader",
          description: "Extrage date din bonuri fiscale românești",
          url: `${proto}://${host}/api/public/reader-agent`,
          version: "1.0",
          capabilities: { streaming: false },
          defaultInputModes: ["application/json"],
          defaultOutputModes: ["application/json"],
          skills: [{ id: "extract_receipt", name: "Extragere bon fiscal" }],
        });
      },
    },
  },
});
