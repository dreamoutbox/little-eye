/*
Copyright 2026.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

package controller

import (
	"context"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	batchv1 "k8s.io/api/batch/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/runtime"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	logf "sigs.k8s.io/controller-runtime/pkg/log"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

const requeueWhileInitializing = 5 * time.Second

// LittleEyeReconciler reconciles a LittleEye object and its managed application resources.
type LittleEyeReconciler struct {
	client.Client
	Scheme *runtime.Scheme
}

// +kubebuilder:rbac:groups=littleeye.io,resources=littleeyes,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=littleeye.io,resources=littleeyes/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=littleeye.io,resources=littleeyes/finalizers,verbs=update
// +kubebuilder:rbac:groups=apps,resources=deployments,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups="",resources=services;configmaps,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=batch,resources=jobs,verbs=get;list;watch;create;update;patch;delete

// Reconcile converges Kubernetes Deployments, Services, ConfigMaps, and init Jobs to match a LittleEye spec.
//
// Parameters:
//   - ctx: reconciliation context cancelled on shutdown.
//   - req: namespaced name of the LittleEye resource to reconcile.
//
// Example:
//
//	res, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key})
func (r *LittleEyeReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := logf.FromContext(ctx)

	le := &littleeyeiov1alpha1.LittleEye{}
	if err := r.Get(ctx, req.NamespacedName, le); err != nil {
		if apierrors.IsNotFound(err) {
			return ctrl.Result{}, nil
		}
		return ctrl.Result{}, err
	}

	kafkaInitState, err := r.reconcileKafkaTopicInit(ctx, le)
	if err != nil {
		return ctrl.Result{}, err
	}

	clickHouseInitState, err := r.reconcileClickHouseSchemaInit(ctx, le)
	if err != nil {
		return ctrl.Result{}, err
	}

	components := make(map[string]littleeyeiov1alpha1.ComponentStatus)

	ingestStatus, err := r.reconcileIngestServer(ctx, le)
	if err != nil {
		return ctrl.Result{}, err
	}
	components[string(ComponentIngestServer)] = ingestStatus

	consumerStatus, err := r.reconcileTraceConsumer(ctx, le)
	if err != nil {
		return ctrl.Result{}, err
	}
	components[string(ComponentTraceConsumer)] = consumerStatus

	apiStatus, err := r.reconcileApiServer(ctx, le)
	if err != nil {
		return ctrl.Result{}, err
	}
	components[string(ComponentApiServer)] = apiStatus

	dashboardStatus, dashboardEnabled, err := r.reconcileDashboard(ctx, le)
	if err != nil {
		return ctrl.Result{}, err
	}
	if dashboardEnabled {
		components[string(ComponentDashboard)] = dashboardStatus
	}

	demoAppsStatus, demoAppsEnabled, err := r.reconcileDemoApps(ctx, le)
	if err != nil {
		return ctrl.Result{}, err
	}
	if demoAppsEnabled {
		components[string(ComponentDemoApps)] = demoAppsStatus
	}

	obs := reconcileObservation{
		kafkaInitState:      kafkaInitState,
		clickHouseInitState: clickHouseInitState,
		components:          components,
	}
	if err := r.updateStatus(ctx, le, obs); err != nil {
		return ctrl.Result{}, err
	}

	logger.Info("Reconciled LittleEye",
		"name", le.Name,
		"namespace", le.Namespace,
		"phase", le.Status.Phase,
	)

	if kafkaInitState == InitJobRunning || clickHouseInitState == InitJobRunning {
		return ctrl.Result{RequeueAfter: requeueWhileInitializing}, nil
	}

	return ctrl.Result{}, nil
}

// SetupWithManager registers the LittleEyeReconciler and watches all owned resource types.
//
// Parameters:
//   - mgr: controller-runtime Manager hosting the controller.
//
// Example:
//
//	err := (&LittleEyeReconciler{Client: mgr.GetClient(), Scheme: mgr.GetScheme()}).SetupWithManager(mgr)
func (r *LittleEyeReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&littleeyeiov1alpha1.LittleEye{}).
		Owns(&appsv1.Deployment{}).
		Owns(&corev1.Service{}).
		Owns(&corev1.ConfigMap{}).
		Owns(&batchv1.Job{}).
		Named("littleeye").
		Complete(r)
}
