package controller

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"

	appsv1 "k8s.io/api/apps/v1"
	batchv1 "k8s.io/api/batch/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/util/intstr"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/controller/controllerutil"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

// deploymentInput captures the desired Deployment configuration for a managed LittleEye component.
type deploymentInput struct {
	component ComponentName
	replicas  int32
	container corev1.Container
}

// serviceInput captures the desired Service configuration for a managed LittleEye component.
type serviceInput struct {
	component     ComponentName
	spec          littleeyeiov1alpha1.ServiceSpec
	defaultPort   int32
	containerPort int32
}

// reconcileDeployment creates or updates a Deployment owned by le and returns its live status.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//   - input: desired component Deployment parameters.
//
// Example:
//
//	status, err := r.reconcileDeployment(ctx, le, deploymentInput{...})
func (r *LittleEyeReconciler) reconcileDeployment(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
	input deploymentInput,
) (littleeyeiov1alpha1.ComponentStatus, error) {
	deploy := &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{
			Name:      resourceName(le.Name, input.component),
			Namespace: le.Namespace,
		},
	}

	_, err := controllerutil.CreateOrUpdate(ctx, r.Client, deploy, func() error {
		labels := commonLabels(le.Name, input.component)
		selector := selectorLabels(le.Name, input.component)
		replicas := input.replicas

		deploy.Labels = labels
		deploy.Spec.Replicas = &replicas
		deploy.Spec.Selector = &metav1.LabelSelector{MatchLabels: selector}
		deploy.Spec.Template.Labels = labels
		deploy.Spec.Template.Spec.Containers = []corev1.Container{input.container}

		return controllerutil.SetControllerReference(le, deploy, r.Scheme)
	})
	if err != nil {
		return littleeyeiov1alpha1.ComponentStatus{}, fmt.Errorf("reconcile deployment %s: %w", deploy.Name, err)
	}

	desired := input.replicas
	ready := deploy.Status.ReadyReplicas
	return littleeyeiov1alpha1.ComponentStatus{
		DesiredReplicas: desired,
		ReadyReplicas:   ready,
		Ready:           desired == 0 || ready >= desired,
	}, nil
}

// reconcileService creates or updates a Service owned by le.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//   - input: desired component Service parameters.
//
// Example:
//
//	err := r.reconcileService(ctx, le, serviceInput{...})
func (r *LittleEyeReconciler) reconcileService(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
	input serviceInput,
) error {
	svc := &corev1.Service{
		ObjectMeta: metav1.ObjectMeta{
			Name:      resourceName(le.Name, input.component),
			Namespace: le.Namespace,
		},
	}

	_, err := controllerutil.CreateOrUpdate(ctx, r.Client, svc, func() error {
		svcType := input.spec.Type
		if svcType == "" {
			svcType = corev1.ServiceTypeClusterIP
		}

		port := input.spec.Port
		if port == 0 {
			port = input.defaultPort
		}

		servicePort := corev1.ServicePort{
			Name:       "http",
			Protocol:   corev1.ProtocolTCP,
			Port:       port,
			TargetPort: intstr.FromInt32(input.containerPort),
		}
		if svcType == corev1.ServiceTypeNodePort || svcType == corev1.ServiceTypeLoadBalancer {
			servicePort.NodePort = input.spec.NodePort
		}

		svc.Labels = commonLabels(le.Name, input.component)
		svc.Spec.Type = svcType
		svc.Spec.Selector = selectorLabels(le.Name, input.component)
		svc.Spec.Ports = []corev1.ServicePort{servicePort}

		return controllerutil.SetControllerReference(le, svc, r.Scheme)
	})
	if err != nil {
		return fmt.Errorf("reconcile service %s: %w", svc.Name, err)
	}
	return nil
}

// reconcileConfigMap creates or updates a ConfigMap owned by le.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//   - component: component used for naming and labeling.
//   - data: key-value payload stored in ConfigMap.Data.
//
// Example:
//
//	err := r.reconcileConfigMap(ctx, le, ComponentClickHouseInit, files)
func (r *LittleEyeReconciler) reconcileConfigMap(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
	component ComponentName,
	data map[string]string,
) error {
	cm := &corev1.ConfigMap{
		ObjectMeta: metav1.ObjectMeta{
			Name:      resourceName(le.Name, component),
			Namespace: le.Namespace,
		},
	}

	_, err := controllerutil.CreateOrUpdate(ctx, r.Client, cm, func() error {
		cm.Labels = commonLabels(le.Name, component)
		cm.Data = data
		return controllerutil.SetControllerReference(le, cm, r.Scheme)
	})
	if err != nil {
		return fmt.Errorf("reconcile configmap %s: %w", cm.Name, err)
	}
	return nil
}

// reconcileImmutableJob ensures an immutable batch/v1 Job matches desiredSpecHash.
// If the spec hash changed, the existing Job is deleted so a subsequent reconcile recreates it.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//   - desired: fully constructed Job object including specHashAnnotation.
//
// Example:
//
//	state, err := r.reconcileImmutableJob(ctx, le, job)
func (r *LittleEyeReconciler) reconcileImmutableJob(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
	desired *batchv1.Job,
) (InitJobState, error) {
	if err := controllerutil.SetControllerReference(le, desired, r.Scheme); err != nil {
		return InitJobFailed, fmt.Errorf("set controller ref on job %s: %w", desired.Name, err)
	}

	existing := &batchv1.Job{}
	err := r.Get(ctx, client.ObjectKeyFromObject(desired), existing)
	if apierrors.IsNotFound(err) {
		if createErr := r.Create(ctx, desired); createErr != nil {
			return InitJobFailed, fmt.Errorf("create job %s: %w", desired.Name, createErr)
		}
		return InitJobRunning, nil
	}
	if err != nil {
		return InitJobFailed, fmt.Errorf("get job %s: %w", desired.Name, err)
	}

	// Job pod templates are immutable; recreate when configuration hash changes.
	if existing.Annotations[specHashAnnotation] != desired.Annotations[specHashAnnotation] {
		propagation := metav1.DeletePropagationBackground
		if delErr := r.Delete(ctx, existing, &client.DeleteOptions{PropagationPolicy: &propagation}); delErr != nil && !apierrors.IsNotFound(delErr) {
			return InitJobFailed, fmt.Errorf("delete outdated job %s: %w", existing.Name, delErr)
		}
		return InitJobRunning, nil
	}

	return classifyJobStatus(existing.Status), nil
}

// deleteIfExists removes a managed Kubernetes object if present, ignoring NotFound errors.
//
// Parameters:
//   - ctx: reconciliation context.
//   - obj: object stub with Name and Namespace populated.
//
// Example:
//
//	err := r.deleteIfExists(ctx, &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: ns}})
func (r *LittleEyeReconciler) deleteIfExists(ctx context.Context, obj client.Object) error {
	propagation := metav1.DeletePropagationBackground
	err := r.Delete(ctx, obj, &client.DeleteOptions{PropagationPolicy: &propagation})
	if apierrors.IsNotFound(err) {
		return nil
	}
	return err
}

func classifyJobStatus(status batchv1.JobStatus) InitJobState {
	if status.Succeeded > 0 {
		return InitJobSucceeded
	}
	for _, cond := range status.Conditions {
		if cond.Type == batchv1.JobComplete && cond.Status == corev1.ConditionTrue {
			return InitJobSucceeded
		}
		if cond.Type == batchv1.JobFailed && cond.Status == corev1.ConditionTrue {
			return InitJobFailed
		}
	}
	return InitJobRunning
}

// computeSpecHash deterministically hashes a JSON-serializable struct for drift detection on immutable Jobs.
func computeSpecHash(payload any) (string, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("marshal job hash payload: %w", err)
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:8]), nil
}

// httpProbe constructs a standard HTTP GET readiness or liveness probe.
func httpProbe(path string, port int32, initialDelay int32, period int32) *corev1.Probe {
	return &corev1.Probe{
		ProbeHandler: corev1.ProbeHandler{
			HTTPGet: &corev1.HTTPGetAction{
				Path: path,
				Port: intstr.FromInt32(port),
			},
		},
		InitialDelaySeconds: initialDelay,
		PeriodSeconds:       period,
	}
}
