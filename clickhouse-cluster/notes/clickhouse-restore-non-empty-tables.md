# ClickHouse `RESTORE` on Non-Empty Tables (`CANNOT_RESTORE_TABLE`)

**Date:** 2026-12-28

## Summary

Running `backup.sh load <name>` (which defaults to `RESTORE ALL`) against a cluster
whose tables already contain rows fails with ClickHouse error 608
(`CANNOT_RESTORE_TABLE`). ClickHouse blocks restoring into populated tables by
default to avoid silent overwrites or duplicate rows.

## Key points

- **Clean database overwrite (recommended)**: target a specific database with
  `--db <name> --drop-existing` so existing data is dropped synchronously
  (`ON CLUSTER ... SYNC`) before restoring.
- **Merge into existing tables**: `--allow-non-empty` passes
  `allow_non_empty_tables = true` to ClickHouse `RESTORE`, which appends restored
  parts into populated tables and can create duplicate rows if data overlaps.
- **Full cluster restore (`--all`)**: drop existing user databases first (e.g.,
  `DROP DATABASE IF EXISTS <db> ON CLUSTER ch_cluster SYNC`), then run
  `backup.sh load <name>`.
- **Local RustFS volume caveat**: do not run `compose-down.sh -v` to clear tables
  when backups live in local `rustfs`, because `-v` also deletes the `rustfs_data`
  volume.

## Code / commands

```bash
# Replace a single database cleanly
./clickhouse-cluster/scripts/backup.sh load <backup_name> \
  --db little_eye \
  --drop-existing

# Append into existing non-empty tables (may duplicate rows)
./clickhouse-cluster/scripts/backup.sh load <backup_name> \
  --allow-non-empty
```
