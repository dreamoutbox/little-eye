package v1alpha1

// LittleEyeSpec defines the desired state of a LittleEye application stack.
type LittleEyeSpec struct {
	// Kafka configures connectivity to an external Kafka cluster and optional topic init Job.
	// +required
	Kafka KafkaSpec `json:"kafka"`

	// ClickHouse configures connectivity to an external ClickHouse instance/cluster and optional schema init Job.
	// +required
	ClickHouse ClickHouseSpec `json:"clickhouse"`

	// IngestServer configures the HTTP trace ingestion service.
	// +optional
	IngestServer IngestServerSpec `json:"ingestServer,omitempty"`

	// TraceConsumer configures the Kafka-to-ClickHouse batch consumer worker.
	// +optional
	TraceConsumer TraceConsumerSpec `json:"traceConsumer,omitempty"`

	// ApiServer configures the authenticated session query API server.
	// +optional
	ApiServer ApiServerSpec `json:"apiServer,omitempty"`

	// Dashboard configures the optional admin session-replay web UI.
	// +optional
	Dashboard DashboardSpec `json:"dashboard,omitempty"`

	// DemoApps configures optional demo todo applications for end-to-end verification.
	// +optional
	DemoApps DemoAppsSpec `json:"demoApps,omitempty"`
}
