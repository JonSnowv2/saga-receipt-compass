<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Routing is TanStack Router (the stack's fixed router), standing in for react-router in the brief's allowed-library list. Why: other routers are not supported here.
- App UI uses only the brief's allowed libraries; dialogs, drawers, buttons and chips are hand-written in `src/components/ui-kit.tsx`, not the shadcn/Radix files in `src/components/ui`. Why: the brief restricts libraries.
- The login is a cosmetic browser flag, so pages load data in the browser with `useQuery` after the gate in `__root.tsx`, through the functions in `src/lib/data.ts`. Why: there is no session the server could read.
- Pure receipt rules (status display, sort order, SAGA XML) live in `src/lib/receipts.ts` and `src/lib/saga.ts` with no network imports, tested in `src/test/receipts.test.ts`. Why: tests must run without a backend.
- The fields of a SAGA `<Linie>` are defined once, in `SAGA_LINE_FIELDS`. Why: the brief requires one constant.
- Code checks C1–C3 are implemented once, in `runCodeChecks` (`src/lib/checks.ts`), and called from both the verifier and after a field edit. Why: the user requires one shared implementation.
- The agents are server routes: the hosted reader requires the service-key bearer, development loopback requests require LOCAL_AGENT_TOKEN, and the verifier retains its public-key check. Why: local execution must not bypass hosted authorization.
- Agent database access is created inside authorized handlers through database.server.ts: hosted runs use the generated admin client, local runs use the publishable client under anonymous demo policies. Why: Cloud service keys are unavailable locally.
- Local server settings are loaded through a serve-only Vite plugin; .env.example contains public configuration and empty secret fields. Why: local secrets must never enter browser bundles or Git.
- Groq is called only from `src/lib/agents/groq.server.ts` with `GROQ_API_KEY`; model ids live there. Why: the key must never reach the browser.
- The browser starts every run through `startAgent` in `src/components/app-context.tsx` (`@ag-ui/client` HttpAgent, queued one at a time); STATE_DELTA events refresh queries. Why: one place owns run state, log and approval cards.
- The verifier never rejects, exports or deletes, writes client data only as a new learned profile version, and sets "approved" in one place only: applying the accountant's `approve_export` click in `chat.server.ts`. Why: decisions stay with the human.
- Chat (`mode:"chat"` on the verifier endpoint, `src/lib/agents/chat.server.ts`): the text model only returns intent + reply; steps are code, saved in `chat_tasks`; a run never waits for a human — it sends a card and ends, and the click starts a new run that reads the step from `chat_tasks`. Why: cards must work after a reload and the AI must not drive actions.
- Chat cards are A2UI v0.8 messages built by pure functions in `src/lib/a2ui.ts`, sent as AG-UI CUSTOM `a2ui` events and drawn by `src/components/A2ui.tsx`; chat replies are CUSTOM `chat`, and CUSTOM `export` asks the browser to build the ZIP. Why: one protocol path, testable without a backend.
- The SAGA ZIP is built in the browser by `exportSaga` (`src/lib/export.ts`), shared by the Export screen and the chat. Why: one export implementation.
- The upload form is `UploadForm` in `UploadDialog.tsx`, shared by the dialog and the chat's FilePicker card. Why: one upload path.
- Client search (`matchesClient`), Panou counts and order (`panelCounts`, `sortForPanel`) and the C2 match (`matchingInvoice` in `src/lib/checks.ts`) are pure functions shared by every screen that needs them. Why: one rule, one place, testable without a backend.
- Revizuire and Facturi pick their client through `useClient` + `ClientSelect` (`src/components/ClientSelect.tsx`): URL `client` param first, then the last client stored in the browser. Why: the selection must be linkable and remembered.
- The reader always calls the vision model; the saved demo result is only a fallback after a failure, reported as `result.metadata.fallback` in the A2A response. Why: the user wants the read to be real in demo mode too.
- A2A exchanges reach the agent panel as AG-UI CUSTOM events named `a2a` ({title, json}); the request copy has the image link cut before its token. Why: the panel shows the protocol without exposing temporary access links.
- Uploaded photos are resized in the browser (`toJpeg` in `UploadDialog.tsx`) before storage; generated demo receipts stay PNG. Why: phone photos are large, demo images are already small.
- SAGA ZIP names are generated by the pure `sagaArchiveName` helper and tested alongside XML rules. Why: archive naming must not imply a fixed accounting month.
- The demo reset is `resetDemo` in `src/lib/data.ts` (browser, anonymous access), wrapped by `resetDemo` in `app-context.tsx`, which also empties the chat, open questions and agent log. Why: one reset path, and browser-kept cards would point at deleted receipts.
- A process run reads and judges up to `CONCURRENCY` receipts at a time (`pooled` in `verifier.server.ts`); code checks run one by one in upload order between the two. Why: AI calls dominate the time, and C3 compares a receipt with earlier ones.
- Browser code that needs fresh data while an agent run is active calls `loadClients`/`loadDocs` (`src/lib/data.ts`) directly, never `queryClient.fetchQuery`. Why: the run's refreshes cancel cached fetches (this broke the chat export).
- On Asistent the activity feed shows plain lines only unless "Arată detalii tehnice (A2A)" is ticked, sits beside the chat from `xl` up and opens over it below; the menu is icons-only below `md`. Why: the chat must keep its size on small windows.
