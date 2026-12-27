package controller

import (
	"context"
	"fmt"

	corev1 "k8s.io/api/core/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

// reconcileIngestServer ensures the ingest-server Deployment and Service match the CR spec.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//
// Example:
//
//	status, err := r.reconcileIngestServer(ctx, le)
func (r *LittleEyeReconciler) reconcileIngestServer(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
) (littleeyeiov1alpha1.ComponentStatus, error) {
	spec := le.Spec.IngestServer

	envs := []corev1.EnvVar{
		{Name: "BIND_ADDR", Value: fmt.Sprintf("0.0.0.0:%d", ingestContainerPort)},
		{Name: "KAFKA_BROKERS", Value: le.Spec.Kafka.Brokers},
		{Name: "CORS_ORIGINS", Value: resolveString(spec.CORSOrigins, defaultIngestCORS)},
		{Name: "RUST_LOG", Value: resolveString(spec.RustLog, defaultRustLog)},
	}
	envs = appendOptionalStringEnv(envs, "TRUSTED_PROXIES", spec.TrustedProxies)
	envs = appendOptionalInt32Env(envs, "RATE_LIMIT_PER_MIN", spec.RateLimitPerMin)
	envs = appendOptionalInt32Env(envs, "RATE_LIMIT_BURST", spec.RateLimitBurst)
	envs = appendOptionalInt64Env(envs, "HTTP_MAX_BODY_BYTES", spec.HTTPMaxBodyBytes)
	envs = appendOptionalInt64Env(envs, "KAFKA_MAX_MESSAGE_BYTES", spec.KafkaMaxMessageBytes)

	container := corev1.Container{
		Name:            string(ComponentIngestServer),
		Image:           spec.Image.ResolveRef(defaultIngestImageRepo, defaultImageTag),
		ImagePullPolicy: spec.Image.ResolvePullPolicy(),
		Ports: []corev1.ContainerPort{
			{Name: "http", ContainerPort: ingestContainerPort, Protocol: corev1.ProtocolTCP},
		},
		Env:            envs,
		Resources:      spec.Resources,
		ReadinessProbe: httpProbe("/healthz", ingestContainerPort, 3, 10),
		LivenessProbe:  httpProbe("/healthz", ingestContainerPort, 10, 20),
	}

	status, err := r.reconcileDeployment(ctx, le, deploymentInput{
		component: ComponentIngestServer,
		replicas:  resolveReplicas(spec.Replicas),
		container: container,
	})
	if err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, err
	}

	if err := r.reconcileService(ctx, le, serviceInput{
		component:     ComponentIngestServer,
		spec:          spec.Service,
		defaultPort:   ingestContainerPort,
		containerPort: ingestContainerPort,
	}); err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, err
	}

	return status, nil
}
