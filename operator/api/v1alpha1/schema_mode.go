package v1alpha1

// SchemaMode selects whether ClickHouse tables use single-node MergeTree or replicated cluster engines.
// +kubebuilder:validation:Enum=SingleNode;Cluster
type SchemaMode string

const (
	// SchemaModeSingleNode creates local MergeTree / ReplacingMergeTree tables.
	SchemaModeSingleNode SchemaMode = "SingleNode"
	// SchemaModeCluster creates ReplicatedMergeTree tables using ON CLUSTER macros.
	SchemaModeCluster SchemaMode = "Cluster"
)
