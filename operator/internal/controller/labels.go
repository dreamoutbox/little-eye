package controller

import (
	"fmt"
	"strconv"

	corev1 "k8s.io/api/core/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

const (
	labelAppName      = "app.kubernetes.io/name"
	labelAppInstance  = "app.kubernetes.io/instance"
	labelAppComponent = "app.kubernetes.io/component"
	labelAppManagedBy = "app.kubernetes.io/managed-by"

	appNameValue   = "little-eye"
	managedByValue = "little-eye-operator"

	specHashAnnotation = "littleeye.io/spec-hash"
)

// resourceName builds a deterministic Kubernetes object name for a LittleEye component.
//
// Parameters:
//   - instanceName: metadata.name of the owning LittleEye resource.
//   - component: managed ComponentName suffix.
//
// Example:
//
//	name := resourceName("dev", ComponentIngestServer) // "dev-ingest-server"
func resourceName(instanceName string, component ComponentName) string {
	return fmt.Sprintf("%s-%s", instanceName, component)
}

// selectorLabels returns the immutable label selector identifying pods for a component.
//
// Parameters:
//   - instanceName: metadata.name of the owning LittleEye resource.
//   - component: managed ComponentName.
//
// Example:
//
//	sel := selectorLabels(le.Name, ComponentApiServer)
func selectorLabels(instanceName string, component ComponentName) map[string]string {
	return map[string]string{
		labelAppName:      appNameValue,
		labelAppInstance:  instanceName,
		labelAppComponent: string(component),
	}
}

// commonLabels returns standard Kubernetes recommended labels applied to all managed resources.
//
// Parameters:
//   - instanceName: metadata.name of the owning LittleEye resource.
//   - component: managed ComponentName.
//
// Example:
//
//	labels := commonLabels(le.Name, ComponentDashboard)
func commonLabels(instanceName string, component ComponentName) map[string]string {
	labels := selectorLabels(instanceName, component)
	labels[labelAppManagedBy] = managedByValue
	return labels
}

// resolveReplicas returns *desired when set, or 1 by default.
//
// Parameters:
//   - desired: optional replica pointer from a component spec.
//
// Example:
//
//	replicas := resolveReplicas(le.Spec.IngestServer.Replicas)
func resolveReplicas(desired *int32) int32 {
	if desired == nil {
		return 1
	}
	return *desired
}

// resolveString returns value when non-empty, otherwise fallback.
//
// Parameters:
//   - value: user-supplied string from the CR spec.
//   - fallback: default string used when value is empty.
//
// Example:
//
//	logLevel := resolveString(spec.RustLog, defaultRustLog)
func resolveString(value string, fallback string) string {
	if value != "" {
		return value
	}
	return fallback
}

// clickHouseEnvVars builds the shared CLICKHOUSE_* environment variables for ClickHouse clients.
//
// Parameters:
//   - spec: ClickHouseSpec describing endpoint, database, user, and optional password Secret ref.
//
// Example:
//
//	envs := clickHouseEnvVars(le.Spec.ClickHouse)
func clickHouseEnvVars(spec littleeyeiov1alpha1.ClickHouseSpec) []corev1.EnvVar {
	envs := []corev1.EnvVar{
		{Name: "CLICKHOUSE_URL", Value: spec.URL},
		{Name: "CLICKHOUSE_DATABASE", Value: resolveString(spec.Database, defaultCHDatabase)},
		{Name: "CLICKHOUSE_USER", Value: resolveString(spec.Username, defaultCHUser)},
	}
	if spec.PasswordSecretRef != nil {
		envs = append(envs, corev1.EnvVar{
			Name: "CLICKHOUSE_PASSWORD",
			ValueFrom: &corev1.EnvVarSource{
				SecretKeyRef: spec.PasswordSecretRef.DeepCopy(),
			},
		})
	}
	return envs
}

// appendOptionalStringEnv appends an EnvVar only when value is non-empty.
//
// Parameters:
//   - envs: existing slice of environment variables.
//   - name: environment variable name.
//   - value: optional string value.
//
// Example:
//
//	envs = appendOptionalStringEnv(envs, "TRUSTED_PROXIES", spec.TrustedProxies)
func appendOptionalStringEnv(envs []corev1.EnvVar, name string, value string) []corev1.EnvVar {
	if value == "" {
		return envs
	}
	return append(envs, corev1.EnvVar{Name: name, Value: value})
}

// appendOptionalInt32Env appends an EnvVar formatted in base-10 only when value is non-nil.
//
// Parameters:
//   - envs: existing slice of environment variables.
//   - name: environment variable name.
//   - value: optional int32 pointer.
//
// Example:
//
//	envs = appendOptionalInt32Env(envs, "BATCH_MAX_SIZE", spec.BatchMaxSize)
func appendOptionalInt32Env(envs []corev1.EnvVar, name string, value *int32) []corev1.EnvVar {
	if value == nil {
		return envs
	}
	return append(envs, corev1.EnvVar{Name: name, Value: strconv.FormatInt(int64(*value), 10)})
}

// appendOptionalInt64Env appends an EnvVar formatted in base-10 only when value is non-nil.
//
// Parameters:
//   - envs: existing slice of environment variables.
//   - name: environment variable name.
//   - value: optional int64 pointer.
//
// Example:
//
//	envs = appendOptionalInt64Env(envs, "FLUSH_INTERVAL_MS", spec.FlushIntervalMs)
func appendOptionalInt64Env(envs []corev1.EnvVar, name string, value *int64) []corev1.EnvVar {
	if value == nil {
		return envs
	}
	return append(envs, corev1.EnvVar{Name: name, Value: strconv.FormatInt(*value, 10)})
}
