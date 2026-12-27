package controller

import (
	"strings"
	"testing"

	littleeyeiov1alpha1 "github.com/dreamoutbox/little-eye/operator/api/v1alpha1"
)

func TestBuildClickHouseSchemaFilesSingleNode(t *testing.T) {
	files, err := buildClickHouseSchemaFiles(littleeyeiov1alpha1.ClickHouseSpec{
		URL:        "http://clickhouse:8123",
		Database:   "little_eye",
		SchemaMode: littleeyeiov1alpha1.SchemaModeSingleNode,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if !strings.Contains(files["02_trace_events.sql"], "ENGINE = MergeTree()") {
		t.Errorf("expected MergeTree engine in single-node trace_events DDL")
	}
	if strings.Contains(files["02_trace_events.sql"], "ON CLUSTER") {
		t.Errorf("did not expect ON CLUSTER in single-node DDL")
	}
}

func TestBuildClickHouseSchemaFilesCluster(t *testing.T) {
	files, err := buildClickHouseSchemaFiles(littleeyeiov1alpha1.ClickHouseSpec{
		URL:         "http://clickhouse:8123",
		Database:    "analytics",
		SchemaMode:  littleeyeiov1alpha1.SchemaModeCluster,
		ClusterName: "prod_cluster",
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if !strings.Contains(files["01_database.sql"], "CREATE DATABASE IF NOT EXISTS analytics ON CLUSTER 'prod_cluster'") {
		t.Errorf("unexpected cluster database DDL: %s", files["01_database.sql"])
	}
	if !strings.Contains(files["04_identities.sql"], "ReplicatedReplacingMergeTree('/clickhouse/tables/{shard}/analytics/identities', '{replica}', updated_at)") {
		t.Errorf("unexpected cluster identities DDL: %s", files["04_identities.sql"])
	}
}

func TestBuildClickHouseSchemaFilesRejectsInvalidIdentifiers(t *testing.T) {
	if _, err := buildClickHouseSchemaFiles(littleeyeiov1alpha1.ClickHouseSpec{
		URL:      "http://clickhouse:8123",
		Database: "bad; DROP TABLE x",
	}); err == nil {
		t.Errorf("expected error for invalid database identifier")
	}

	if _, err := buildClickHouseSchemaFiles(littleeyeiov1alpha1.ClickHouseSpec{
		URL:         "http://clickhouse:8123",
		Database:    "little_eye",
		SchemaMode:  littleeyeiov1alpha1.SchemaModeCluster,
		ClusterName: "bad'cluster",
	}); err == nil {
		t.Errorf("expected error for invalid cluster identifier")
	}
}
