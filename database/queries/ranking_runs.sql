-- name: TouchLogInstanceRankingSource :exec
UPDATE log_instances
SET updated_at = now()
WHERE id = @instance_id;

-- name: RankingRunIdentitiesByInstanceIDs :many
SELECT
    li.id AS instance_id,
    COALESCE(li.duplicate_group_id, li.id) AS run_id
FROM log_instances li
WHERE li.id = ANY(@instance_ids::uuid[])
ORDER BY li.id;

-- name: RatingRealmsByInstanceIDs :many
-- Capture affected tenants before deleting instances, including invalidated
-- sources that RankingRunSources deliberately excludes.
SELECT DISTINCT realm_id FROM log_instances
WHERE id = ANY(@instance_ids::uuid[])
ORDER BY realm_id;

-- name: RankingRunIdentitiesByLogGroupID :many
SELECT
    li.id AS instance_id,
    COALESCE(li.duplicate_group_id, li.id) AS run_id
FROM log_instances li
WHERE li.log_group_id = @log_group_id
ORDER BY li.id;

-- name: RankingRunLogGroupIDs :many
SELECT DISTINCT li.log_group_id
FROM log_instances li
WHERE COALESCE(li.duplicate_group_id, li.id) = ANY(@run_ids::uuid[])
   OR li.id = ANY(@run_ids::uuid[])
ORDER BY li.log_group_id;

-- name: RankingRunByID :one
SELECT *
FROM ranking_runs
WHERE run_id = @run_id;

-- name: AcquireRankingRunRefreshLock :exec
-- Serialize refresh snapshots and commits across logical-run identity changes.
SELECT pg_advisory_xact_lock(1128813135, 1381322323);

-- name: RankingRunSources :many
WITH affected_runs AS MATERIALIZED (
    SELECT DISTINCT COALESCE(li.duplicate_group_id, li.id) AS run_id
    FROM log_instances_resolved li
    WHERE li.id = ANY(@affected_ids::uuid[])
       OR li.duplicate_group_id = ANY(@affected_ids::uuid[])
),
members AS MATERIALIZED (
    SELECT
        affected_runs.run_id,
        li.id,
        li.realm_id,
        li.name AS instance_name,
        li.difficulty_name,
        li.max_players,
        li.start_time,
        li.end_time,
        li.duplicate_group_id,
        li.updated_at AS instance_updated_at,
        -- A partial upload stays eligible, but clean duplicates take priority.
        EXISTS (
            SELECT 1 FROM log_instance_encounters encounter
            WHERE encounter.instance_id = li.id AND encounter.invalidated_at IS NOT NULL
        ) AS partially_invalid,
        COUNT(DISTINCT coverage.encounter_name) FILTER (
            WHERE coverage.encounter_id IS NOT NULL
        )::integer AS boss_coverage,
        COUNT(DISTINCT coverage.encounter_name) FILTER (
            WHERE coverage_encounter.kill_type = 'clean'
        )::integer AS clean_boss_coverage
    FROM affected_runs
    CROSS JOIN LATERAL (
        SELECT candidate.*
        FROM log_instances_resolved candidate
        JOIN wow_log_groups candidate_group ON candidate_group.id = candidate.log_group_id AND NOT candidate_group.unlisted
        WHERE COALESCE(candidate.duplicate_group_id, candidate.id) = affected_runs.run_id
          AND candidate.invalidated_at IS NULL
        -- Prevent flattening into a hash join that scans all log_instances_resolved.
        OFFSET 0
    ) li
    LEFT JOIN encounter_dps_rankings_resolved coverage ON coverage.instance_id = li.id
    LEFT JOIN log_instance_encounters coverage_encounter ON coverage_encounter.id = coverage.encounter_id
    GROUP BY affected_runs.run_id,
        li.id,
        li.realm_id,
        li.name,
        li.difficulty_name,
        li.max_players,
        li.start_time,
        li.end_time,
        li.duplicate_group_id,
        li.updated_at
),
ranked AS (
    SELECT
        members.*,
        COUNT(*) OVER (PARTITION BY members.run_id)::integer AS member_count,
        (MAX(instance_updated_at) OVER (PARTITION BY members.run_id))::timestamptz AS source_updated_at,
        ROW_NUMBER() OVER (
            PARTITION BY members.run_id
            ORDER BY members.partially_invalid ASC,
                -- When every eligible upload is partial, retain the current representative.
                CASE WHEN members.partially_invalid THEN members.id = incumbent.representative_instance_id END DESC NULLS LAST,
                -- Prefer complete boss kills over partial recordings, even with broader partial coverage.
                members.clean_boss_coverage DESC,
                members.boss_coverage DESC,
                (members.id = members.duplicate_group_id) DESC NULLS LAST,
                members.start_time ASC,
                members.id ASC
        ) AS representative_rank
    FROM members
    LEFT JOIN ranking_runs incumbent ON incumbent.run_id = members.run_id
)
SELECT
    run_id,
    id AS representative_instance_id,
    realm_id,
    instance_name,
    difficulty_name,
    max_players,
    start_time,
    end_time,
    boss_coverage,
    member_count,
    source_updated_at
FROM ranked
WHERE representative_rank = 1
ORDER BY run_id;

-- name: UpsertRankingRun :one
INSERT INTO ranking_runs (
    run_id,
    representative_instance_id,
    realm_id,
    instance_name,
    difficulty_name,
    max_players,
    start_time,
    end_time,
    boss_coverage,
    member_count,
    source_updated_at
) VALUES (
    @run_id,
    @representative_instance_id,
    @realm_id,
    @instance_name,
    @difficulty_name,
    @max_players,
    @start_time,
    @end_time,
    @boss_coverage,
    @member_count,
    @source_updated_at
)
ON CONFLICT (run_id) DO UPDATE SET
    representative_instance_id = EXCLUDED.representative_instance_id,
    realm_id = EXCLUDED.realm_id,
    instance_name = EXCLUDED.instance_name,
    difficulty_name = EXCLUDED.difficulty_name,
    max_players = EXCLUDED.max_players,
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    boss_coverage = EXCLUDED.boss_coverage,
    member_count = EXCLUDED.member_count,
    source_updated_at = EXCLUDED.source_updated_at,
    updated_at = now()
WHERE (
    ranking_runs.representative_instance_id,
    ranking_runs.realm_id,
    ranking_runs.instance_name,
    ranking_runs.difficulty_name,
    ranking_runs.max_players,
    ranking_runs.start_time,
    ranking_runs.end_time,
    ranking_runs.boss_coverage,
    ranking_runs.member_count,
    ranking_runs.source_updated_at
) IS DISTINCT FROM (
    EXCLUDED.representative_instance_id,
    EXCLUDED.realm_id,
    EXCLUDED.instance_name,
    EXCLUDED.difficulty_name,
    EXCLUDED.max_players,
    EXCLUDED.start_time,
    EXCLUDED.end_time,
    EXCLUDED.boss_coverage,
    EXCLUDED.member_count,
    EXCLUDED.source_updated_at
)
RETURNING (xmax = 0) AS created;

-- name: DeleteConflictingRankingRunRepresentatives :many
-- Release representative IDs that moved to a different logical run before the
-- state-based refresh upserts all desired rows in arbitrary UUID order.
DELETE FROM ranking_runs existing
USING (
    SELECT
        unnest(sqlc.arg(run_ids)::uuid[]) AS run_id,
        unnest(sqlc.arg(representative_instance_ids)::uuid[]) AS representative_instance_id
) desired
WHERE existing.representative_instance_id = desired.representative_instance_id
  AND existing.run_id <> desired.run_id
RETURNING existing.run_id;

-- name: DeleteObsoleteRankingRuns :many
DELETE FROM ranking_runs
WHERE run_id = ANY(@affected_ids::uuid[])
  AND NOT (run_id = ANY(@resolved_run_ids::uuid[]))
RETURNING run_id;

-- name: RankingRunRepairVerification :many
WITH members AS MATERIALIZED (
    SELECT
        COALESCE(li.duplicate_group_id, li.id) AS run_id,
        li.id,
        li.realm_id,
        li.name AS instance_name,
        li.difficulty_name,
        li.max_players,
        li.start_time,
        li.end_time,
        li.duplicate_group_id,
        li.updated_at AS instance_updated_at,
        -- A partial upload stays eligible, but clean duplicates take priority.
        EXISTS (
            SELECT 1 FROM log_instance_encounters encounter
            WHERE encounter.instance_id = li.id AND encounter.invalidated_at IS NOT NULL
        ) AS partially_invalid,
        COUNT(DISTINCT coverage.encounter_name) FILTER (
            WHERE coverage.encounter_id IS NOT NULL
        )::integer AS boss_coverage,
        COUNT(DISTINCT coverage.encounter_name) FILTER (
            WHERE coverage_encounter.kill_type = 'clean'
        )::integer AS clean_boss_coverage
    FROM log_instances_resolved li
    JOIN wow_log_groups log_group ON log_group.id = li.log_group_id AND NOT log_group.unlisted
    LEFT JOIN encounter_dps_rankings_resolved coverage ON coverage.instance_id = li.id
    LEFT JOIN log_instance_encounters coverage_encounter ON coverage_encounter.id = coverage.encounter_id
    WHERE li.invalidated_at IS NULL
    GROUP BY li.id, li.duplicate_group_id, li.realm_id, li.name, li.difficulty_name, li.max_players, li.start_time, li.end_time, li.updated_at
),
ranked AS (
    SELECT
        members.*,
        COUNT(*) OVER (PARTITION BY members.run_id)::integer AS member_count,
        (MAX(instance_updated_at) OVER (PARTITION BY members.run_id))::timestamptz AS source_updated_at,
        ROW_NUMBER() OVER (
            PARTITION BY members.run_id
            ORDER BY members.partially_invalid ASC,
                -- When every eligible upload is partial, retain the current representative.
                CASE WHEN members.partially_invalid THEN members.id = incumbent.representative_instance_id END DESC NULLS LAST,
                -- Prefer complete boss kills over partial recordings, even with broader partial coverage.
                members.clean_boss_coverage DESC,
                members.boss_coverage DESC,
                (members.id = members.duplicate_group_id) DESC NULLS LAST,
                members.start_time ASC,
                members.id ASC
        ) AS representative_rank
    FROM members
    LEFT JOIN ranking_runs incumbent ON incumbent.run_id = members.run_id
),
expected AS MATERIALIZED (
    SELECT * FROM ranked
    WHERE representative_rank = 1
),
discrepancies AS (
    SELECT
        expected.run_id,
        (ranking_runs.run_id IS NULL)::boolean AS missing,
        (ranking_runs.run_id IS NOT NULL AND (
            ranking_runs.realm_id,
            ranking_runs.instance_name,
            ranking_runs.difficulty_name,
            ranking_runs.max_players,
            ranking_runs.start_time,
            ranking_runs.end_time,
            ranking_runs.boss_coverage,
            ranking_runs.member_count,
            ranking_runs.source_updated_at
        ) IS DISTINCT FROM (
            expected.realm_id,
            expected.instance_name,
            expected.difficulty_name,
            expected.max_players,
            expected.start_time,
            expected.end_time,
            expected.boss_coverage,
            expected.member_count,
            expected.source_updated_at
        ))::boolean AS stale,
        (ranking_runs.run_id IS NOT NULL
            AND ranking_runs.representative_instance_id <> expected.id)::boolean AS invalid_representative,
        false::boolean AS orphan
    FROM expected
    LEFT JOIN ranking_runs ON ranking_runs.run_id = expected.run_id
    WHERE ranking_runs.run_id IS NULL
       OR ranking_runs.representative_instance_id <> expected.id
       OR (
            ranking_runs.realm_id,
            ranking_runs.instance_name,
            ranking_runs.difficulty_name,
            ranking_runs.max_players,
            ranking_runs.start_time,
            ranking_runs.end_time,
            ranking_runs.boss_coverage,
            ranking_runs.member_count,
            ranking_runs.source_updated_at
       ) IS DISTINCT FROM (
            expected.realm_id,
            expected.instance_name,
            expected.difficulty_name,
            expected.max_players,
            expected.start_time,
            expected.end_time,
            expected.boss_coverage,
            expected.member_count,
            expected.source_updated_at
       )
    UNION ALL
    SELECT
        ranking_runs.run_id,
        false::boolean AS missing,
        false::boolean AS stale,
        false::boolean AS invalid_representative,
        true::boolean AS orphan
    FROM ranking_runs
    WHERE NOT EXISTS (
        SELECT 1
        FROM expected
        WHERE expected.run_id = ranking_runs.run_id
    )
)
SELECT *
FROM discrepancies
ORDER BY run_id
LIMIT @query_limit;
