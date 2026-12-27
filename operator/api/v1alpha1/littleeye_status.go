package v1alpha1

import metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

// LittleEyeStatus defines the observed state of a LittleEye deployment.
type LittleEyeStatus struct {
	// Phase summarizes the overall lifecycle state of the managed stack.
	// +optional
	Phase Phase `json:"phase,omitempty"`

	// ObservedGeneration is the most recent metadata.generation reconciled by the controller.
	// +optional
	ObservedGeneration int64 `json:"observedGeneration,omitempty"`

	// Components reports per-component Deployment readiness keyed by component name.
	// +optional
	Components map[string]ComponentStatus `json:"components,omitempty"`

	// Conditions captures detailed status transitions for init Jobs and workloads.
	// +listType=map
	// +listMapKey=type
	// +optional
	Conditions []metav1.Condition `json:"conditions,omitempty"`
}
