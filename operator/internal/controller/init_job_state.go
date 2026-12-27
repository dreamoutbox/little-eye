package controller

// InitJobState captures the observed lifecycle state of a managed initialization Job.
type InitJobState string

const (
	// InitJobDisabled means the user disabled this initialization Job in the CR spec.
	InitJobDisabled InitJobState = "Disabled"
	// InitJobRunning means the Job is currently executing or pending recreation.
	InitJobRunning InitJobState = "Running"
	// InitJobSucceeded means the Job completed successfully.
	InitJobSucceeded InitJobState = "Succeeded"
	// InitJobFailed means the Job exhausted retries without succeeding.
	InitJobFailed InitJobState = "Failed"
)
