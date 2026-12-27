# Kubernetes Deployment Examples

Manifests and Helm values for deploying the `little-eye` operator and `LittleEye` custom resource on Kubernetes.

## Directory Layout

- `kind/`: Complete local development setup for `kind` (dev single-node Kafka, single-node ClickHouse, dev Secrets, Helm values override, and `LittleEye` CR with `dashboard` + `demoApps` enabled).
- `production/`: Production reference `LittleEye` CR targeting external Kafka and replicated ClickHouse clusters (`schemaMode: Cluster`), plus an example `Ingress`.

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
   kubectl -n little-eye rollout status deployment/clickhouse deployment/kafka --timeout=180s
   kubectl apply -f ./kubernetes-examples/kind/littleeye-dev.yaml
   ```

4. Watch reconciliation status:

   ```bash
   kubectl -n little-eye get littleeye dev -w
   kubectl -n little-eye get deployments,jobs,services
   ```

## Production Reference

See `production/littleeye-prod.yaml` and `production/ingress.yaml` for connecting `LittleEye` to external Kafka and ClickHouse clusters with `SecretKeyRef` credentials, resource limits, and `schemaMode: Cluster`.
