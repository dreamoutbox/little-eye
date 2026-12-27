package v1alpha1

// KafkaSpec configures connectivity to the external Kafka cluster and topic initialization.
type KafkaSpec struct {
	// Brokers is a comma-separated list of Kafka bootstrap servers (e.g. "kafka:9092").
	// +kubebuilder:validation:MinLength=1
	Brokers string `json:"brokers"`

	// Topic is the Kafka topic storing trace events.
	// +kubebuilder:default="trace-events"
	// +optional
	Topic string `json:"topic,omitempty"`

	// Partitions is the partition count used when creating the topic via the init Job.
	// +kubebuilder:default=6
	// +kubebuilder:validation:Minimum=1
	// +optional
	Partitions int32 `json:"partitions,omitempty"`

	// ReplicationFactor is the replication factor used when creating the topic via the init Job.
	// +kubebuilder:default=1
	// +kubebuilder:validation:Minimum=1
	// +optional
	ReplicationFactor int32 `json:"replicationFactor,omitempty"`

	// InitJob controls the Job that idempotently creates the Kafka topic.
	// +optional
	InitJob InitJobSpec `json:"initJob,omitempty"`
}
