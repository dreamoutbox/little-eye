package v1alpha1

// ConditionType enumerates status condition types reported on a LittleEye resource.
type ConditionType string

const (
	// ConditionReady summarizes overall availability of the LittleEye deployment.
	ConditionReady ConditionType = "Ready"
	// ConditionKafkaTopicReady tracks completion of the Kafka topic initialization Job.
	ConditionKafkaTopicReady ConditionType = "KafkaTopicReady"
	// ConditionClickHouseSchemaReady tracks completion of the ClickHouse schema initialization Job.
	ConditionClickHouseSchemaReady ConditionType = "ClickHouseSchemaReady"
	// ConditionWorkloadsReady tracks readiness of all enabled application Deployments.
	ConditionWorkloadsReady ConditionType = "WorkloadsReady"
)
