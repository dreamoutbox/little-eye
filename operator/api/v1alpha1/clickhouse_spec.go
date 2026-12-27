package v1alpha1

import corev1 "k8s.io/api/core/v1"

// ClickHouseSpec configures connectivity to the external ClickHouse instance or cluster.
type ClickHouseSpec struct {
	// URL is the ClickHouse HTTP base URL (e.g. "http://clickhouse:8123").
	// +kubebuilder:validation:MinLength=1
	URL string `json:"url"`

	// Database is the ClickHouse database storing trace_events, sessions, and identities.
	// +kubebuilder:default="little_eye"
	// +optional
	Database string `json:"database,omitempty"`

	// Username is the ClickHouse user for HTTP authentication.
	// +kubebuilder:default="default"
	// +optional
	Username string `json:"username,omitempty"`

	// PasswordSecretRef references a Secret key containing the ClickHouse password.
	// +optional
	PasswordSecretRef *corev1.SecretKeySelector `json:"passwordSecretRef,omitempty"`

	// SchemaMode selects SingleNode (MergeTree) or Cluster (ReplicatedMergeTree) DDL.
	// +kubebuilder:default="SingleNode"
	// +optional
	SchemaMode SchemaMode `json:"schemaMode,omitempty"`

	// ClusterName overrides the ClickHouse ON CLUSTER identifier when SchemaMode is Cluster.
	// Defaults to "{cluster}" macro when empty.
	// +optional
	ClusterName string `json:"clusterName,omitempty"`

	// InitJob controls the Job that idempotently initializes the ClickHouse database and tables.
	// +optional
	InitJob InitJobSpec `json:"initJob,omitempty"`
}
