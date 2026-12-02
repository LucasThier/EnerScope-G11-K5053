-- V31: indexes on foreign keys and lookup columns that had none.
--
-- PostgreSQL does not index a foreign key by itself. Each column below is either filtered on by a query the front end
-- runs often (the versions of a project, a version's history, the latest job of a scenario) or scanned by a
-- foreign-key check when the referenced row is deleted. Without an index each of those is a sequential scan of the
-- whole table. Only indexes are added: nothing is dropped, rewritten or made stricter. Repeatable: IF NOT EXISTS.
-- See docs/considerations.md (2026-12-02, "Read performance").

-- Versions: the project's versions (Project.versions, a unidirectional @OneToMany on versions_id) and the lineage.
CREATE INDEX IF NOT EXISTS idx_version_project        ON version (versions_id);
CREATE INDEX IF NOT EXISTS idx_version_parent         ON version (parent_version_id);

-- A version's change history (Version.nodeChanges / connectionChanges).
CREATE INDEX IF NOT EXISTS idx_node_change_version       ON node_change (node_changes_id);
CREATE INDEX IF NOT EXISTS idx_connection_change_version ON connection_change (connection_changes_id);
CREATE INDEX IF NOT EXISTS idx_node_change_changed_node       ON node_change (changed_node_id);
CREATE INDEX IF NOT EXISTS idx_node_change_result_node        ON node_change (result_node_id);
CREATE INDEX IF NOT EXISTS idx_connection_change_changed_conn ON connection_change (changed_connection_id);
CREATE INDEX IF NOT EXISTS idx_connection_change_result_conn  ON connection_change (result_connection_id);

-- Snapshots: the primary keys are (version_id, node_id) / (version_id, connection_id); the reverse lookup had none.
CREATE INDEX IF NOT EXISTS idx_versionxnode_node             ON versionxnode (node_id);
CREATE INDEX IF NOT EXISTS idx_versionxconnection_connection ON versionxconnection (connection_id);

-- Nodes and connections: identities (merge, conflicts) and the ends of a connection.
CREATE INDEX IF NOT EXISTS idx_base_node_identity       ON base_node (identity_id);
CREATE INDEX IF NOT EXISTS idx_node_connection_identity ON node_connection (identity_id);
CREATE INDEX IF NOT EXISTS idx_node_connection_from     ON node_connection (from_node_id);
CREATE INDEX IF NOT EXISTS idx_node_connection_to       ON node_connection (to_node_id);

-- The components of an investment cost, read for every node whose cost is computed.
CREATE INDEX IF NOT EXISTS idx_investment_cost_component_cost ON investment_cost_component (components_id);

-- A well's decline curve (probabilistic_distribution is deleted with orphan removal).
CREATE INDEX IF NOT EXISTS idx_well_decline_curve ON well (decline_curve_id);

-- Legacy simulator results: the percentile lists of a final result.
CREATE INDEX IF NOT EXISTS idx_final_result_p10_final ON final_result_p10 (final_result_id);
CREATE INDEX IF NOT EXISTS idx_final_result_p50_final ON final_result_p50 (final_result_id);
CREATE INDEX IF NOT EXISTS idx_final_result_p90_final ON final_result_p90 (final_result_id);
CREATE INDEX IF NOT EXISTS idx_final_result_p10_rpn   ON final_result_p10 (result_per_node_id);
CREATE INDEX IF NOT EXISTS idx_final_result_p50_rpn   ON final_result_p50 (result_per_node_id);
CREATE INDEX IF NOT EXISTS idx_final_result_p90_rpn   ON final_result_p90 (result_per_node_id);

-- Version conflicts: the source side (ON DELETE SET NULL) had no index; the other two sides already do.
CREATE INDEX IF NOT EXISTS idx_version_conflict_source ON version_conflict (source_version_id);

-- Comparisons: the items of a version (refusing to delete a version with saved comparisons).
CREATE INDEX IF NOT EXISTS idx_scenario_comparison_item_version ON scenario_comparison_item (version_id);

-- Economic jobs: "is this scenario simulating?" (existsByScenarioIdAndStatusIn), asked on every scenario listing.
CREATE INDEX IF NOT EXISTS idx_economic_job_scenario_status ON economic_job (scenario_id, status);
