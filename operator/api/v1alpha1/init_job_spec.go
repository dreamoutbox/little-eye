package v1alpha1

// InitJobSpec controls an idempotent initialization Job managed by the operator.
type InitJobSpec struct {
	// Enabled determines whether the operator creates and monitors this initialization Job.
	// +kubebuilder:default=true
	// +optional
	Enabled *bool `json:"enabled,omitempty"`

	// Image overrides the container image used to execute the initialization Job.
	// +optional
	Image ImageSpec `json:"image,omitempty"`
}

// IsEnabled reports whether the init Job is enabled, defaulting to true when unset.
//
// Example:
//
//	if spec.Kafka.InitJob.IsEnabled() { ... }
func (j InitJobSpec) IsEnabled() bool {
	if j.Enabled == nil {
		return true
	}
	return *j.Enabled
}
