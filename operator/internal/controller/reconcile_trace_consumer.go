package controller

import (
	"context"

	corev1 "k8s.io/api/core/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

// reconcileTraceConsumer ensures the trace-consumer worker Deployment matches the CR spec.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//
// Example:
//
//	status, err := r.reconcileTraceConsumer(ctx, le)
func (r *LittleEyeReconciler) reconcileTraceConsumer(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
) (littleeyeiov1alpha1.ComponentStatus, error) {
	spec := le.Spec.TraceConsumer

	envs := []corev1.EnvVar{
		{Name: "KAFKA_BROKERS", Value: le.Spec.Kafka.Brokers},
		{Name: "KAFKA_GROUP_ID", Value: resolveString(spec.KafkaGroupID, defaultKafkaGroupID)},
		{Name: "RUST_LOG", Value: resolveString(spec.RustLog, defaultRustLog)},
	}
	envs = append(envs, clickHouseEnvVars(le.Spec.ClickHouse)...)
	envs = appendOptionalInt32Env(envs, "BATCH_MAX_SIZE", spec.BatchMaxSize)
	envs = appendOptionalInt64Env(envs, "FLUSH_INTERVAL_MS", spec.FlushIntervalMs)
	envs = appendOptionalInt64Env(envs, "RETRY_BACKOFF_MS", spec.RetryBackoffMs)

	container := corev1.Container{
		Name:            string(ComponentTraceConsumer),
		Image:           spec.Image.ResolveRef(defaultConsumerImageRepo, defaultImageTag),
		ImagePullPolicy: spec.Image.ResolvePullPolicy(),
		Env:             envs,
		Resources:       spec.Resources,
	}

	return r.reconcileDeployment(ctx, le, deploymentInput{
		component: ComponentTraceConsumer,
		replicas:  resolveReplicas(spec.Replicas),
		container: container,
	})
}
