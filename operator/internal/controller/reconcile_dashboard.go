package controller

import (
	"context"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

// reconcileDashboard reconciles the dashboard Deployment and Service when enabled,
// or deletes them cleanly when disabled.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//
// Example:
//
//	status, enabled, err := r.reconcileDashboard(ctx, le)
func (r *LittleEyeReconciler) reconcileDashboard(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
) (littleeyeiov1alpha1.ComponentStatus, bool, error) {
	spec := le.Spec.Dashboard
	if !spec.IsEnabled() {
		name := resourceName(le.Name, ComponentDashboard)
		if err := r.deleteIfExists(ctx, &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: le.Namespace}}); err != nil {
			return littleeyeiov1alpha1.ComponentStatus{}, false, err
		}
		if err := r.deleteIfExists(ctx, &corev1.Service{ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: le.Namespace}}); err != nil {
			return littleeyeiov1alpha1.ComponentStatus{}, false, err
		}
		return littleeyeiov1alpha1.ComponentStatus{}, false, nil
	}

	container := corev1.Container{
		Name:            string(ComponentDashboard),
		Image:           spec.Image.ResolveRef(defaultDashboardRepo, defaultImageTag),
		ImagePullPolicy: spec.Image.ResolvePullPolicy(),
		Ports: []corev1.ContainerPort{
			{Name: "http", ContainerPort: nginxContainerPort, Protocol: corev1.ProtocolTCP},
		},
		Resources:      spec.Resources,
		ReadinessProbe: httpProbe("/", nginxContainerPort, 3, 10),
		LivenessProbe:  httpProbe("/", nginxContainerPort, 10, 20),
	}

	status, err := r.reconcileDeployment(ctx, le, deploymentInput{
		component: ComponentDashboard,
		replicas:  resolveReplicas(spec.Replicas),
		container: container,
	})
	if err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, true, err
	}

	if err := r.reconcileService(ctx, le, serviceInput{
		component:     ComponentDashboard,
		spec:          spec.Service,
		defaultPort:   dashboardDefaultPort,
		containerPort: nginxContainerPort,
	}); err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, true, err
	}

	return status, true, nil
}
