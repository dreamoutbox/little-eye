package controller

import (
	"context"
	"fmt"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

// reconcileDemoApps reconciles the optional demo-apps Deployment and Service when enabled,
// or deletes them cleanly when disabled.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//
// Example:
//
//	status, enabled, err := r.reconcileDemoApps(ctx, le)
func (r *LittleEyeReconciler) reconcileDemoApps(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
) (littleeyeiov1alpha1.ComponentStatus, bool, error) {
	spec := le.Spec.DemoApps
	if !spec.Enabled {
		name := resourceName(le.Name, ComponentDemoApps)
		if err := r.deleteIfExists(ctx, &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: le.Namespace}}); err != nil {
			return littleeyeiov1alpha1.ComponentStatus{}, false, err
		}
		if err := r.deleteIfExists(ctx, &corev1.Service{ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: le.Namespace}}); err != nil {
			return littleeyeiov1alpha1.ComponentStatus{}, false, err
		}
		return littleeyeiov1alpha1.ComponentStatus{}, false, nil
	}

	ingestPort := le.Spec.IngestServer.Service.Port
	if ingestPort == 0 {
		ingestPort = ingestContainerPort
	}
	// Use cluster FQDN because nginx's async DNS resolver does not apply /etc/resolv.conf search domains.
	ingestUpstream := fmt.Sprintf(
		"http://%s.%s.svc.cluster.local:%d",
		resourceName(le.Name, ComponentIngestServer),
		le.Namespace,
		ingestPort,
	)

	container := corev1.Container{
		Name:            string(ComponentDemoApps),
		Image:           spec.Image.ResolveRef(defaultDemoAppsRepo, defaultImageTag),
		ImagePullPolicy: spec.Image.ResolvePullPolicy(),
		Ports: []corev1.ContainerPort{
			{Name: "http", ContainerPort: nginxContainerPort, Protocol: corev1.ProtocolTCP},
		},
		Env: []corev1.EnvVar{
			{Name: "INGEST_UPSTREAM", Value: ingestUpstream},
		},
		Resources:      spec.Resources,
		ReadinessProbe: httpProbe("/", nginxContainerPort, 3, 10),
		LivenessProbe:  httpProbe("/", nginxContainerPort, 10, 20),
	}

	status, err := r.reconcileDeployment(ctx, le, deploymentInput{
		component: ComponentDemoApps,
		replicas:  resolveReplicas(spec.Replicas),
		container: container,
	})
	if err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, true, err
	}

	if err := r.reconcileService(ctx, le, serviceInput{
		component:     ComponentDemoApps,
		spec:          spec.Service,
		defaultPort:   demoAppsDefaultPort,
		containerPort: nginxContainerPort,
	}); err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, true, err
	}

	return status, true, nil
}
