# PLAN: little-eye — User Trace Recording & Replay System

Rust workspace (ingest server, Kafka consumer, API backend) + ClickHouse + React
dashboard with rrweb-player replay + framework-agnostic JS recorder built on rrweb.

## Decisions (resolved from prior unknowns)

- **Kafka message size**: split at the producer (`ingest-server`), not the frontend. One HTTP batch may become multiple Kafka messages.
- **rrweb event interleaving**: console/network captured via rrweb's `addCustomEvent` API so they flow through the same `emit` callback as DOM events — rrweb timestamps and orders them itself, no separate out-of-band stream.
- **ClickHouse delete**: support per-session deletion via async `ALTER TABLE ... DELETE` mutation (GDPR-style, admin-triggered, not high-frequency) — no engine change needed, stays `MergeTree`.
- **Auth**: dashboard ↔ api-server secured with a static API key (`X-API-Key` header), v1-grade only.
- **Kafka partitions**: start at 6 — divides evenly for consumer group sizes of 1/2/3/6, cheap to raise later, partition count cannot be decreased so avoid over-provisioning before load is measured.
- **Anonymous ingestion**: `ingest-server` accepts unauthenticated trace traffic. Identity is a client-generated `anon_id` (random UUID, persisted in `localStorage`, stable per browser/device) by default, upgraded to `user_id` via an `identify()` call once the app knows who's logged in. Client IP (v4, v6 if present) is still captured on every event — not as the identity key, but as a secondary signal for rate limiting and optional geoIP/analytics. No write-side API key (per earlier flag).
- **Abuse prevention**: generous per-IP rate limit on `ingest-server` (`tower_governor`/`governor` crate) — IP is the right key for rate limiting regardless of identity model, since it's the one thing tied to the actual network connection.

## Architecture summary

```
[Frontend recorder (rrweb-based)]
        |  HTTP POST (batched events)
        v
[crate: ingest-server]  (axum, receives trace batches)
        |  produce
        v
[Kafka topic: trace-events]
        |  consume (batched)
        v
[crate: trace-consumer]  (bulk insert)
        |
        v
[ClickHouse: trace_events table]
        ^
        |  query
[crate: api-server]  (axum, serves dashboard API)
        ^
        |  REST
[React dashboard]  (session list, analytics, rrweb-player replay)
```

Workspace layout:
```
little-eye/
  Cargo.toml                 # workspace root
  crates/
    ingest-server/
    trace-consumer/
    api-server/
    trace-core/               # shared types: TraceEvent enum, serde models, Kafka topic constants
  frontend/
    recorder/                 # framework-agnostic JS/TS recorder package
    dashboard/                # React admin/dev dashboard
  test-apps/
    static-todo/              # plain HTML+JS todo app
    react-todo/                # React todo app
  docker/
    docker-compose.yml
    ingest-server.Dockerfile
    trace-consumer.Dockerfile
    api-server.Dockerfile
  scripts/
    dev-up.sh
    dev-down.sh
    dev-logs.sh
    build-images.sh
    ...
```

---

### Phase 1: Workspace scaffold + shared types [STATUS: DONE]
- Goal: Rust workspace builds with empty crates and shared trace event schema.
- Tasks:
  - [x] `cargo new --lib` for `trace-core`, `cargo new --bin` for `ingest-server`, `trace-consumer`, `api-server`
  - [x] Root `Cargo.toml` with `[workspace] members = [...]`, shared dependency versions via `[workspace.dependencies]`
  - [x] Define `trace-core` event schema: `TraceEvent` enum (Snapshot, Mutation, Input, Console, Network), `serde::{Serialize, Deserialize}`, session/session-event IDs as UUID
  - [x] Define session identity shape: `anon_id: String` (client-generated UUID, always present) + `user_id: Option<String>` (app-supplied, set after `identify()`) + `ip_address: IpAddr` (v4 or v6, secondary signal — rate limiting/geoIP, not identity)
  - [x] Define an `IdentifyEvent` variant (or sibling message type) carrying `{ anon_id, user_id, timestamp }`, produced whenever the frontend calls `identify()`
  - [x] Define Kafka topic name + partition key convention (partition by `session_id`) as constants in `trace-core`
  - [x] Add `.gitignore`, root `README.md` stub
- Done when: `cargo build --workspace` succeeds with 4 crates, no business logic yet.

---

### Phase 2: ClickHouse schema + Kafka docker-compose foundation [STATUS: DONE]
- Goal: ClickHouse + Kafka (KRaft) running locally via compose, schema applied.
- Tasks:
  - [x] `docker/docker-compose.yml`: ClickHouse, Kafka (KRaft mode, no Zookeeper needed on modern images), Kafka UI (optional, for dev debugging topics)
  - [x] ClickHouse init SQL (`docker/clickhouse-init/`):
    - `trace_events` table (MergeTree, `ORDER BY (session_id, timestamp)`, `PARTITION BY toYYYYMM(timestamp)`, TTL)
    - `sessions` table (session_id, anon_id, start/end time, user agent, url, summary stats, `deleted_at Nullable(DateTime)`, `user_id Nullable(String)`, `ip_address String`)
    - `identities` table (`ReplacingMergeTree` keyed by `anon_id`, columns `anon_id, user_id, updated_at`, `ORDER BY anon_id`) — the anon→user alias mapping; `ReplacingMergeTree` means the latest `identify()` call per `anon_id` wins on merge, with `FINAL`/`argMax` used at query time for the current mapping
  - [x] Mount init SQL into ClickHouse container's auto-init directory
  - [x] `scripts/dev-up.sh` / `scripts/dev-down.sh`: wrap `docker compose up -d` / `down`, with `-v` flag option for volume wipe
  - [x] `scripts/dev-logs.sh <service>`: wraps `docker compose logs -f`
  - [x] `scripts/create-topic.sh`: create `trace-events` topic with **6 partitions** via kafka CLI inside container
- Done when: `./scripts/dev-up.sh` brings up Kafka + ClickHouse, `trace_events` table exists and is queryable, topic exists.

---

### Phase 3: ingest-server (axum, receive + produce to Kafka) [STATUS: DONE]
- Goal: HTTP endpoint accepts a batch of trace events from frontend, validates, publishes to Kafka.
- Tasks:
  - [x] `POST /v1/trace` endpoint: accepts JSON body (`{ session_id, anon_id, user_id: Option<String>, events: [TraceEvent] }`) — no auth required, anonymous traffic allowed by design; `anon_id` always present, `user_id` present only after the frontend has called `identify()`
  - [x] **Client IP extraction**: read real client IP from `X-Forwarded-For`/`X-Real-IP` when behind a proxy (configurable trusted-proxy allowlist), else `ConnectInfo` peer addr; handle both IPv4 and IPv6 (`std::net::IpAddr` covers both natively — no special-casing needed beyond parsing). This IP becomes the anonymous identifier whenever `user_id` is absent.
  - [x] **Rate limiting middleware**, keyed by client IP, generous limits for v1 (e.g. `governor`/`tower_governor` crate — token bucket, something like 1000 req/min burst 200, tune later from real traffic, not guessed precision); returns `429` when exceeded, no IP banning/blocklist logic yet
  - [x] Basic request validation (non-empty batch, overall size cap at the HTTP layer, reject malformed session_id)
  - [x] Kafka producer setup (`rdkafka` crate), keyed by `session_id` for partition affinity — message payload carries both `user_id` (if present) and resolved `ip_address` alongside events
  - [x] **Batch splitting**: before producing, chunk `events` into multiple Kafka messages so each stays under a safe margin of `message.max.bytes` (e.g. 900KB default margin); one HTTP request may yield N Kafka messages — all share the same `session_id` key, no ordering metadata needed since each event already carries its own timestamp
  - [x] Health check endpoint `/healthz`
  - [x] CORS config (frontend recorder runs on arbitrary origins — needs permissive or configurable CORS)
  - [x] Structured logging (`tracing` crate), config via env vars (Kafka brokers, bind addr)
  - [x] Dockerfile for `ingest-server` (multi-stage build, `cargo-chef` for layer caching)
- Done when: `curl -X POST localhost:PORT/v1/trace` with a sample batch (no auth header) results in a message visible in the Kafka topic (verify via `kcat`/Kafka UI) carrying the resolved `ip_address`; requests without `user_id` still succeed; exceeding the rate limit from one IP returns `429` while a different IP is unaffected.

---

### Phase 4: trace-consumer (bulk Kafka consumer -> ClickHouse) [STATUS: DONE]
- Goal: Consumer batches messages by size/time, bulk-inserts into ClickHouse, commits offsets only after successful write.
- Tasks:
  - [x] Kafka consumer setup (`rdkafka` `StreamConsumer`), `enable.auto.commit=false`
  - [x] Batch accumulator: flush on `N` messages OR `interval` elapsed (`tokio::select!` with `tokio::time::interval`), per earlier design
  - [x] ClickHouse bulk insert via `clickhouse` crate (native batch insert API, not row-by-row)
  - [x] Route `IdentifyEvent` messages to the `identities` table (insert, not update — `ReplacingMergeTree` handles de-dup on merge) separately from the `trace_events` bulk insert path
  - [x] Manual offset commit after confirmed successful insert; on insert failure, log + retry (do not commit, do not drop)
  - [x] Graceful shutdown: flush in-flight batch on SIGTERM before exit
  - [x] Dockerfile for `trace-consumer`
- Done when: Posting events through `ingest-server` results in rows appearing in ClickHouse `trace_events` within the flush interval; killing/restarting consumer does not duplicate or lose committed data under normal test.

---

### Phase 5: docker-compose integration of Rust services [STATUS: DONE]
- Goal: All three Rust services + Kafka + ClickHouse run together via one compose command.
- Tasks:
  - [x] Add `ingest-server`, `trace-consumer`, `api-server` (stub for now) services to `docker-compose.yml`, built from their Dockerfiles
  - [x] Wire env vars/service names for inter-container networking (Kafka broker address, ClickHouse address)
  - [x] `scripts/build-images.sh`: build all three images
  - [x] `scripts/dev-up.sh` updated to include `--build` option
  - [x] Verify restart/dependency ordering (`depends_on` + healthchecks so Rust services wait for Kafka/ClickHouse readiness)
- Done when: `./scripts/dev-up.sh` from clean state brings up the full backend stack and a manual curl→Kafka→ClickHouse round trip works end-to-end in containers (not just on host).

---

### Phase 6: api-server (axum, query API for dashboard) [STATUS: DONE]
- Goal: REST API serving session list, session detail/event stream, basic aggregate stats, from ClickHouse.
- Tasks:
  - [x] `GET /v1/sessions` — paginated list (session_id, anon_id, start/end time, url, event count, error count); resolves `user_id` via a lookup against the `identities` table (not just the `sessions.user_id` column) so a session that started anonymous and was `identify()`-ed mid-session still shows the real user
  - [x] `GET /v1/sessions/:id/events` — ordered event stream for one session (this is the replay feed — must return events in the exact order/shape rrweb-player expects)
  - [x] `GET /v1/stats/summary` — basic aggregates (sessions per day, error rate, etc.) — simple ClickHouse `GROUP BY` queries
  - [x] `DELETE /v1/sessions/:id` — issues async `ALTER TABLE trace_events DELETE WHERE session_id = :id` mutation against ClickHouse, plus sets `deleted_at` on the `sessions` row synchronously (so it drops from listings immediately even though the underlying event rows are purged asynchronously by the mutation)
  - [x] **API key auth middleware** (tower `Layer`): validates `X-API-Key` header against configured key(s) (env var for v1 — a proper key-management table is future work), applied to all routes
  - [x] CORS config for dashboard origin
  - [x] Dockerfile + add to docker-compose
- Done when: dashboard-shaped JSON is returned for a live session recorded in Phase 4/5's test data; requests without a valid API key are rejected with 401; `DELETE /v1/sessions/:id` removes the session from listings and its events are gone from ClickHouse after the mutation completes.

---

### Phase 7: Frontend recorder core (framework-agnostic, rrweb-based) [STATUS: TODO]
- Goal: One TS package wrapping `rrweb.record()`, batching events, POSTing to `ingest-server`, built to ESM/CJS/IIFE.
- Tasks:
  - [ ] `frontend/recorder` package: add `rrweb` as dependency
  - [ ] `TraceRecorder` class: wraps `rrweb.record({ emit })`, buffers emitted events, exposes `start()`/`stop()`
  - [ ] Batching logic: flush buffer to `ingest-server` via `fetch` on size/time threshold, final flush via `navigator.sendBeacon` on `visibilitychange`/`beforeunload`
  - [ ] Console/network capture: patch `console.*` and `fetch`/`XHR`, emit via rrweb's `record.addCustomEvent(tag, payload)` API — this routes them through the same `emit` callback as DOM/mutation events, so rrweb itself timestamps and orders everything on one timeline (no separate stream to reconcile)
  - [ ] `anon_id` generation: random UUID on first load, persisted in `localStorage` (not `sessionStorage` — must survive across sessions/tabs to track the same returning anonymous visitor), read-or-create on every init
  - [ ] Config: `endpoint`, `session_id` generation (UUID, persisted in sessionStorage so a page reload continues the same session), sampling/mask options passthrough to rrweb
  - [ ] `identify(userId)` method: sets `user_id` for all subsequent batches in-memory, and immediately emits one `IdentifyEvent` (`{ anon_id, user_id }`) so the backend can alias historical `anon_id` activity to the real user — e.g. `if (user) { recorder.identify(user.id) }` called post-login
  - [ ] Every outgoing batch always carries `anon_id`; carries `user_id` only after `identify()` has been called
  - [ ] Build tooling: `tsup` config producing `recorder.esm.js`, `recorder.cjs.js`, `recorder.global.js` (IIFE, `window.TraceRecorder`)
  - [ ] Package README with both import styles (ESM import vs `<script src>`)
- Done when: Loading the IIFE build via `<script>` on a blank HTML page and calling `TraceRecorder.init({endpoint}).start()` results in trace events reaching ClickHouse end-to-end, tagged with a stable `anon_id` that persists across a page reload; calling `.identify('user-123')` produces a row in the `identities` table linking that `anon_id` to the user.

---

### Phase 8: React admin/dev dashboard + replay [STATUS: TODO]
- Goal: React app listing sessions and replaying one via rrweb-player, backed by `api-server`.
- Tasks:
  - [ ] Scaffold `frontend/dashboard` (Vite + React + TS)
  - [ ] Sessions list view: table from `GET /v1/sessions`, pagination, basic filters (date range, has-errors); shows `user_id` when known, else falls back to showing `anon_id` (truncated) so anonymous sessions are still distinguishable from each other
  - [ ] Session detail/replay view: fetch `GET /v1/sessions/:id/events`, feed into `rrweb-player` component
  - [ ] Console/network side panel synced to replay playback time (read the custom event types emitted in Phase 7)
  - [ ] Basic summary/stats page using `GET /v1/stats/summary`
  - [ ] Delete-session action wired to `DELETE /v1/sessions/:id`, with confirm prompt
  - [ ] API key handling: simple settings screen to input/store the key (localStorage), attached as `X-API-Key` on every request — dev-grade only, flag for real auth before any non-local deploy
  - [ ] Dockerize dashboard (static build, nginx) and add to docker-compose (optional at this stage — can also run via `npm run dev` locally)
- Done when: Opening the dashboard, selecting a session recorded from a test app (Phase 9), and clicking "replay" visually reconstructs that session's DOM interactions with console/network panel in sync.

---

### Phase 9: Test apps — static HTML + React todo [STATUS: TODO]
- Goal: Two minimal todo apps to validate the recorder end-to-end in both integration styles.
- Tasks:
  - [ ] `test-apps/static-todo`: plain HTML/CSS/vanilla JS todo list, recorder loaded via `<script src="recorder.global.js">`
  - [ ] `test-apps/react-todo`: Vite + React todo list, recorder imported as ESM package
  - [ ] Both wired to point at local `ingest-server` endpoint
  - [ ] Manual test pass: add/complete/delete todos, trigger a deliberate `console.error` and a failed `fetch` call in each app, verify both show up correctly in dashboard replay + side panel
- Done when: Both test apps produce replayable sessions in the dashboard with correctly ordered DOM mutations, console entries, and network entries.

---

## Unknowns, risks, assumptions

- **ClickHouse `ALTER ... DELETE` is an async mutation**, not immediate — large `trace_events` partitions may take time to purge after a delete request. The `sessions.deleted_at` flag hides it from the UI instantly; underlying storage reclaim lags behind. Acceptable for v1, revisit if compliance requires guaranteed-immediate purge.
- **Static API key auth is dev-grade** — single shared secret via env var, no per-user keys, no rotation, no rate limiting. Must be replaced before any non-local/production deployment.
- **Kafka partition count (6)** is a reasoned starting point, not load-tested — revisit once real traffic volume is known; can only be increased, not decreased, later.
- **`ingest-server` has no write-side auth** — anonymous ingestion is intentional per this plan's design, not an oversight. The rate limit is the only abuse control; revisit if abuse patterns beyond simple flood (e.g. distributed low-rate spam) show up.
- **`X-Forwarded-For` is spoofable** unless the trusted-proxy allowlist is configured correctly — if `ingest-server` is ever placed directly on the public internet without a real proxy in front, trust only `ConnectInfo`, not the header, or rate limiting becomes bypassable.
- **Rate limit numbers (1000/min, burst 200) are placeholders**, not derived from real traffic — tune once actual recorder flush frequency × expected concurrent sessions is known.
- **`ReplacingMergeTree` dedup happens on background merge, not immediately** — querying `identities` right after an `identify()` call may briefly return stale/duplicate rows until merge runs; use `FINAL` or `argMax(user_id, updated_at)` at query time in `api-server` to get correct results without waiting on merges (slower query, correct result — acceptable at this scale).
