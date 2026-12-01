-- name: LockSartharionHistoryRepair :exec
SELECT pg_advisory_xact_lock(hashtextextended('sartharion-history-402',0));

-- name: NextSartharionHistoryGroup :one
SELECT log_group_id FROM sartharion_history_groups WHERE NOT memberships_done ORDER BY log_group_id LIMIT 1 FOR UPDATE;

-- name: CompleteSartharionHistoryGroup :exec
UPDATE sartharion_history_groups SET memberships_done=true WHERE log_group_id= @log_group_id::uuid;

-- name: NextSartharionHistoryInstance :one
SELECT * FROM sartharion_history_instances WHERE NOT scores_enqueued ORDER BY instance_id LIMIT 1 FOR UPDATE;

-- name: CompleteSartharionHistoryInstance :exec
UPDATE sartharion_history_instances SET scores_enqueued=true WHERE instance_id= @instance_id::uuid;

-- name: SartharionHistoryScoringBlocked :one
SELECT EXISTS (
 SELECT 1 FROM log_instances li WHERE li.id= @instance_id::uuid
 AND (li.name='Obsidian Sanctum' OR EXISTS(SELECT 1 FROM sartharion_history_instances h WHERE h.instance_id=li.id))
 AND (EXISTS(SELECT 1 FROM sartharion_history_groups WHERE NOT memberships_done)
 OR EXISTS(SELECT 1 FROM sartharion_history_instances h WHERE h.instance_id=li.id AND NOT h.scores_enqueued))
)::boolean;

-- name: SartharionHistoryScoreTenants :many
SELECT tenant_id FROM sartharion_history_instances WHERE instance_id= @instance_id::uuid
UNION SELECT tenant_id FROM parse_score_receipts WHERE instance_id= @instance_id::uuid
UNION SELECT tenant_id FROM parse_score_results WHERE instance_id= @instance_id::uuid
UNION SELECT tenant_id FROM parse_variant_results WHERE instance_id= @instance_id::uuid
UNION SELECT tenant_id FROM time_parse_scores WHERE instance_id= @instance_id::uuid
ORDER BY tenant_id;

-- name: ClearSartharionHistoryScores :exec
-- Both independent worker short circuits (receipt AND results) must be cleared.
WITH receipts AS (DELETE FROM parse_score_receipts WHERE instance_id= @instance_id::uuid),
 combined AS (DELETE FROM parse_score_results WHERE instance_id= @instance_id::uuid),
 exact AS (DELETE FROM parse_variant_results WHERE instance_id= @instance_id::uuid)
DELETE FROM time_parse_scores WHERE instance_id= @instance_id::uuid;

-- name: SartharionHistorySummaryTenants :many
SELECT tenant_id FROM sartharion_history_instances
UNION SELECT '00000000-0000-0000-0000-000000000000'::uuid AS tenant_id
ORDER BY tenant_id;

-- name: SartharionHistorySummariesPending :one
SELECT COALESCE((SELECT NOT summaries_enqueued FROM sartharion_history_state WHERE singleton), false)::boolean;

-- name: CompleteSartharionHistorySummaries :exec
UPDATE sartharion_history_state SET summaries_enqueued=true WHERE singleton;
