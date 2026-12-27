package v1alpha1

import corev1 "k8s.io/api/core/v1"

// TraceConsumerSpec configures the trace-consumer Deployment.
type TraceConsumerSpec struct {
	// Replicas is the desired number of trace-consumer pods.
	// +kubebuilder:default=1
	// +kubebuilder:validation:Minimum=0
	// +optional
	Replicas *int32 `json:"replicas,omitempty"`

	// Image configures the trace-consumer container image.
	// +optional
	Image ImageSpec `json:"image,omitempty"`

	// Resources specifies CPU and memory requests/limits for trace-consumer containers.
	// +optional
	Resources corev1.ResourceRequirements `json:"resources,omitempty"`

	// KafkaGroupID overrides KAFKA_GROUP_ID for Kafka consumer offset tracking.
	// +kubebuilder:default="little-eye-trace-consumer"
	// +optional
	KafkaGroupID string `json:"kafkaGroupId,omitempty"`

	// BatchMaxSize sets BATCH_MAX_SIZE before forcing an immediate ClickHouse flush.
	// +kubebuilder:validation:Minimum=1
	// +optional
	BatchMaxSize *int32 `json:"batchMaxSize,omitempty"`

	// FlushIntervalMs sets FLUSH_INTERVAL_MS between periodic ClickHouse flushes.
	// +kubebuilder:validation:Minimum=1
	// +optional
	FlushIntervalMs *int64 `json:"flushIntervalMs,omitempty"`

	// RetryBackoffMs sets RETRY_BACKOFF_MS before retrying failed ClickHouse inserts.
	// +kubebuilder:validation:Minimum=1
	// +optional
	RetryBackoffMs *int64 `json:"retryBackoffMs,omitempty"`

	// RustLog configures the RUST_LOG tracing filter level.
	// +kubebuilder:default="info"
	// +optional
	RustLog string `json:"rustLog,omitempty"`
}
