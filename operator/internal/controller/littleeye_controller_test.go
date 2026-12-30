package controller

import (
	"context"
	"testing"

	appsv1 "k8s.io/api/apps/v1"
	batchv1 "k8s.io/api/batch/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	apimeta "k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	clientgoscheme "k8s.io/client-go/kubernetes/scheme"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

func newTestReconciler(t *testing.T, objs ...client.Object) (*LittleEyeReconciler, client.Client) {
	t.Helper()

	scheme := runtime.NewScheme()
	if err := clientgoscheme.AddToScheme(scheme); err != nil {
		t.Fatalf("add clientgo scheme: %v", err)
	}
	if err := littleeyeiov1alpha1.AddToScheme(scheme); err != nil {
		t.Fatalf("add littleeye scheme: %v", err)
	}

	fakeClient := fake.NewClientBuilder().
		WithScheme(scheme).
		WithStatusSubresource(&littleeyeiov1alpha1.LittleEye{}).
		WithObjects(objs...).
		Build()

	return &LittleEyeReconciler{
		Client: fakeClient,
		Scheme: scheme,
	}, fakeClient
}

func baseLittleEye(name string, namespace string) *littleeyeiov1alpha1.LittleEye {
	return &littleeyeiov1alpha1.LittleEye{
		ObjectMeta: metav1.ObjectMeta{
			Name:       name,
			Namespace:  namespace,
			Generation: 1,
		},
		Spec: littleeyeiov1alpha1.LittleEyeSpec{
			Kafka: littleeyeiov1alpha1.KafkaSpec{
				Brokers: "kafka:9092",
			},
			ClickHouse: littleeyeiov1alpha1.ClickHouseSpec{
				URL: "http://clickhouse:8123",
			},
		},
	}
}

func TestReconcileCreatesDefaultStackAndInitJobs(t *testing.T) {
	ctx := context.Background()
	le := baseLittleEye("dev", "little-eye")
	reconciler, k8s := newTestReconciler(t, le)

	key := types.NamespacedName{Name: le.Name, Namespace: le.Namespace}
	res, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key})
	if err != nil {
		t.Fatalf("Reconcile failed: %v", err)
	}
	if res.RequeueAfter != requeueWhileInitializing {
		t.Fatalf("expected requeue %v while init jobs run, got %v", requeueWhileInitializing, res.RequeueAfter)
	}

	expectedDeployments := []ComponentName{
		ComponentIngestServer,
		ComponentTraceConsumer,
		ComponentApiServer,
		ComponentDashboard,
	}
	for _, comp := range expectedDeployments {
		deploy := &appsv1.Deployment{}
		if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, comp), Namespace: le.Namespace}, deploy); err != nil {
			t.Errorf("expected deployment %s to exist: %v", comp, err)
		}
	}

	// Demo apps should not exist by default.
	demoDeploy := &appsv1.Deployment{}
	err = k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, ComponentDemoApps), Namespace: le.Namespace}, demoDeploy)
	if !apierrors.IsNotFound(err) {
		t.Errorf("expected demo-apps deployment to be absent by default, got err=%v", err)
	}

	expectedServices := []ComponentName{
		ComponentIngestServer,
		ComponentApiServer,
		ComponentDashboard,
	}
	for _, comp := range expectedServices {
		svc := &corev1.Service{}
		if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, comp), Namespace: le.Namespace}, svc); err != nil {
			t.Errorf("expected service %s to exist: %v", comp, err)
		}
	}

	for _, initComp := range []ComponentName{ComponentKafkaTopicInit, ComponentClickHouseInit} {
		job := &batchv1.Job{}
		if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, initComp), Namespace: le.Namespace}, job); err != nil {
			t.Errorf("expected init job %s to exist: %v", initComp, err)
		}
	}

	cm := &corev1.ConfigMap{}
	if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, ComponentClickHouseInit), Namespace: le.Namespace}, cm); err != nil {
		t.Fatalf("expected clickhouse schema configmap to exist: %v", err)
	}
	if _, ok := cm.Data["apply_schema.sh"]; !ok {
		t.Errorf("expected apply_schema.sh in configmap data")
	}

	updated := &littleeyeiov1alpha1.LittleEye{}
	if err := k8s.Get(ctx, key, updated); err != nil {
		t.Fatalf("get updated LittleEye: %v", err)
	}
	if updated.Status.Phase != littleeyeiov1alpha1.PhaseInitializing {
		t.Errorf("expected phase %q, got %q", littleeyeiov1alpha1.PhaseInitializing, updated.Status.Phase)
	}
}

func TestReconcileTransitionsToReadyWhenJobsAndWorkloadsSucceed(t *testing.T) {
	ctx := context.Background()
	le := baseLittleEye("prod", "little-eye")
	reconciler, k8s := newTestReconciler(t, le)
	key := types.NamespacedName{Name: le.Name, Namespace: le.Namespace}

	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("initial reconcile: %v", err)
	}

	for _, initComp := range []ComponentName{ComponentKafkaTopicInit, ComponentClickHouseInit} {
		job := &batchv1.Job{}
		if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, initComp), Namespace: le.Namespace}, job); err != nil {
			t.Fatalf("get job %s: %v", initComp, err)
		}
		job.Status.Succeeded = 1
		if err := k8s.Status().Update(ctx, job); err != nil {
			t.Fatalf("update job %s status: %v", initComp, err)
		}
	}

	for _, comp := range []ComponentName{ComponentIngestServer, ComponentTraceConsumer, ComponentApiServer, ComponentDashboard} {
		deploy := &appsv1.Deployment{}
		if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, comp), Namespace: le.Namespace}, deploy); err != nil {
			t.Fatalf("get deployment %s: %v", comp, err)
		}
		deploy.Status.ReadyReplicas = 1
		if err := k8s.Status().Update(ctx, deploy); err != nil {
			t.Fatalf("update deployment %s status: %v", comp, err)
		}
	}

	res, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key})
	if err != nil {
		t.Fatalf("second reconcile: %v", err)
	}
	if res.RequeueAfter != 0 {
		t.Errorf("expected no requeue once ready, got %v", res.RequeueAfter)
	}

	updated := &littleeyeiov1alpha1.LittleEye{}
	if err := k8s.Get(ctx, key, updated); err != nil {
		t.Fatalf("get updated LittleEye: %v", err)
	}
	if updated.Status.Phase != littleeyeiov1alpha1.PhaseReady {
		t.Errorf("expected phase %q, got %q", littleeyeiov1alpha1.PhaseReady, updated.Status.Phase)
	}
	readyCond := apimeta.FindStatusCondition(updated.Status.Conditions, string(littleeyeiov1alpha1.ConditionReady))
	if readyCond == nil || readyCond.Status != metav1.ConditionTrue {
		t.Errorf("expected Ready condition True, got %+v", readyCond)
	}
}

func TestReconcileTogglesOptionalComponentsAndSecretRefs(t *testing.T) {
	ctx := context.Background()
	le := baseLittleEye("dev", "little-eye")
	le.Spec.DemoApps.Enabled = true
	le.Spec.ClickHouse.PasswordSecretRef = &corev1.SecretKeySelector{
		LocalObjectReference: corev1.LocalObjectReference{Name: "ch-secret"},
		Key:                  "password",
	}
	le.Spec.ApiServer.APIKeysSecretRef = &corev1.SecretKeySelector{
		LocalObjectReference: corev1.LocalObjectReference{Name: "api-secret"},
		Key:                  "keys",
	}

	reconciler, k8s := newTestReconciler(t, le)
	key := types.NamespacedName{Name: le.Name, Namespace: le.Namespace}

	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("reconcile with demo apps enabled: %v", err)
	}

	apiDeploy := &appsv1.Deployment{}
	if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, ComponentApiServer), Namespace: le.Namespace}, apiDeploy); err != nil {
		t.Fatalf("get api-server deployment: %v", err)
	}
	assertEnvHasSecretRef(t, apiDeploy.Spec.Template.Spec.Containers[0].Env, "API_KEYS", "api-secret", "keys")
	assertEnvHasSecretRef(t, apiDeploy.Spec.Template.Spec.Containers[0].Env, "CLICKHOUSE_PASSWORD", "ch-secret", "password")

	demoDeploy := &appsv1.Deployment{}
	if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, ComponentDemoApps), Namespace: le.Namespace}, demoDeploy); err != nil {
		t.Fatalf("expected demo-apps deployment when enabled: %v", err)
	}
	assertEnvHasValue(
		t,
		demoDeploy.Spec.Template.Spec.Containers[0].Env,
		"INGEST_UPSTREAM",
		"http://dev-ingest-server.little-eye.svc.cluster.local:3001",
	)

	// Disable both dashboard and demo-apps and confirm cleanup.
	latest := &littleeyeiov1alpha1.LittleEye{}
	if err := k8s.Get(ctx, key, latest); err != nil {
		t.Fatalf("get latest LittleEye: %v", err)
	}
	disabled := false
	latest.Spec.Dashboard.Enabled = &disabled
	latest.Spec.DemoApps.Enabled = false
	if err := k8s.Update(ctx, latest); err != nil {
		t.Fatalf("update LittleEye: %v", err)
	}

	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("reconcile after disabling optional components: %v", err)
	}

	for _, comp := range []ComponentName{ComponentDashboard, ComponentDemoApps} {
		if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, comp), Namespace: le.Namespace}, &appsv1.Deployment{}); !apierrors.IsNotFound(err) {
			t.Errorf("expected deployment %s to be deleted, got err=%v", comp, err)
		}
		if err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, comp), Namespace: le.Namespace}, &corev1.Service{}); !apierrors.IsNotFound(err) {
			t.Errorf("expected service %s to be deleted, got err=%v", comp, err)
		}
	}
}

func TestReconcileRecreatesInitJobOnConfigChangeAndReportsFailure(t *testing.T) {
	ctx := context.Background()
	le := baseLittleEye("dev", "little-eye")
	reconciler, k8s := newTestReconciler(t, le)
	key := types.NamespacedName{Name: le.Name, Namespace: le.Namespace}

	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("initial reconcile: %v", err)
	}

	jobKey := types.NamespacedName{Name: resourceName(le.Name, ComponentKafkaTopicInit), Namespace: le.Namespace}
	origJob := &batchv1.Job{}
	if err := k8s.Get(ctx, jobKey, origJob); err != nil {
		t.Fatalf("get original kafka init job: %v", err)
	}
	origHash := origJob.Annotations[specHashAnnotation]

	// Change partition count -> triggers deletion of outdated immutable Job.
	latest := &littleeyeiov1alpha1.LittleEye{}
	if err := k8s.Get(ctx, key, latest); err != nil {
		t.Fatalf("get LittleEye: %v", err)
	}
	latest.Spec.Kafka.Partitions = 12
	if err := k8s.Update(ctx, latest); err != nil {
		t.Fatalf("update partitions: %v", err)
	}

	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("reconcile deleting outdated job: %v", err)
	}
	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("reconcile recreating job: %v", err)
	}

	newJob := &batchv1.Job{}
	if err := k8s.Get(ctx, jobKey, newJob); err != nil {
		t.Fatalf("get recreated kafka init job: %v", err)
	}
	if newJob.Annotations[specHashAnnotation] == origHash {
		t.Errorf("expected recreated job to have updated spec hash")
	}

	// Mark Job failed and verify Phase becomes Degraded.
	newJob.Status.Conditions = []batchv1.JobCondition{
		{Type: batchv1.JobFailed, Status: corev1.ConditionTrue},
	}
	if err := k8s.Status().Update(ctx, newJob); err != nil {
		t.Fatalf("mark job failed: %v", err)
	}

	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("reconcile with failed job: %v", err)
	}
	updated := &littleeyeiov1alpha1.LittleEye{}
	if err := k8s.Get(ctx, key, updated); err != nil {
		t.Fatalf("get LittleEye: %v", err)
	}
	if updated.Status.Phase != littleeyeiov1alpha1.PhaseDegraded {
		t.Errorf("expected phase %q on failed init job, got %q", littleeyeiov1alpha1.PhaseDegraded, updated.Status.Phase)
	}
}

func TestReconcileSkipsDisabledInitJobs(t *testing.T) {
	ctx := context.Background()
	disabled := false
	le := baseLittleEye("noinit", "little-eye")
	le.Spec.Kafka.InitJob.Enabled = &disabled
	le.Spec.ClickHouse.InitJob.Enabled = &disabled

	reconciler, k8s := newTestReconciler(t, le)
	key := types.NamespacedName{Name: le.Name, Namespace: le.Namespace}

	if _, err := reconciler.Reconcile(ctx, ctrl.Request{NamespacedName: key}); err != nil {
		t.Fatalf("reconcile with disabled init jobs: %v", err)
	}

	for _, comp := range []ComponentName{ComponentKafkaTopicInit, ComponentClickHouseInit} {
		err := k8s.Get(ctx, types.NamespacedName{Name: resourceName(le.Name, comp), Namespace: le.Namespace}, &batchv1.Job{})
		if !apierrors.IsNotFound(err) {
			t.Errorf("expected job %s not to be created when disabled, got err=%v", comp, err)
		}
	}

	updated := &littleeyeiov1alpha1.LittleEye{}
	if err := k8s.Get(ctx, key, updated); err != nil {
		t.Fatalf("get updated LittleEye: %v", err)
	}
	if updated.Status.Phase != littleeyeiov1alpha1.PhasePending {
		t.Errorf("expected phase %q while deployments wait for readiness, got %q", littleeyeiov1alpha1.PhasePending, updated.Status.Phase)
	}
}

func assertEnvHasValue(t *testing.T, envs []corev1.EnvVar, envName string, want string) {
	t.Helper()
	for _, env := range envs {
		if env.Name != envName {
			continue
		}
		if env.Value != want {
			t.Errorf("env %s = %q, want %q", envName, env.Value, want)
		}
		return
	}
	t.Errorf("env var %s not found", envName)
}

func assertEnvHasSecretRef(t *testing.T, envs []corev1.EnvVar, envName string, secretName string, secretKey string) {
	t.Helper()
	for _, env := range envs {
		if env.Name != envName {
			continue
		}
		if env.ValueFrom == nil || env.ValueFrom.SecretKeyRef == nil {
			t.Fatalf("expected env %s to use SecretKeyRef", envName)
		}
		if env.ValueFrom.SecretKeyRef.Name != secretName || env.ValueFrom.SecretKeyRef.Key != secretKey {
			t.Errorf("env %s secret ref = %s/%s, want %s/%s", envName, env.ValueFrom.SecretKeyRef.Name, env.ValueFrom.SecretKeyRef.Key, secretName, secretKey)
		}
		return
	}
	t.Errorf("env var %s not found", envName)
}
