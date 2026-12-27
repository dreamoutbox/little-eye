package v1alpha1

// Phase represents the high-level lifecycle state of a LittleEye deployment.
// +kubebuilder:validation:Enum=Pending;Initializing;Ready;Degraded
type Phase string

const (
	// PhasePending indicates reconciliation has started and resources are being created.
	PhasePending Phase = "Pending"
	// PhaseInitializing indicates schema or Kafka topic initialization Jobs are running.
	PhaseInitializing Phase = "Initializing"
	// PhaseReady indicates all required components are available and healthy.
	PhaseReady Phase = "Ready"
	// PhaseDegraded indicates one or more workloads or init Jobs are unhealthy or failing.
	PhaseDegraded Phase = "Degraded"
)
