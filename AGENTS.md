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
- No AI calls or edge functions until the user sends Part 2; `runCodeChecks` in `src/lib/checks.ts` and the agent state in `src/components/app-context.tsx` are the hooks for it. Why: the user asked for Part 1 only.
