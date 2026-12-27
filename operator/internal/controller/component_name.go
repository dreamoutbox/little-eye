package controller

// ComponentName enumerates managed workload and initialization components of a LittleEye instance.
type ComponentName string

const (
	// ComponentIngestServer is the HTTP trace ingestion service.
	ComponentIngestServer ComponentName = "ingest-server"
	// ComponentTraceConsumer is the Kafka-to-ClickHouse batch consumer worker.
	ComponentTraceConsumer ComponentName = "trace-consumer"
	// ComponentApiServer is the authenticated session query API server.
	ComponentApiServer ComponentName = "api-server"
	// ComponentDashboard is the admin session-replay web UI.
	ComponentDashboard ComponentName = "dashboard"
	// ComponentDemoApps is the optional containerized demo todo apps server.
	ComponentDemoApps ComponentName = "demo-apps"
	// ComponentKafkaTopicInit is the Job that creates the Kafka trace topic.
	ComponentKafkaTopicInit ComponentName = "kafka-topic-init"
	// ComponentClickHouseInit is the Job and ConfigMap that initialize the ClickHouse schema.
	ComponentClickHouseInit ComponentName = "clickhouse-schema-init"
)

const (
	defaultImageTag          = "local"
	defaultIngestImageRepo   = "little-eye/ingest-server"
	defaultConsumerImageRepo = "little-eye/trace-consumer"
	defaultApiImageRepo      = "little-eye/api-server"
	defaultDashboardRepo     = "little-eye/dashboard"
	defaultDemoAppsRepo      = "little-eye/demo-apps"
	defaultKafkaInitRepo     = "apache/kafka"
	defaultKafkaInitTag      = "3.9.0"
	defaultCHInitRepo        = "curlimages/curl"
	defaultCHInitTag         = "8.11.1"

	ingestContainerPort    int32 = 3001
	apiContainerPort       int32 = 3002
	nginxContainerPort     int32 = 80
	dashboardDefaultPort   int32 = 3000
	demoAppsDefaultPort    int32 = 5174
	defaultKafkaTopic            = "trace-events"
	defaultKafkaPartitions int32 = 6
	defaultKafkaReplFactor int32 = 1
	defaultCHDatabase            = "little_eye"
	defaultCHUser                = "default"
	defaultRustLog               = "info"
	defaultIngestCORS            = "*"
	defaultApiCORS               = "http://localhost:5173,http://localhost:3000"
	defaultKafkaGroupID          = "little-eye-trace-consumer"
)
