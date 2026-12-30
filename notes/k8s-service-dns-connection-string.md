# Kubernetes Service DNS Connection Strings

**Date:** 2026-12-30

## Summary
Kubernetes CoreDNS exposes every `Service` using the pattern
`<service>.<namespace>.svc.cluster.local:<port>` (service name first, namespace
second). In `littleeye-dev.yaml` and `littleeye-vps.yaml`, the names repeat
(`kafka.kafka` and `clickhouse.clickhouse`) only because each `Service` has the
same `metadata.name` as its `metadata.namespace`.

## Key points
- Order is `<service>.<namespace>.svc.cluster.local:<port>`, not
  `<namespace>.<service>.svc.cluster.local`.
- `<service>` comes from `Service` `metadata.name` (for example `kafka`,
  `clickhouse`, or `kafka-cluster-kafka-bootstrap`).
- `<namespace>` comes from `Service` `metadata.namespace` (for example `kafka`
  or `clickhouse`).
- `svc` is the Kubernetes DNS subtree for Services; `cluster.local` is the
  default cluster domain configured in CoreDNS.
- `<port>` comes from `Service` `spec.ports[].port` (for example `9092` or
  `8123`).
- Short forms work via pod `/etc/resolv.conf` search paths (`<service>` in the
  same namespace, `<service>.<namespace>` across namespaces). Full FQDNs avoid
  search retries and are required when clients ignore search domains (such as
  nginx `resolver` or Kafka `KAFKA_ADVERTISED_LISTENERS`).

## Code / commands
Mapping examples from the repo:

```text
# kubernetes-examples/kind/kafka.yaml
# Service metadata.name=kafka, namespace=kafka, port=9092
kafka.kafka.svc.cluster.local:9092

# kubernetes-examples/kind/clickhouse.yaml
# Service metadata.name=clickhouse, namespace=clickhouse, port=8123
http://clickhouse.clickhouse.svc.cluster.local:8123

# kubernetes-examples/production/littleeye-prod.yaml
# Service metadata.name=kafka-cluster-kafka-bootstrap, namespace=kafka, port=9092
kafka-cluster-kafka-bootstrap.kafka.svc.cluster.local:9092
# Service metadata.name=clickhouse-prod, namespace=clickhouse, port=8123
http://clickhouse-prod.clickhouse.svc.cluster.local:8123
```

Look up `<service>` and `<port>` in any namespace:

```bash
kubectl -n kafka get svc
kubectl -n clickhouse get svc
```

## What "DNS subtree for Services" means
Inside Kubernetes' built-in phonebook (CoreDNS), `svc` is the dedicated branch
for Services, keeping stable Service addresses separate from other branches like
individual Pods (`pod`). Addresses are read right-to-left: cluster
(`cluster.local`) -> branch (`svc`) -> `<namespace>` -> `<service>`.

**Analogy:** A company phonebook split into a "Departments" section (stable team
numbers that always ring whoever is on duty) and an "Individual Desks" section
(personal extensions that change when someone moves).

**Example:** When `trace-consumer` looks up
`clickhouse.clickhouse.svc.cluster.local`, CoreDNS follows `cluster.local` ->
`svc` -> `clickhouse` -> `clickhouse` and returns the stable Service IP, even if
the ClickHouse Pod restarts and gets a new IP under the `pod` branch (for
example `10-42-0-15.clickhouse.pod.cluster.local`).

**Bridge:** phonebook = `cluster.local` (CoreDNS); "Departments" vs "Individual
Desks" = the `svc` vs `pod` DNS subtrees; division = `<namespace>`; team line =
`<service>`.
