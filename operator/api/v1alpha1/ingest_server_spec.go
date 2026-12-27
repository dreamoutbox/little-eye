package v1alpha1

import corev1 "k8s.io/api/core/v1"

// IngestServerSpec configures the ingest-server Deployment and Service.
type IngestServerSpec struct {
	// Replicas is the desired number of ingest-server pods.
	// +kubebuilder:default=1
	// +kubebuilder:validation:Minimum=0
	// +optional
	Replicas *int32 `json:"replicas,omitempty"`

	// Image configures the ingest-server container image.
	// +optional
	Image ImageSpec `json:"image,omitempty"`

	// Service configures the ingest-server Kubernetes Service.
	// +optional
	Service ServiceSpec `json:"service,omitempty"`

	// Resources specifies CPU and memory requests/limits for ingest-server containers.
	// +optional
	Resources corev1.ResourceRequirements `json:"resources,omitempty"`

	// CORSOrigins sets the comma-separated CORS_ORIGINS allowlist (or "*").
	// +kubebuilder:default="*"
	// +optional
	CORSOrigins string `json:"corsOrigins,omitempty"`

	// TrustedProxies sets the comma-separated TRUSTED_PROXIES CIDR/IP allowlist.
	// +optional
	TrustedProxies string `json:"trustedProxies,omitempty"`

	// RateLimitPerMin sets RATE_LIMIT_PER_MIN per client IP on /v1/* endpoints.
	// +kubebuilder:validation:Minimum=1
	// +optional
	RateLimitPerMin *int32 `json:"rateLimitPerMin,omitempty"`

	// RateLimitBurst sets RATE_LIMIT_BURST per client IP on /v1/* endpoints.
	// +kubebuilder:validation:Minimum=1
	// +optional
	RateLimitBurst *int32 `json:"rateLimitBurst,omitempty"`

	// HTTPMaxBodyBytes sets HTTP_MAX_BODY_BYTES for incoming trace payloads.
	// +kubebuilder:validation:Minimum=1
	// +optional
	HTTPMaxBodyBytes *int64 `json:"httpMaxBodyBytes,omitempty"`

	// KafkaMaxMessageBytes sets KAFKA_MAX_MESSAGE_BYTES for produced Kafka messages.
	// +kubebuilder:validation:Minimum=1
	// +optional
	KafkaMaxMessageBytes *int64 `json:"kafkaMaxMessageBytes,omitempty"`

	// RustLog configures the RUST_LOG tracing filter level.
	// +kubebuilder:default="info"
	// +optional
	RustLog string `json:"rustLog,omitempty"`
}
