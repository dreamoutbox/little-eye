package v1alpha1

import corev1 "k8s.io/api/core/v1"

// DashboardSpec configures the admin session-replay dashboard Deployment and Service.
type DashboardSpec struct {
	// Enabled toggles deployment of the dashboard workload and Service.
	// +kubebuilder:default=true
	// +optional
	Enabled *bool `json:"enabled,omitempty"`

	// Replicas is the desired number of dashboard pods.
	// +kubebuilder:default=1
	// +kubebuilder:validation:Minimum=0
	// +optional
	Replicas *int32 `json:"replicas,omitempty"`

	// Image configures the dashboard container image.
	// +optional
	Image ImageSpec `json:"image,omitempty"`

	// Service configures the dashboard Kubernetes Service.
	// +optional
	Service ServiceSpec `json:"service,omitempty"`

	// Resources specifies CPU and memory requests/limits for dashboard containers.
	// +optional
	Resources corev1.ResourceRequirements `json:"resources,omitempty"`
}

// IsEnabled reports whether the dashboard should be deployed, defaulting to true.
//
// Example:
//
//	if spec.Dashboard.IsEnabled() { ... }
func (d DashboardSpec) IsEnabled() bool {
	if d.Enabled == nil {
		return true
	}
	return *d.Enabled
}
