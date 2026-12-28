# Why Standalone ClickHouse Keeper (Instead of Embedded AIO)

**Date:** 2026-12-28

## Summary

ClickHouse Server does support an embedded (all-in-one) ClickHouse Keeper mode via
`<keeper_server>` in server config, and a single non-replicated node needs no Keeper
at all. In `clickhouse-cluster`, we still run a dedicated 3-node `clickhouse-keeper`
ensemble so replica scaling, query load, and server restarts never disturb Raft
coordination quorum.

## Key points

- **What Keeper does**: coordinates `ReplicatedMergeTree` replication logs, part
  deduplication, `ON CLUSTER` distributed DDL (`/clickhouse/task_queue/ddl`), and
  cluster-wide `BACKUP` / `RESTORE`. It replaces Apache ZooKeeper using C++ Raft.
- **Embedded (AIO) mode exists**: `clickhouse-server` can run Keeper in-process by
  enabling `<keeper_server>` in its XML config. This works for small, fixed-topology
  setups.
- **Why standalone in `clickhouse-cluster`**:
  - **Safe dynamic scaling**: `scale-out.sh` and `scale-down.sh` add or remove
    `clickhouse-node-N` freely (down to 1 node). With embedded Keeper, removing a
    node that holds a Raft voter risks losing quorum or requires Raft membership
    reconfiguration.
  - **Fault and resource isolation**: heavy ClickHouse queries, merges, OOM kills,
    or server upgrades cannot starve Raft heartbeats or stall cluster metadata.
  - **Fixed 3-node Raft quorum**: Raft needs an odd voter count (3 tolerates 1
    failure). Keeping `clickhouse-keeper-1..3` static in
    `clickhouse-cluster/docker-compose.yml` decouples quorum from server replicas.
- **When AIO is enough**: local single-node dev (no Keeper needed if using plain
  `MergeTree`) or a fixed 3-node cluster with light, predictable load.

## Code / commands

```text
clickhouse-cluster/docker-compose.yml       # static clickhouse-keeper-1..3 (ports 9181/9234)
clickhouse-cluster/config/keeper/           # Raft voter configs (server_id 1..3)
clickhouse-cluster/config/server/common.xml # points server nodes at keeper-1..3:9181
```
