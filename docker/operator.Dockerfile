# Multi-stage build for little-eye Kubernetes operator (built from repo root).
ARG GO_IMAGE=golang:1.26
FROM ${GO_IMAGE} AS builder
ARG TARGETOS=linux
ARG TARGETARCH

WORKDIR /workspace

COPY operator/go.mod operator/go.sum ./
RUN go mod download

COPY operator/cmd ./cmd
COPY operator/api ./api
COPY operator/internal ./internal

RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -o manager ./cmd/main.go

FROM gcr.io/distroless/static:nonroot AS runtime
WORKDIR /
COPY --from=builder /workspace/manager /manager
USER 65532:65532

ENTRYPOINT ["/manager"]
