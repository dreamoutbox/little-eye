# little-eye

User trace recording and session replay system built with Rust, Kafka, ClickHouse, and React (`rrweb`).

## Architecture

```mermaid
flowchart TD
    recorder["Frontend recorder (rrweb)"]
    ingest["ingest-server (axum)"]
    kafka["Kafka: trace-events (keyed by session_id)"]
    consumer["trace-consumer"]
    clickhouse[("ClickHouse (trace_events, sessions, identities)")]
    api["api-server (axum)"]
    dashboard["React dashboard (rrweb-player)"]

    recorder -->|"HTTP POST /v1/trace"| ingest
    ingest --> kafka
    kafka --> consumer
    consumer -->|"Bulk insert"| clickhouse
    clickhouse --> api
    api -->|"REST API (X-API-Key authenticated)"| dashboard
```

## Workspace Layout

- `crates/trace-core`: Shared event schemas, identity models, and Kafka topic constants.
- `crates/ingest-server`: HTTP ingestion service accepting trace batches and producing to Kafka.
- `crates/trace-consumer`: Kafka consumer batch-inserting trace events and identity aliases into ClickHouse.
- `crates/api-server`: Authenticated query API serving session lists, event streams, and summary stats.

## Quickstart

Build the Rust workspace:

```bash
cargo build --workspace
```

Run tests and linter:

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

## Dev setup

### Docker Compose Files

Compose files live under `docker/` and are layered together by the helper scripts:

- `docker/docker-compose.base.yml`: Base infrastructure services — ClickHouse, Kafka (KRaft mode), and Kafka UI.
- `docker/docker-compose.dev.yml`: Core backend services under active development — `ingest-server`, `trace-consumer`, and `api-server` (using pre-built `little-eye/*:local` images connected to single-node ClickHouse).
- `docker/docker-compose.dev-cluster.yml`: Core backend services wired to an existing external ClickHouse cluster (`clickhouse-cluster_clickhouse_net`), disabling single-node ClickHouse.
- `docker/docker-compose.dashboard.yml`: Admin session-replay web dashboard (`dashboard`, served via nginx).
- `docker/docker-compose.demo-apps.yml`: Containerized demo applications (`demo-apps`, served via nginx at `/react-todo` and `/static-todo`) used for manual end-to-end trace testing.

### Scripts (`./scripts`)

- `scripts/dev-up.sh`: Ensures local images exist (or rebuilds all with `--build`), starts base infrastructure, initializes the Kafka topic, and brings up the single-node dev stack.
- `scripts/dev-down.sh`: Stops and removes containers in the single-node dev stack. Pass `-v` or `--volumes` to also remove ClickHouse and Kafka data volumes.
- `scripts/dev-cluster-up.sh`: Verifies the external ClickHouse cluster network, ensures/builds local images (`--build`), initializes the replicated ClickHouse schema and Kafka topic, and brings up the cluster dev stack.
- `scripts/dev-cluster-down.sh`: Stops and removes containers in the cluster dev stack without stopping the external ClickHouse cluster. Pass `-v` or `--volumes` to also remove local Kafka volumes.
- `scripts/dev-logs.sh`: Streams container logs (`logs -f`) for all services or specific service names (e.g. `./scripts/dev-logs.sh ingest-server trace-consumer`).
- `scripts/build-images.sh`: Builds local `little-eye/<service>:local` Docker images for all services (or specific service names passed as arguments).
- `scripts/shared/`: Reusable helper functions (one function per file): `run_dev_compose.sh`, `run_dev_cluster_compose.sh`, `get_image_ref.sh`, `log_info.sh`.
- `scripts/subs/`: Sub-stage scripts (one task per file): `subs/build/` (`build_image.sh`, `ensure_images.sh`), `subs/kafka/create_topic.sh`, and `subs/clickhouse/` (`check_cluster_network.sh`, `init_cluster_schema.sh`).

### Services, Ports, and URLs

| Service | Exposed Ports | URL |
| --- | --- | --- |
| `clickhouse` | `8123`, `9000` | `http://localhost:8123` (HTTP), `localhost:9000` (native) |
| `kafka` | `9092` | `localhost:9092` (Kafka broker) |
| `kafka-ui` | `8085` | `http://localhost:8085` |
| `ingest-server` | `3001` | `http://localhost:3001` (`/healthz`, `POST /v1/trace`, `POST /v1/identify`) |
| `trace-consumer` | none | internal worker (consumes Kafka -> inserts into ClickHouse) |
| `api-server` | `3002` | `http://localhost:3002` (`/healthz`, `/v1/*`, dev `X-API-Key: dev-api-key-change-me`) |
| `dashboard` | `3000` | `http://localhost:3000` (local Vite dev: `http://localhost:5173`) |
| `demo-apps` | `5174` | `http://localhost:5174/react-todo`, `http://localhost:5174/static-todo` |

### Development Workflow

1. **Start the full stack**

   ```bash
   ./scripts/dev-up.sh --build
   ```

   Open `http://localhost:5174/react-todo` or `http://localhost:5174/static-todo`, add/toggle todos, identify a user, and trigger a console error or failed fetch. Then open `http://localhost:3000` to browse and replay recorded sessions (default dev API key: `dev-api-key-change-me`).

2. **Iterate on Rust backend services locally**

   Keep base infrastructure running and stop the containerized service you want to run locally with `cargo`:

   ```bash
   docker compose -f docker/docker-compose.base.yml up -d --wait
   KAFKA_BROKERS=localhost:9092 cargo run -p ingest-server
   KAFKA_BROKERS=localhost:9092 CLICKHOUSE_URL=http://localhost:8123 cargo run -p trace-consumer
   CLICKHOUSE_URL=http://localhost:8123 API_KEYS=dev-api-key-change-me cargo run -p api-server
   ```

   Verify changes before committing:

   ```bash
   cargo test --workspace
   cargo clippy --workspace --all-targets -- -D warnings
   ```

3. **Iterate on frontend packages locally**

   - **Recorder (`frontend/recorder`)**: Build first whenever recorder code changes (tests and demo apps read `dist/`):
     ```bash
     cd frontend/recorder && npm ci && npm run typecheck && npm run build && npm run test
     ```
   - **Dashboard (`frontend/dashboard`)**: Run Vite HMR on `http://localhost:5173` (already allowed in `api-server` `CORS_ORIGINS`):
     ```bash
     cd frontend/dashboard && npm ci && npm run dev
     ```
   - **Demo apps standalone**: `cd test-apps/react-todo && npm run dev` (`http://localhost:5174`) or `cd test-apps/static-todo && npm run dev` (`http://localhost:5175`).

4. **Rebuild containers, inspect logs, and clean up**

   ```bash
   ./scripts/dev-up.sh --build          # rebuild and restart changed services
   ./scripts/dev-logs.sh ingest-server  # tail logs for one or more services
   ./scripts/dev-down.sh                # stop containers (keep volumes)
   ./scripts/dev-down.sh -v             # stop containers and wipe ClickHouse/Kafka data
   ```

## Kubernetes Operator & Helm Chart

- `operator/`: Go Kubernetes operator (kubebuilder / `controller-runtime`) managing the `littleeye.io/v1alpha1` `LittleEye` CRD (`ingest-server`, `trace-consumer`, `api-server`, `dashboard`, optional `demo-apps`, and Kafka/ClickHouse init Jobs).
- `charts/little-eye-operator/`: Helm chart installing the `LittleEye` CRD, RBAC, operator Deployment, and optional default `LittleEye` instance.
- `kubernetes-examples/`: Ready-to-run `kind` dev manifests (`kubernetes-examples/kind/`) and production reference manifests (`kubernetes-examples/production/`).

Deploy onto a local `kind` cluster (`kind create cluster`):

```bash
./scripts/k8s-kind-up.sh --build
./scripts/k8s-kind-port-forward.sh
```

Tear down:

```bash
./scripts/k8s-kind-down.sh
```

See `kubernetes-examples/README.md` for step-by-step Helm/kubectl commands and production configuration.


