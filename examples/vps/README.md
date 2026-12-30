# VPS Deployment Example (Modular Docker Compose)

This directory contains a self-contained Docker Compose setup for deploying `little-eye` onto a VPS server. Each topic lives in its own compose file with an independent Compose project name so stacks can be started, updated, or restarted independently while sharing one external Docker network.

## Compose Files

| File | Project Name | Services | Host Exposure |
| --- | --- | --- | --- |
| `docker-compose.clickhouse.yml` | `little-eye-clickhouse` | `clickhouse` | Internal only (`little-eye-net`) |
| `docker-compose.kafka.yml` | `little-eye-kafka` | `kafka`, `kafka-ui` | `kafka` internal only; `kafka-ui` on `127.0.0.1:8085` by default |
| `docker-compose.little-eye.yml` | `little-eye-app` | `ingest-server`, `trace-consumer`, `api-server`, `dashboard` | Ports `3001`, `3002`, `3000` (`trace-consumer` internal only) |
| `docker-compose.demo-apps.yml` | `little-eye-demo-apps` | `demo-apps` | Port `5174` (proxies `/v1/*` to `ingest-server:3001`) |

## Prerequisites on the VPS

- Docker Engine and Docker Compose plugin (`docker compose version`)
- Pre-built `little-eye` images pushed to a container registry (`ingest-server`, `trace-consumer`, `api-server`, `dashboard`, `demo-apps`)
- Firewall rules allowing inbound TCP on `3000`, `3001`, `3002`, and optionally `5174` (keep `8123`, `9000`, `9092`, and `8085` closed publicly)

## Manual Deployment Steps

1. Copy this directory onto the VPS (e.g., `/opt/little-eye`) and create `.env`:

   ```bash
   cp .env.example .env
   chmod 600 .env
   ```

   Edit `.env` and set `IMAGE_REGISTRY`, `IMAGE_TAG`, `VPS_HOST`, `CLICKHOUSE_PASSWORD`, and `API_KEYS`.

2. Create the shared external Docker network:

   ```bash
   docker network create little-eye-net
   ```

3. Authenticate to your container registry if images are private:

   ```bash
   echo "$REGISTRY_TOKEN" | docker login ghcr.io -u <username> --password-stdin
   ```

4. Start ClickHouse and Kafka first:

   ```bash
   docker compose -f docker-compose.clickhouse.yml up -d --wait
   docker compose -f docker-compose.kafka.yml up -d --wait
   ```

5. Create the `trace-events` Kafka topic (idempotent):

   ```bash
   docker compose -f docker-compose.kafka.yml exec -T kafka \
     /opt/kafka/bin/kafka-topics.sh \
     --bootstrap-server localhost:29092 \
     --create \
     --topic trace-events \
     --partitions 6 \
     --replication-factor 1 \
     --if-not-exists
   ```

6. Pull and start `little-eye` services and optional `demo-apps`:

   ```bash
   docker compose -f docker-compose.little-eye.yml pull
   docker compose -f docker-compose.little-eye.yml up -d --wait

   docker compose -f docker-compose.demo-apps.yml pull
   docker compose -f docker-compose.demo-apps.yml up -d --wait
   ```

## Automated Test Deploy Script

From the repository root on your local machine, run:

```bash
./scripts/vps-docker-test-deploy.sh \
  --user root \
  --ip 203.0.113.10 \
  --key ~/.ssh/id_ed25519 \
  --registry ghcr.io/your-org/little-eye \
  --tag latest
```

See `./scripts/vps-docker-test-deploy.sh --help` for all supported flags (custom SSH port, private registry login, custom `.env` file, skipping demo apps).

## Accessing Kafka UI Safely

Because `kafka-ui` binds to `127.0.0.1:8085` by default, open an SSH tunnel from your machine instead of exposing port `8085` publicly:

```bash
ssh -L 8085:127.0.0.1:8085 -i ~/.ssh/id_ed25519 <user>@<vps-ip>
```

Then open `http://localhost:8085`.

## Stopping Stacks

Stop individual topics without affecting the others (add `-v` to also remove persistent volumes):

```bash
docker compose -f docker-compose.demo-apps.yml down
docker compose -f docker-compose.little-eye.yml down
docker compose -f docker-compose.kafka.yml down
docker compose -f docker-compose.clickhouse.yml down
```
