package controller

import (
	"context"
	"fmt"

	corev1 "k8s.io/api/core/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

// reconcileApiServer ensures the api-server Deployment and Service match the CR spec.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//
// Example:
//
//	status, err := r.reconcileApiServer(ctx, le)
func (r *LittleEyeReconciler) reconcileApiServer(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
) (littleeyeiov1alpha1.ComponentStatus, error) {
	spec := le.Spec.ApiServer

	envs := []corev1.EnvVar{
		{Name: "BIND_ADDR", Value: fmt.Sprintf("0.0.0.0:%d", apiContainerPort)},
		{Name: "CORS_ORIGINS", Value: resolveString(spec.CORSOrigins, defaultApiCORS)},
		{Name: "RUST_LOG", Value: resolveString(spec.RustLog, defaultRustLog)},
	}
	envs = append(envs, clickHouseEnvVars(le.Spec.ClickHouse)...)

	if spec.APIKeysSecretRef != nil {
		envs = append(envs, corev1.EnvVar{
			Name: "API_KEYS",
			ValueFrom: &corev1.EnvVarSource{
				SecretKeyRef: spec.APIKeysSecretRef.DeepCopy(),
			},
		})
	} else if spec.APIKeys != "" {
		envs = append(envs, corev1.EnvVar{Name: "API_KEYS", Value: spec.APIKeys})
	}

	container := corev1.Container{
		Name:            string(ComponentApiServer),
		Image:           spec.Image.ResolveRef(defaultApiImageRepo, defaultImageTag),
		ImagePullPolicy: spec.Image.ResolvePullPolicy(),
		Ports: []corev1.ContainerPort{
			{Name: "http", ContainerPort: apiContainerPort, Protocol: corev1.ProtocolTCP},
		},
		Env:            envs,
		Resources:      spec.Resources,
		ReadinessProbe: httpProbe("/healthz", apiContainerPort, 3, 10),
		LivenessProbe:  httpProbe("/healthz", apiContainerPort, 10, 20),
	}

	status, err := r.reconcileDeployment(ctx, le, deploymentInput{
		component: ComponentApiServer,
		replicas:  resolveReplicas(spec.Replicas),
		container: container,
	})
	if err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, err
	}

	if err := r.reconcileService(ctx, le, serviceInput{
		component:     ComponentApiServer,
		spec:          spec.Service,
		defaultPort:   apiContainerPort,
		containerPort: apiContainerPort,
	}); err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, err
	}

	return status, nil
}
