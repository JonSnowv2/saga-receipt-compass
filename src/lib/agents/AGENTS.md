## Agent rules
- Reader tries vision; demo calls have no retries and a 12s timeout, then saved fallback with `metadata.fallback`. Why: quota waits must not stall demos.
- A chat request with no intent gets the fixed `HELP` text. Why: the chat must not invent answers.
- Chat goal `resolve_all` walks `flagsToResolve(docs, true)` (critical first), then pending decisions; `resolve_flags` falls back to it when no critical flag is open. Why: every open item must be solvable from the chat.
