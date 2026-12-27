# ClickHouse Cluster (Docker Compose)

Self-contained Docker Compose setup for a local ClickHouse cluster with dynamic scale-out and scale-down.

## Architecture

- **Coordination**: 3-node standalone ClickHouse Keeper ensemble (`clickhouse-keeper-1..3`, Raft quorum on port `9234`, client TCP on port `9181`). Decoupled from ClickHouse Server nodes so scaling server replicas never disturbs Keeper quorum.
- **ClickHouse Server**: 1 shard x N replicas (default `3`: `clickhouse-node-1..3`), configured with `internal_replication=true`, shared `<secret>`, macros (`{cluster}`, `{shard}`, `{replica}`), and default `ReplicatedMergeTree` paths.
- **Dynamic Scaling**: Scripts regenerate `./generated/docker-compose.nodes.yml` and per-node `./generated/config/node-<i>/` directories, apply changes via Docker Compose, and live-reload cluster configuration (`SYSTEM RELOAD CONFIG`) without restarting existing nodes.

## Prerequisites

- Docker Engine with Docker Compose v2 (`docker compose`)
- Bash 4+

## Directory Layout

```text
clickhouse-cluster/
├── .env.example                 # Environment template
├── docker-compose.yml           # Static 3-node ClickHouse Keeper ensemble + network
├── config/
│   ├── keeper/                  # Static Raft configs for keeper-1..3
│   └── server/common.xml        # Shared server config (Keeper endpoints, DDL, defaults)
├── generated/                   # Auto-generated compose + per-node configs (gitignored)
└── scripts/
    ├── compose-up.sh            # Start cluster (default 3 nodes, or --nodes N)
    ├── compose-down.sh          # Stop cluster (-v|--volumes, --reset)
    ├── scale-out.sh             # Add replica node(s) live
    ├── scale-down.sh            # Remove replica node(s) live
    ├── status.sh                # Inspect containers, system.clusters, and Keeper
    ├── test.sh                  # End-to-end CRUD + replication verification across all nodes
    ├── container/               # Mounted container healthcheck scripts
    ├── shared/                  # Reusable helper functions (one function per file)
    └── subs/                    # Sub-stage scripts for generation and cluster ops
```

## Quick Start

1. (Optional) Customize settings:
   ```bash
   cd clickhouse-cluster
   cp .env.example .env
   ```

2. Start the 3-node cluster:
   ```bash
   ./scripts/compose-up.sh
   ```

3. Verify cluster and Keeper status, then run the CRUD replication test:
   ```bash
   ./scripts/status.sh
   ./scripts/test.sh
   ```

4. Connect to any node:
   ```bash
   # HTTP interface (node 1)
   curl "http://localhost:8123/?query=SELECT+hostName(),+version()"

   # Native CLI (node 1)
   docker compose -p clickhouse-cluster -f docker-compose.yml -f generated/docker-compose.nodes.yml \
     exec clickhouse-node-1 clickhouse-client
   ```

## Port Mapping

Ports increment linearly from `HTTP_PORT_BASE` (`8123`) and `NATIVE_PORT_BASE` (`9000`):

| Service | HTTP Port | Native TCP Port |
| --- | --- | --- |
| `clickhouse-node-1` | `8123` | `9000` |
| `clickhouse-node-2` | `8124` | `9001` |
| `clickhouse-node-3` | `8125` | `9002` |
| `clickhouse-node-N` | `8123 + N - 1` | `9000 + N - 1` |

## Scripts Reference

### Start Cluster
```bash
# Start with current persisted node count (default 3)
./scripts/compose-up.sh

# Start with a specific node count
./scripts/compose-up.sh --nodes 4
```

### Scale Out
Adds new replica node(s), updates `cluster.xml`, starts only the new container(s), and live-reloads config on all running nodes:
```bash
# Add 1 node (e.g. 3 -> 4)
./scripts/scale-out.sh

# Add 2 nodes (e.g. 3 -> 5)
./scripts/scale-out.sh 2

# Scale out to an exact total
./scripts/scale-out.sh --to 6
```

### Scale Down
Updates `cluster.xml` and reloads remaining nodes first, then stops and removes the highest-numbered node(s) (minimum 1 node):
```bash
# Remove 1 node (e.g. 4 -> 3)
./scripts/scale-down.sh

# Remove 2 nodes (e.g. 5 -> 3)
./scripts/scale-down.sh 2

# Scale down to an exact total
./scripts/scale-down.sh --to 2

# Remove node(s) and also delete their Docker data volumes
./scripts/scale-down.sh 1 --purge-volumes
```

### Status
```bash
./scripts/status.sh
```

### Test Cluster (CRUD & Replication)
Creates an isolated test database (`ch_cluster_crud_test`), inserts from multiple nodes, runs `UPDATE` and `DELETE` mutations, verifies identical results on every active replica, and drops the test database automatically on exit:
```bash
# Run full CRUD replication test and clean up
./scripts/test.sh

# Keep the test database afterwards for manual inspection
./scripts/test.sh --keep

# Use a custom test database name
./scripts/test.sh --db my_crud_check
```

### Stop Cluster
```bash
# Stop containers (preserves data volumes and node count)
./scripts/compose-down.sh

# Stop containers and delete all data volumes
./scripts/compose-down.sh -v

# Stop containers, delete volumes, and reset generated files back to default 3 nodes
./scripts/compose-down.sh -v --reset
```

## Verifying Replication

### Option A: Replicated Database (Recommended for Dynamic Scale-Out)

Using `ENGINE = Replicated` lets a newly scaled-out node automatically sync all existing tables and data as soon as you attach it to the database:

```sql
-- Run on clickhouse-node-1
CREATE DATABASE demo ON CLUSTER ch_cluster
ENGINE = Replicated('/clickhouse/databases/demo', '{shard}', '{replica}');

CREATE TABLE demo.events
(
    id UInt64,
    created_at DateTime DEFAULT now(),
    payload String
)
ENGINE = ReplicatedMergeTree
ORDER BY id;

INSERT INTO demo.events (id, payload) VALUES (1, 'hello'), (2, 'cluster');
```

Query from `clickhouse-node-2` or `clickhouse-node-3` (`http://localhost:8124` or `8125`):
```sql
SELECT hostName(), * FROM demo.events ORDER BY id;
```

After running `./scripts/scale-out.sh` to add `clickhouse-node-4`, run once on `clickhouse-node-4` to join the replicated database and pull all tables + data automatically:
```sql
CREATE DATABASE IF NOT EXISTS demo
ENGINE = Replicated('/clickhouse/databases/demo', '{shard}', '{replica}');
```

### Option B: Standard `ON CLUSTER` ReplicatedMergeTree

```sql
CREATE TABLE default.logs ON CLUSTER ch_cluster
(
    ts DateTime DEFAULT now(),
    level LowCardinality(String),
    message String
)
ENGINE = ReplicatedMergeTree
ORDER BY ts;

INSERT INTO default.logs (level, message) VALUES ('INFO', 'replicated across all nodes');
```

## Scaling Notes

- **Scale-out**: Existing nodes stay online without restarting. `system.clusters` updates immediately after `SYSTEM RELOAD CONFIG`.
- **Scale-down**: By default, removed nodes' Docker volumes are retained so scaling back out recovers local state quickly. Pass `--purge-volumes` to delete them.
- **Retiring ReplicatedMergeTree replicas permanently**: If you permanently remove a replica (e.g. `clickhouse-node-4`) and want to clear its stale metadata from ClickHouse Keeper, run on any remaining node:
  ```sql
  SYSTEM DROP REPLICA 'clickhouse-node-4' FROM DATABASE demo;
  ```

## Configuration (`.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `COMPOSE_PROJECT_NAME` | `clickhouse-cluster` | Docker Compose project prefix |
| `CLICKHOUSE_IMAGE` | `clickhouse/clickhouse-server:24.8` | ClickHouse Server image |
| `CLICKHOUSE_KEEPER_IMAGE` | `clickhouse/clickhouse-keeper:24.8` | ClickHouse Keeper image |
| `CLUSTER_NAME` | `ch_cluster` | Logical cluster name in `remote_servers` |
| `DEFAULT_NODE_COUNT` | `3` | Initial replica count when no state exists |
| `HTTP_PORT_BASE` | `8123` | Host HTTP port for `clickhouse-node-1` |
| `NATIVE_PORT_BASE` | `9000` | Host Native TCP port for `clickhouse-node-1` |
| `CLICKHOUSE_DB` | `default` | Initial database name |
| `CLICKHOUSE_USER` | `default` | Client username |
| `CLICKHOUSE_PASSWORD` | *(empty)* | Client password |
| `CLICKHOUSE_CLUSTER_SECRET` | `ch_cluster_local_secret` | Inter-node cluster authentication secret |

## Moving to a Standalone Repository

This directory has no external dependencies on the parent repository. To move it to its own repo:

```bash
cp -r ./clickhouse-cluster /path/to/new-clickhouse-cluster
cd /path/to/new-clickhouse-cluster
git init
```
