package v1alpha1

import corev1 "k8s.io/api/core/v1"

// ApiServerSpec configures the api-server Deployment and Service.
type ApiServerSpec struct {
	// Replicas is the desired number of api-server pods.
	// +kubebuilder:default=1
	// +kubebuilder:validation:Minimum=0
	// +optional
	Replicas *int32 `json:"replicas,omitempty"`

	// Image configures the api-server container image.
	// +optional
	Image ImageSpec `json:"image,omitempty"`

	// Service configures the api-server Kubernetes Service.
	// +optional
	Service ServiceSpec `json:"service,omitempty"`

	// Resources specifies CPU and memory requests/limits for api-server containers.
	// +optional
	Resources corev1.ResourceRequirements `json:"resources,omitempty"`

	// APIKeysSecretRef references a Secret key containing comma-separated API_KEYS.
	// Takes precedence over inline APIKeys when set.
	// +optional
	APIKeysSecretRef *corev1.SecretKeySelector `json:"apiKeysSecretRef,omitempty"`

	// APIKeys provides inline comma-separated API keys for local development only.
	// Prefer APIKeysSecretRef in production environments.
	// +optional
	APIKeys string `json:"apiKeys,omitempty"`

	// CORSOrigins sets the comma-separated CORS_ORIGINS allowlist for dashboard requests.
	// +kubebuilder:default="http://localhost:5173,http://localhost:3000"
	// +optional
	CORSOrigins string `json:"corsOrigins,omitempty"`

	// RustLog configures the RUST_LOG tracing filter level.
	// +kubebuilder:default="info"
	// +optional
	RustLog string `json:"rustLog,omitempty"`
}
