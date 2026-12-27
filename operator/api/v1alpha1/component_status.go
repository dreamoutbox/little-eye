package v1alpha1

// ComponentStatus summarizes the observed replica readiness of a managed Deployment.
type ComponentStatus struct {
	// DesiredReplicas is the target replica count configured on the Deployment.
	DesiredReplicas int32 `json:"desiredReplicas"`

	// ReadyReplicas is the current number of pods passing readiness probes.
	ReadyReplicas int32 `json:"readyReplicas"`

	// Ready is true when ReadyReplicas meets DesiredReplicas (and DesiredReplicas > 0).
	Ready bool `json:"ready"`
}
