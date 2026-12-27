package v1alpha1

import corev1 "k8s.io/api/core/v1"

// ServiceSpec configures how a LittleEye component Service is exposed inside or outside the cluster.
type ServiceSpec struct {
	// Type is the Kubernetes Service type (ClusterIP, NodePort, LoadBalancer).
	// +kubebuilder:default=ClusterIP
	// +optional
	Type corev1.ServiceType `json:"type,omitempty"`

	// Port is the Service port exposed to clients.
	// +kubebuilder:validation:Minimum=1
	// +kubebuilder:validation:Maximum=65535
	// +optional
	Port int32 `json:"port,omitempty"`

	// NodePort pins the node port when Type is NodePort or LoadBalancer.
	// +kubebuilder:validation:Minimum=30000
	// +kubebuilder:validation:Maximum=32767
	// +optional
	NodePort int32 `json:"nodePort,omitempty"`
}
