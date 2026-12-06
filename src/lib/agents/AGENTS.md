## Agent rules
- Reader tries vision; demo calls have no retries and a 12s timeout, then saved fallback with `metadata.fallback`. Why: quota waits must not stall demos.
- A chat request with no intent gets the fixed `HELP` text. Why: the chat must not invent answers.
- Chat goal `resolve_all` walks `flagsToResolve(docs, true)` (critical first), then pending decisions; `resolve_flags` falls back to it when no critical flag is open. Why: every open item must be solvable from the chat.
- A failed AI call never marks a receipt "error" or ends a run with an error: judgement retries once then leaves the receipt for manual review, a note that cannot be learned stays saved on the flag, and chat intent falls back to `HELP`. Why: the accountant's action must always complete.
