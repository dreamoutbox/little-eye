package controller

import (
	"context"
	"fmt"
	"sort"
	"strings"

	apimeta "k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

// reconcileObservation bundles component and init Job observations from a single reconcile pass.
type reconcileObservation struct {
	kafkaInitState      InitJobState
	clickHouseInitState InitJobState
	components          map[string]littleeyeiov1alpha1.ComponentStatus
}

// updateStatus computes LittleEyeStatus conditions and phase from obs and persists the status subresource.
//
// Parameters:
//   - ctx: reconciliation context.
//   - le: LittleEye object whose status will be updated.
//   - obs: observed init Job states and Deployment component readiness.
//
// Example:
//
//	err := r.updateStatus(ctx, le, obs)
func (r *LittleEyeReconciler) updateStatus(
	ctx context.Context,
	le *littleeyeiov1alpha1.LittleEye,
	obs reconcileObservation,
) error {
	le.Status.ObservedGeneration = le.Generation
	le.Status.Components = obs.components

	setInitJobCondition(&le.Status.Conditions, le.Generation, littleeyeiov1alpha1.ConditionKafkaTopicReady, obs.kafkaInitState)
	setInitJobCondition(&le.Status.Conditions, le.Generation, littleeyeiov1alpha1.ConditionClickHouseSchemaReady, obs.clickHouseInitState)

	workloadsReady, unreadyNames := summarizeWorkloads(obs.components)
	if workloadsReady {
		apimeta.SetStatusCondition(&le.Status.Conditions, metav1.Condition{
			Type:               string(littleeyeiov1alpha1.ConditionWorkloadsReady),
			Status:             metav1.ConditionTrue,
			ObservedGeneration: le.Generation,
			Reason:             "AllWorkloadsReady",
			Message:            "All enabled LittleEye Deployments have desired ready replicas",
		})
	} else {
		apimeta.SetStatusCondition(&le.Status.Conditions, metav1.Condition{
			Type:               string(littleeyeiov1alpha1.ConditionWorkloadsReady),
			Status:             metav1.ConditionFalse,
			ObservedGeneration: le.Generation,
			Reason:             "WorkloadsProgressing",
			Message:            fmt.Sprintf("Waiting for ready replicas on: %s", strings.Join(unreadyNames, ", ")),
		})
	}

	phase, readyStatus, readyReason, readyMsg := computeOverallPhase(obs.kafkaInitState, obs.clickHouseInitState, workloadsReady, unreadyNames)
	le.Status.Phase = phase
	apimeta.SetStatusCondition(&le.Status.Conditions, metav1.Condition{
		Type:               string(littleeyeiov1alpha1.ConditionReady),
		Status:             readyStatus,
		ObservedGeneration: le.Generation,
		Reason:             readyReason,
		Message:            readyMsg,
	})

	if err := r.Status().Update(ctx, le); err != nil {
		return fmt.Errorf("update LittleEye status: %w", err)
	}
	return nil
}

func setInitJobCondition(
	conditions *[]metav1.Condition,
	generation int64,
	condType littleeyeiov1alpha1.ConditionType,
	state InitJobState,
) {
	switch state {
	case InitJobDisabled:
		apimeta.SetStatusCondition(conditions, metav1.Condition{
			Type:               string(condType),
			Status:             metav1.ConditionTrue,
			ObservedGeneration: generation,
			Reason:             "InitJobDisabled",
			Message:            "Initialization Job is disabled by spec",
		})
	case InitJobSucceeded:
		apimeta.SetStatusCondition(conditions, metav1.Condition{
			Type:               string(condType),
			Status:             metav1.ConditionTrue,
			ObservedGeneration: generation,
			Reason:             "InitJobSucceeded",
			Message:            "Initialization Job completed successfully",
		})
	case InitJobFailed:
		apimeta.SetStatusCondition(conditions, metav1.Condition{
			Type:               string(condType),
			Status:             metav1.ConditionFalse,
			ObservedGeneration: generation,
			Reason:             "InitJobFailed",
			Message:            "Initialization Job failed; inspect Job pod logs",
		})
	default:
		apimeta.SetStatusCondition(conditions, metav1.Condition{
			Type:               string(condType),
			Status:             metav1.ConditionFalse,
			ObservedGeneration: generation,
			Reason:             "InitJobRunning",
			Message:            "Initialization Job is in progress",
		})
	}
}

func summarizeWorkloads(components map[string]littleeyeiov1alpha1.ComponentStatus) (bool, []string) {
	var unready []string
	for name, status := range components {
		if !status.Ready {
			unready = append(unready, name)
		}
	}
	sort.Strings(unready)
	return len(unready) == 0, unready
}

func computeOverallPhase(
	kafkaInit InitJobState,
	clickHouseInit InitJobState,
	workloadsReady bool,
	unreadyNames []string,
) (littleeyeiov1alpha1.Phase, metav1.ConditionStatus, string, string) {
	if kafkaInit == InitJobFailed || clickHouseInit == InitJobFailed {
		return littleeyeiov1alpha1.PhaseDegraded, metav1.ConditionFalse, "InitJobFailed", "One or more initialization Jobs failed"
	}
	if kafkaInit == InitJobRunning || clickHouseInit == InitJobRunning {
		return littleeyeiov1alpha1.PhaseInitializing, metav1.ConditionFalse, "Initializing", "Waiting for Kafka and ClickHouse initialization Jobs"
	}
	if !workloadsReady {
		return littleeyeiov1alpha1.PhasePending, metav1.ConditionFalse, "WorkloadsProgressing", fmt.Sprintf("Waiting for workloads: %s", strings.Join(unreadyNames, ", "))
	}
	return littleeyeiov1alpha1.PhaseReady, metav1.ConditionTrue, "Ready", "LittleEye stack is ready"
}
