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
- The reader's A2A handler is `handleReader` (`reader-a2a.server.ts`), shared by its route and the verifier, which calls it in-process when the HTTP answer is not JSON. Why: preview gateways block such calls.
- Agent database access comes from `database.server.ts` inside authorized handlers: admin client when hosted, publishable client locally. Why: Cloud service keys are unavailable locally.
- Local server settings load through a serve-only Vite plugin; `.env.example` has empty secret fields. Why: local secrets must never enter browser bundles or Git.
- Groq is called only from `src/lib/agents/groq.server.ts` with `GROQ_API_KEY`; model ids live there. Why: the key must never reach the browser.
- The browser starts every run through `startAgent` in `src/components/app-context.tsx` (`@ag-ui/client` HttpAgent, queued one at a time); STATE_DELTA events refresh queries. Why: one place owns run state, log and approval cards.
- Only an accountant's card click applied in `chat.server.ts` (`approve_export`, `resolve_flag`) approves, rejects or deletes; the verifier writes client data only as a learned profile version. Why: decisions stay with the human.
- Chat (`mode:"chat"`, `chat.server.ts`): the text model returns only intent + reply; steps are code, saved in `chat_tasks`; a run never waits — it sends a card and ends, and the click starts a new run. Why: cards must survive a reload and the AI must not drive actions.
- Chat cards are A2UI v0.8 messages from pure builders in `src/lib/a2ui.ts`, sent as AG-UI CUSTOM `a2ui` and drawn by `A2ui.tsx`; CUSTOM `chat` is a reply and CUSTOM `export` asks the browser for the ZIP. Why: one testable protocol path.
- The SAGA ZIP is built in the browser by `exportSaga` (`src/lib/export.ts`), shared by the Export screen and the chat. Why: one export implementation.
- The upload form is `UploadForm` in `UploadDialog.tsx`, shared by the dialog and the chat FilePicker card. Why: one upload path.
- Client search (`matchesClient`), Panou counts and order (`panelCounts`, `sortForPanel`) and the C2 match (`matchingInvoice` in `src/lib/checks.ts`) are pure functions shared by every screen that needs them. Why: one rule, one place, testable without a backend.
- Revizuire and Facturi pick their client through `useClient` + `ClientSelect` (`src/components/ClientSelect.tsx`): URL `client` param first, then the last client stored in the browser. Why: the selection must be linkable and remembered.
- Reader tries vision; demo calls have no retries and a 12s timeout, then saved fallback with `metadata.fallback`. Why: quota waits must not stall demos.
- A2A exchanges reach the agent panel as AG-UI CUSTOM `a2a` events ({title, json}), with the image link cut before its token. Why: show the protocol without exposing temporary links.
- Uploaded photos are resized in the browser (`toJpeg` in `UploadDialog.tsx`); demo receipts stay PNG. Why: phone photos are large.
- SAGA ZIP names come from the pure, tested `sagaArchiveName` helper. Why: archive naming must not imply a fixed accounting month.
- The demo reset is `resetDemo` in `src/lib/data.ts`, wrapped in `app-context.tsx`, which also empties the chat, open questions and agent log. Why: kept cards would point at deleted receipts.
- Runs read and judge `CONCURRENCY` receipts at once (`pooled`); code checks stay in upload order. Why: C3 needs earlier receipts.
- During a run the browser reads data with `loadClients`/`loadDocs`, not `fetchQuery`. Why: run refreshes cancel cached fetches.
- Receipt actions (`setStatus`, `deleteDoc`, `updateFlag`) live in `src/lib/actions.ts` with a database-client parameter, shared by screens and chat. Why: one implementation.
- The browser keeps the chat's current client (CUSTOM `client` event → `forwardedProps.client_id`); `pickClient` chooses it. Why: the server holds no conversation state.
- A chat request with no intent gets the fixed `HELP` text. Why: the chat must not invent answers.
- Chat goal `resolve_all` walks `flagsToResolve(docs, true)` (critical first), then pending decisions; `resolve_flags` falls back to it when no critical flag is open. Why: every open item must be solvable from the chat.
