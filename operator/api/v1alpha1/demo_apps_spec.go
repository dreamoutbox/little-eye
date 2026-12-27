package v1alpha1

import corev1 "k8s.io/api/core/v1"

// DemoAppsSpec configures the optional containerized demo applications Deployment and Service.
type DemoAppsSpec struct {
	// Enabled toggles deployment of the demo-apps workload and Service.
	// +kubebuilder:default=false
	// +optional
	Enabled bool `json:"enabled,omitempty"`

	// Replicas is the desired number of demo-apps pods when enabled.
	// +kubebuilder:default=1
	// +kubebuilder:validation:Minimum=0
	// +optional
	Replicas *int32 `json:"replicas,omitempty"`

	// Image configures the demo-apps container image.
	// +optional
	Image ImageSpec `json:"image,omitempty"`

	// Service configures the demo-apps Kubernetes Service.
	// +optional
	Service ServiceSpec `json:"service,omitempty"`

	// Resources specifies CPU and memory requests/limits for demo-apps containers.
	// +optional
	Resources corev1.ResourceRequirements `json:"resources,omitempty"`
}
