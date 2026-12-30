# Kubernetes Deployment Examples

Manifests and Helm values for deploying the `little-eye` operator and `LittleEye` custom resource on Kubernetes.

## Directory Layout

- `kind/`: Complete local development setup for `kind` (dev single-node Kafka, single-node ClickHouse, dev Secrets, Helm values override, and `LittleEye` CR with `dashboard` + `demoApps` enabled).
- `vps/`: Single-node VPS (`k3s`) test setup using pre-built `ghcr.io/dreamoutbox/little-eye/*` images and operator Helm values.
- `production/`: Production reference `LittleEye` CR targeting external Kafka and replicated ClickHouse clusters (`schemaMode: Cluster`), plus an example `Ingress`.

All setups isolate components into separate namespaces: `little-eye-system` (operator), `clickhouse` (ClickHouse), `kafka` (Kafka), and `little-eye` (`LittleEye` workloads).

## Quickstart on Local `kind` Cluster

Prerequisite: a running `kind` cluster (`kind create cluster`).

### Option 1: Helper Scripts

Build/load all local images into `kind`, install the operator Helm chart, and deploy the dev stack:

```bash
./scripts/k8s-kind-up.sh --build
```

Forward local ports (`3000`, `3001`, `3002`, `5174`) to test end-to-end in your browser:

```bash
./scripts/k8s-kind-port-forward.sh
```

Then open:

- Demo apps: `http://localhost:5174/react-todo` or `http://localhost:5174/static-todo`
- Dashboard: `http://localhost:3000` (API key: `dev-api-key-change-me`)

Tear down the example stack and operator release:

```bash
./scripts/k8s-kind-down.sh
```

### Option 2: Step-by-Step Commands

1. Build local images and load them into `kind`:

   ```bash
   ./scripts/build-images.sh
   ./scripts/subs/k8s/load_kind_images.sh
   ```

2. Install the operator Helm chart (also installs the `littleeyes.littleeye.io` CRD):

   ```bash
   helm upgrade --install little-eye-operator ./charts/little-eye-operator \
     --namespace little-eye-system \
     --create-namespace \
     -f ./kubernetes-examples/kind/values-kind.yaml \
     --wait
   ```

3. Deploy dev Kafka, ClickHouse, Secrets, and the `LittleEye` custom resource:

   ```bash
   kubectl apply -f ./kubernetes-examples/kind/namespace.yaml
   kubectl apply -f ./kubernetes-examples/kind/secrets.yaml
   kubectl apply -f ./kubernetes-examples/kind/clickhouse.yaml
   kubectl apply -f ./kubernetes-examples/kind/kafka.yaml
   kubectl -n clickhouse rollout status deployment/clickhouse --timeout=180s
   kubectl -n kafka rollout status deployment/kafka --timeout=180s
   kubectl apply -f ./kubernetes-examples/kind/littleeye-dev.yaml
   ```

4. Watch reconciliation status:

   ```bash
   kubectl -n little-eye get littleeye dev -w
   kubectl -n little-eye get deployments,jobs,services
   ```

## Quickstart on a Remote VPS (`k3s`)

Provision `k3s` and Helm on a VPS over SSH, fetch `./kubeconfig-<ip>.yaml`, deploy the `little-eye-operator` chart and `kubernetes-examples/vps/` stack using pre-built GHCR images, and verify health endpoints:

```bash
./scripts/vps-k8s-test-deploy.sh \
  --user root \
  --ip 203.0.113.10 \
  --key ~/.ssh/id_ed25519
```

Pin a specific `k3s` version or image tag, or authenticate for private GHCR packages:

```bash
GHCR_TOKEN=ghp_xxx ./scripts/vps-k8s-test-deploy.sh \
  -u ubuntu -i 203.0.113.10 -k ~/.ssh/vps_key \
  -v v1.31.2+k3s1 \
  --tag 1.0.1 \
  --registry-user your-user \
  --registry-pass-env GHCR_TOKEN
```

Inspect the remote cluster using the fetched kubeconfig:

```bash
export KUBECONFIG=./kubeconfig-203.0.113.10.yaml
kubectl -n little-eye get pods,services,littleeye
kubectl -n clickhouse get pods,services
kubectl -n kafka get pods,services
```

Port-forward services locally (requires TCP `6443` reachable on the VPS):

```bash
KUBECONFIG=./kubeconfig-203.0.113.10.yaml LITTLE_EYE_INSTANCE=vps ./scripts/k8s-kind-port-forward.sh
```

Then open:

- Dashboard: `http://localhost:3000` (API key: `dev-api-key-change-me`)
- Ingest API: `http://localhost:3001/healthz`
- Query API: `http://localhost:3002/healthz`
- Demo apps: `http://localhost:5174/react-todo/` or `http://localhost:5174/static-todo/`

Rebuild local images (including `operator`) and stream them directly into the VPS `k3s` containerd store to hot-reload without pushing to GHCR:

```bash
# Hot-reload specific services (or omit service names to rebuild all)
./scripts/vps-k8s-hot-reload.sh \
  --user root --ip 203.0.113.10 --key ~/.ssh/id_ed25519 \
  operator demo-apps
```

## Production Reference

See `production/littleeye-prod.yaml` and `production/ingress.yaml` for connecting `LittleEye` to external Kafka and ClickHouse clusters with `SecretKeyRef` credentials, resource limits, and `schemaMode: Cluster`.
