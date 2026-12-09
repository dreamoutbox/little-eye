# Why `session_id` and `anon_id` Are Different

They represent two different scopes:

- **`anon_id`** (persisted in `localStorage`): identifies the **browser/visitor across visits and tabs**. Before login it is a random UUID, and when `recorder.identify(userId)` runs, the `identities` table maps that `anon_id` to `user_id` so earlier anonymous sessions and new sessions in that browser resolve to the same person.
- **`session_id`** (persisted in `sessionStorage`): identifies **one single tab visit / replay timeline**. If the user opens a second tab or closes the browser and returns tomorrow, `anon_id` stays the same while a new `session_id` is created for the new recording. If `anon_id` and `session_id` were the same, returning visits or two open tabs would merge into one broken replay stream.

## Scope Summary

| Identifier | Storage | Lifetime / Scope | Purpose |
|---|---|---|---|
| `anon_id` | `localStorage` | Browser / device across tabs and visits | Links anonymous activity to `user_id` via `identities` |
| `session_id` | `sessionStorage` | Single tab visit (survives reload, isolated per tab) | Partition key and replay stream identifier in `trace_events` |
| `user_id` | In-memory + `identities` | Set after `recorder.identify(userId)` | Authenticated user label resolved across sessions for an `anon_id` |
