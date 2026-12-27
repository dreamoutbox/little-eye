package controller

import (
	"context"
	"fmt"
	"strconv"

	batchv1 "k8s.io/api/batch/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

const (
	initJobBackoffLimit int32 = 10
	scriptFileMode      int32 = 0o755
	sqlFileMode         int32 = 0o644
)

// reconcileKafkaTopicInit ensures the Kafka topic initialization Job runs when enabled.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//
// Example:
//
//	state, err := r.reconcileKafkaTopicInit(ctx, le)
func (r *LittleEyeReconciler) reconcileKafkaTopicInit(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
) (InitJobState, error) {
	if !le.Spec.Kafka.InitJob.IsEnabled() {
		return InitJobDisabled, nil
	}

	kafka := le.Spec.Kafka
	topic := resolveString(kafka.Topic, defaultKafkaTopic)
	partitions := kafka.Partitions
	if partitions <= 0 {
		partitions = defaultKafkaPartitions
	}
	replFactor := kafka.ReplicationFactor
	if replFactor <= 0 {
		replFactor = defaultKafkaReplFactor
	}
	imageRef := kafka.InitJob.Image.ResolveRef(defaultKafkaInitRepo, defaultKafkaInitTag)

	specHash, err := computeSpecHash(struct {
		Brokers           string
		Topic             string
		Partitions        int32
		ReplicationFactor int32
		Image             string
	}{
		Brokers:           kafka.Brokers,
		Topic:             topic,
		Partitions:        partitions,
		ReplicationFactor: replFactor,
		Image:             imageRef,
	})
	if err != nil {
		return InitJobFailed, err
	}

	backoff := initJobBackoffLimit
	labels := commonLabels(le.Name, ComponentKafkaTopicInit)
	job := &batchv1.Job{
		ObjectMeta: metav1.ObjectMeta{
			Name:      resourceName(le.Name, ComponentKafkaTopicInit),
			Namespace: le.Namespace,
			Labels:    labels,
			Annotations: map[string]string{
				specHashAnnotation: specHash,
			},
		},
		Spec: batchv1.JobSpec{
			BackoffLimit: &backoff,
			Template: corev1.PodTemplateSpec{
				ObjectMeta: metav1.ObjectMeta{
					Labels: labels,
				},
				Spec: corev1.PodSpec{
					RestartPolicy: corev1.RestartPolicyOnFailure,
					Containers: []corev1.Container{
						{
							Name:            string(ComponentKafkaTopicInit),
							Image:           imageRef,
							ImagePullPolicy: kafka.InitJob.Image.ResolvePullPolicy(),
							Command:         []string{"/opt/kafka/bin/kafka-topics.sh"},
							Args: []string{
								"--bootstrap-server", kafka.Brokers,
								"--create",
								"--topic", topic,
								"--partitions", strconv.FormatInt(int64(partitions), 10),
								"--replication-factor", strconv.FormatInt(int64(replFactor), 10),
								"--if-not-exists",
							},
						},
					},
				},
			},
		},
	}

	return r.reconcileImmutableJob(ctx, le, job)
}

// reconcileClickHouseSchemaInit ensures the ClickHouse schema ConfigMap and init Job run when enabled.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: owning LittleEye custom resource.
//
// Example:
//
//	state, err := r.reconcileClickHouseSchemaInit(ctx, le)
func (r *LittleEyeReconciler) reconcileClickHouseSchemaInit(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
) (InitJobState, error) {
	if !le.Spec.ClickHouse.InitJob.IsEnabled() {
		return InitJobDisabled, nil
	}

	schemaFiles, err := buildClickHouseSchemaFiles(le.Spec.ClickHouse)
	if err != nil {
		return InitJobFailed, fmt.Errorf("build clickhouse schema files: %w", err)
	}

	if err := r.reconcileConfigMap(ctx, le, ComponentClickHouseInit, schemaFiles); err != nil {
		return InitJobFailed, err
	}

	ch := le.Spec.ClickHouse
	imageRef := ch.InitJob.Image.ResolveRef(defaultCHInitRepo, defaultCHInitTag)
	specHash, err := computeSpecHash(struct {
		URL         string
		Database    string
		Username    string
		SchemaMode  littleeyeiov1alpha1.SchemaMode
		ClusterName string
		Image       string
	}{
		URL:         ch.URL,
		Database:    resolveString(ch.Database, defaultCHDatabase),
		Username:    resolveString(ch.Username, defaultCHUser),
		SchemaMode:  ch.SchemaMode,
		ClusterName: ch.ClusterName,
		Image:       imageRef,
	})
	if err != nil {
		return InitJobFailed, err
	}

	backoff := initJobBackoffLimit
	execMode := scriptFileMode
	sqlMode := sqlFileMode
	cmName := resourceName(le.Name, ComponentClickHouseInit)
	labels := commonLabels(le.Name, ComponentClickHouseInit)

	job := &batchv1.Job{
		ObjectMeta: metav1.ObjectMeta{
			Name:      cmName,
			Namespace: le.Namespace,
			Labels:    labels,
			Annotations: map[string]string{
				specHashAnnotation: specHash,
			},
		},
		Spec: batchv1.JobSpec{
			BackoffLimit: &backoff,
			Template: corev1.PodTemplateSpec{
				ObjectMeta: metav1.ObjectMeta{
					Labels: labels,
				},
				Spec: corev1.PodSpec{
					RestartPolicy: corev1.RestartPolicyOnFailure,
					Containers: []corev1.Container{
						{
							Name:            string(ComponentClickHouseInit),
							Image:           imageRef,
							ImagePullPolicy: ch.InitJob.Image.ResolvePullPolicy(),
							Command:         []string{"/scripts/apply_schema.sh"},
							Env:             clickHouseEnvVars(ch),
							VolumeMounts: []corev1.VolumeMount{
								{Name: "init-scripts", MountPath: "/scripts", ReadOnly: true},
								{Name: "init-sql", MountPath: "/sql", ReadOnly: true},
							},
						},
					},
					Volumes: []corev1.Volume{
						{
							Name: "init-scripts",
							VolumeSource: corev1.VolumeSource{
								ConfigMap: &corev1.ConfigMapVolumeSource{
									LocalObjectReference: corev1.LocalObjectReference{Name: cmName},
									DefaultMode:          &execMode,
									Items: []corev1.KeyToPath{
										{Key: "apply_schema.sh", Path: "apply_schema.sh"},
									},
								},
							},
						},
						{
							Name: "init-sql",
							VolumeSource: corev1.VolumeSource{
								ConfigMap: &corev1.ConfigMapVolumeSource{
									LocalObjectReference: corev1.LocalObjectReference{Name: cmName},
									DefaultMode:          &sqlMode,
									Items: []corev1.KeyToPath{
										{Key: "01_database.sql", Path: "01_database.sql"},
										{Key: "02_trace_events.sql", Path: "02_trace_events.sql"},
										{Key: "03_sessions.sql", Path: "03_sessions.sql"},
										{Key: "04_identities.sql", Path: "04_identities.sql"},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	return r.reconcileImmutableJob(ctx, le, job)
}
