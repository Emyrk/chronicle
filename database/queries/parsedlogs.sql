-- name: DeleteAllParsedLogsByGroupID :exec
DELETE FROM
  parsed_log_group
WHERE
  id = $1
;

-- name: DeleteLogInstanceByIDAndGroup :one
DELETE FROM
  log_instances
WHERE
  id = $1
  AND log_group_id = $2
RETURNING
  id
;

-- name: PruneParsedInstanceFromLogOutput :exec
UPDATE
  river_job
SET
  metadata = jsonb_set(
    metadata,
    '{output,instances}',
    COALESCE(
      (
        SELECT
          jsonb_agg(elem)
        FROM
          jsonb_array_elements(COALESCE(metadata -> 'output' -> 'instances', '[]'::jsonb)) AS elem
        WHERE
          elem ->> 'id' <> sqlc.arg(instance_id)::text
      ),
      '[]'::jsonb
    ),
    true
  )
WHERE
  args ->> 'log_group_id' = sqlc.arg(log_group_id)::text
  AND kind = 'log-parse'
;

-- name: LockWoWLogGroupParseGeneration :one
SELECT parse_generation
FROM wow_log_groups
WHERE id = $1
FOR UPDATE
;

-- name: AdvanceWoWLogGroupParseGeneration :one
UPDATE wow_log_groups
SET parse_generation = parse_generation + 1,
    updated_at = NOW()
WHERE id = $1
RETURNING parse_generation
;

-- name: CarryForwardFinalizedParsedLogGroup :exec
UPDATE parsed_log_group
SET parse_generation = @parse_generation
WHERE id = @id
  AND finalized_at IS NOT NULL
;

-- name: InsertParsedLogGroup :exec
INSERT INTO parsed_log_group (id, parse_generation, finalized_at)
SELECT wow_log_groups.id, wow_log_groups.parse_generation, NOW()
FROM wow_log_groups
WHERE wow_log_groups.id = $1
;

-- name: InsertStagedParsedLogGroup :exec
INSERT INTO parsed_log_group (id, parse_generation, finalized_at)
VALUES (@id, @parse_generation, NULL)
;

-- name: FinalizeParsedLogGroup :one
UPDATE parsed_log_group
SET finalized_at = NOW()
WHERE id = @id
  AND parse_generation = @parse_generation
RETURNING finalized_at
;

-- name: IsParsedLogGroupVisible :one
SELECT EXISTS(
  SELECT 1
  FROM parsed_log_group plg
  JOIN wow_log_groups wlg ON wlg.id = plg.id
  WHERE plg.id = $1
    AND plg.parse_generation = wlg.parse_generation
    AND plg.finalized_at IS NOT NULL
)
;

-- name: GetParsedLogGroupByID :one
SELECT *
FROM parsed_log_group
WHERE id = $1
;

-- name: InsertInstance :one
INSERT INTO
  log_instances (id, realm_id, log_group_id, name, hashed_slug, guild_id, start_time, end_time, capabilities, versions, recorder_name, recorder_guid, parser_version, difficulty_name, max_players, dynamic_difficulty, mixed_difficulty, vehicle_control_intervals, category, invalidated_at, invalid_reason, difficulty_normalized)
VALUES
  ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, true)
ON CONFLICT (hashed_slug) WHERE hashed_slug IS NOT NULL DO NOTHING
RETURNING *
;

-- name: InsertEncounter :one
INSERT INTO
  log_instance_encounters (id, instance_id, name, map_id, kill_type, remaining, boss, start_time, end_time, ranking_start_offset_ms, ranking_end_offset_ms, difficulty, encounter_variant, encounter_variant_tooltip, encounter_variant_tooltip_data)
VALUES
  ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
RETURNING *
;

-- name: InsertInstanceDifficulty :exec
INSERT INTO log_instance_difficulties (instance_id, difficulty)
VALUES (@instance_id, @difficulty)
ON CONFLICT DO NOTHING;

-- name: InstanceDifficultiesByInstanceID :many
-- Return all observed modes for analysis. Clear eligibility is stored separately
-- from boss attempts only; trash must not determine mixed-clear status.
SELECT DISTINCT encounter.instance_id,
       COALESCE(encounter.difficulty, instance.difficulty_name)::text AS difficulty
FROM log_instance_encounters encounter
JOIN log_instances_resolved instance ON instance.id = encounter.instance_id
WHERE encounter.instance_id = @instance_id
ORDER BY difficulty;

-- name: GetInstancesByLogGroupID :many
SELECT
  *
FROM
  log_instances_guild
WHERE
  log_group_id = $1;

-- name: Instance :one
SELECT
  *
FROM
  log_instances_guild
WHERE
  log_instances_guild.id = $1
;

-- name: InstanceWithUnlisted :one
SELECT sqlc.embed(log_instances_guild), wow_log_groups.unlisted
FROM log_instances_guild
JOIN wow_log_groups ON wow_log_groups.id = log_instances_guild.log_group_id
WHERE log_instances_guild.id = $1;

-- name: PublicInstance :one
SELECT log_instances_guild.*
FROM log_instances_guild
JOIN wow_log_groups ON wow_log_groups.id = log_instances_guild.log_group_id AND NOT wow_log_groups.unlisted
WHERE log_instances_guild.id = $1;

-- name: PublicInstanceBySlug :one
SELECT log_instances_guild.*
FROM log_instances_guild
JOIN wow_log_groups ON wow_log_groups.id = log_instances_guild.log_group_id AND NOT wow_log_groups.unlisted
WHERE log_instances_guild.hashed_slug = $1;

-- name: InstanceBySlug :one
SELECT
  *
FROM
  log_instances_guild
WHERE
  hashed_slug = $1 AND hashed_slug != ''
;

-- name: InstanceBySlugWithUnlisted :one
SELECT sqlc.embed(log_instances_guild), wow_log_groups.unlisted
FROM log_instances_guild
JOIN wow_log_groups ON wow_log_groups.id = log_instances_guild.log_group_id
WHERE log_instances_guild.hashed_slug = $1
  AND log_instances_guild.hashed_slug != '';

-- name: GetInstanceLogOwner :one
SELECT wow_log_groups.owner
FROM log_instances_guild
JOIN wow_log_groups ON wow_log_groups.id = log_instances_guild.log_group_id
WHERE log_instances_guild.id = $1;

-- name: EncountersByInstanceID :many
SELECT
  *
FROM
  log_instance_encounters
WHERE
  instance_id = $1
;

-- name: InsertInstanceUnits :batchexec
INSERT INTO
  log_instance_units (instance_id, unit_guid, name, entry, owner_guid, category)
VALUES
  ($1, $2, $3, $4, $5, $6)
;

-- name: InsertInstancePlayers :batchexec
INSERT INTO
  log_instance_players (instance_id, unit_guid, name, level, class, race, faction, guild_id, realm_id)
VALUES
  ($1, $2, $3, $4, $5, $6, $7, $8, $9)
;

-- name: InsertEncounterCharacterFights :batchexec
INSERT INTO
  log_instance_encounter_hostiles (id, boss, encounter_id, periods)
VALUES
  ($1, $2, $3, $4)
;

-- name: GetInstanceEncounterCharacterFights :many
SELECT
  *
FROM
  log_instance_encounter_hostiles
WHERE
  encounter_id IN (SELECT id FROM log_instance_encounters WHERE instance_id = $1)
;
-- name: InsertEncounterPhase :exec
INSERT INTO
  log_instance_encounter_phases (id, encounter_id, key, name, phase_order, start_offset_ms, end_offset_ms, kill_type)
VALUES
  ($1, $2, $3, $4, $5, $6, $7, $8)
;

-- name: GetEncounterPhasesByInstanceID :many
SELECT
  *
FROM
  log_instance_encounter_phases
WHERE
  encounter_id IN (SELECT id FROM log_instance_encounters WHERE instance_id = $1)
ORDER BY
  encounter_id, phase_order
;


-- name: InstanceUnitsByInstanceID :many
SELECT
  *
FROM
  log_instance_units
WHERE
  instance_id = $1
;

-- name: InstancePlayersByInstanceID :many
SELECT
  *
FROM
  log_instance_players
WHERE
  instance_id = $1
;

-- name: ListRecentInstances :many
SELECT
    li.id,
    li.hashed_slug as slug,
  COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) as name,
    li.realm_id,
    wsr.name as realm_name,
    wlg.owner as uploader_id,
    u.username as uploader_name,
    wlg.created_at as uploaded_at,
    COALESCE(
        (SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id),
        wlg.created_at
    ) as first_encounter_time,
    (SELECT COUNT(*) FROM log_instance_players lip WHERE lip.instance_id = li.id) as player_count,
    (SELECT COUNT(*) FROM log_instance_encounters lie WHERE lie.instance_id = li.id AND lie.boss = true) as boss_count,
    (SELECT COUNT(*) FROM log_instance_encounters lie WHERE lie.instance_id = li.id AND lie.boss = true AND lie.kill_type IN ('clean', 'partial')) as boss_kills,
    COALESCE((SELECT EXTRACT(EPOCH FROM (MAX(lie.end_time) - MIN(lie.start_time))) * 1000
     FROM log_instance_encounters lie WHERE lie.instance_id = li.id), 0)::float8 as duration_ms,
    iom.total_combat_duration_ms as combat_duration_ms,
    g.id as guild_id,
    g.name as guild_name,
    EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug) as has_youtube_video,
    li.duplicate_group_id,
    li.recorder_name,
    li.difficulty_name,
    li.max_players,
    li.dynamic_difficulty
FROM log_instances_resolved li
JOIN parsed_log_group plg ON plg.id = li.log_group_id
JOIN wow_log_groups wlg ON wlg.id = plg.id
  AND plg.parse_generation = wlg.parse_generation
  AND plg.finalized_at IS NOT NULL
  AND NOT wlg.unlisted
LEFT JOIN instance_overview_metrics iom ON iom.instance_id = li.id
LEFT JOIN server_upload_meta sm ON sm.log_group_id = li.log_group_id
JOIN users u ON u.id = wlg.owner
JOIN wow_server_realms wsr ON wsr.id = li.realm_id
LEFT JOIN guilds g ON g.id = li.guild_id
WHERE true
    -- Filter by instance names
    AND CASE
        WHEN cardinality(@instance_names :: text[]) > 0 THEN
      COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) = ANY(@instance_names :: text[])
        ELSE true
    END
    -- Filter by video presence
    AND CASE
        WHEN @has_video :: text = 'true' THEN
            EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug)
        WHEN @has_video :: text = 'false' THEN
            NOT EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug)
        ELSE true
    END
    -- Filter by realm
    AND CASE
        WHEN @realm_id :: uuid != '00000000-0000-0000-0000-000000000000'::uuid THEN
            li.realm_id = @realm_id
        ELSE true
    END
    -- Filter by guild
    AND CASE
        WHEN @guild_id :: uuid != '00000000-0000-0000-0000-000000000000'::uuid THEN
            li.guild_id = @guild_id
        ELSE true
    END
    -- Cursor pagination (first_encounter_time, id) - pass '0001-01-01' to skip
    AND CASE
        WHEN @cursor_time :: timestamptz != '0001-01-01'::timestamptz THEN
            (COALESCE((SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id), wlg.created_at) < @cursor_time
             OR (COALESCE((SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id), wlg.created_at) = @cursor_time AND li.id < @cursor_id :: uuid))
        ELSE true
    END
ORDER BY first_encounter_time DESC, li.id DESC
LIMIT @limit_count;

-- name: ListInstancesByTimeRange :many
SELECT
    li.id,
    li.hashed_slug as slug,
  COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) as name,
    li.realm_id,
    wsr.name as realm_name,
    wlg.owner as uploader_id,
    u.username as uploader_name,
    wlg.created_at as uploaded_at,
    COALESCE(
        (SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id),
        wlg.created_at
    ) as first_encounter_time,
    (SELECT COUNT(*) FROM log_instance_players lip WHERE lip.instance_id = li.id) as player_count,
    (SELECT COUNT(*) FROM log_instance_encounters lie WHERE lie.instance_id = li.id AND lie.boss = true) as boss_count,
    (SELECT COUNT(*) FROM log_instance_encounters lie WHERE lie.instance_id = li.id AND lie.boss = true AND lie.kill_type IN ('clean', 'partial')) as boss_kills,
    COALESCE((SELECT EXTRACT(EPOCH FROM (MAX(lie.end_time) - MIN(lie.start_time))) * 1000
     FROM log_instance_encounters lie WHERE lie.instance_id = li.id), 0)::float8 as duration_ms,
    iom.total_combat_duration_ms as combat_duration_ms,
    g.id as guild_id,
    g.name as guild_name,
    EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug) as has_youtube_video,
    li.duplicate_group_id,
    li.recorder_name,
    li.difficulty_name,
    li.max_players,
    li.dynamic_difficulty,
    li.mixed_difficulty
FROM log_instances_resolved li
JOIN parsed_log_group plg ON plg.id = li.log_group_id
JOIN wow_log_groups wlg ON wlg.id = plg.id
  AND plg.parse_generation = wlg.parse_generation
  AND plg.finalized_at IS NOT NULL
  AND NOT wlg.unlisted
LEFT JOIN instance_overview_metrics iom ON iom.instance_id = li.id
LEFT JOIN server_upload_meta sm ON sm.log_group_id = li.log_group_id
JOIN users u ON u.id = wlg.owner
JOIN wow_server_realms wsr ON wsr.id = li.realm_id
LEFT JOIN guilds g ON g.id = li.guild_id
WHERE true
    -- Time range filter (required)
    AND COALESCE(
        (SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id),
        wlg.created_at
    ) >= @start_time :: timestamptz
    AND COALESCE(
        (SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id),
        wlg.created_at
    ) < @end_time :: timestamptz
    -- Filter by instance names
    AND CASE
        WHEN cardinality(@instance_names :: text[]) > 0 THEN
        COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) = ANY(@instance_names :: text[])
        ELSE true
    END
    -- Filter by video presence
    AND CASE
        WHEN @has_video :: text = 'true' THEN
            EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug)
        WHEN @has_video :: text = 'false' THEN
            NOT EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug)
        ELSE true
    END
    -- Filter by realm
    AND CASE
        WHEN @realm_id :: uuid != '00000000-0000-0000-0000-000000000000'::uuid THEN
            li.realm_id = @realm_id
        ELSE true
    END
    -- Filter by guild
    AND CASE
        WHEN @guild_id :: uuid != '00000000-0000-0000-0000-000000000000'::uuid THEN
            li.guild_id = @guild_id
        ELSE true
    END
    -- Filter by player GUID
    AND CASE
        WHEN @player_guid :: wow_guid != '0x0000000000000000' :: wow_guid THEN
            EXISTS (SELECT 1 FROM log_instance_players lip_filter WHERE lip_filter.instance_id = li.id AND lip_filter.unit_guid = @player_guid)
        ELSE true
    END
ORDER BY first_encounter_time DESC, li.id DESC
LIMIT CASE WHEN @limit_count :: int > 0 THEN @limit_count ELSE NULL END
OFFSET @offset_count;

-- name: ListRecentInstanceGroups :many
-- Pages logical runs, then returns every upload in each selected duplicate group.
-- The first row for each run is its representative: most boss encounters, then
-- most total encounters, then the duplicate-group anchor and stable tie-breakers.
WITH matching_runs AS (
    SELECT DISTINCT COALESCE(li.duplicate_group_id, li.id) AS run_id
    FROM log_instances_resolved li
    JOIN parsed_log_group plg ON plg.id = li.log_group_id
    JOIN wow_log_groups wlg ON wlg.id = plg.id
      AND plg.parse_generation = wlg.parse_generation
      AND plg.finalized_at IS NOT NULL
      AND NOT wlg.unlisted
    LEFT JOIN server_upload_meta sm ON sm.log_group_id = li.log_group_id
    WHERE (
          (li.start_time >= @start_time::timestamptz AND li.start_time < @end_time::timestamptz)
          OR (
              li.start_time IS NULL
              AND wlg.created_at >= @start_time::timestamptz
              AND wlg.created_at < @end_time::timestamptz
          )
      )
      AND (
          COALESCE(cardinality(@instance_names::text[]), 0) = 0
          OR COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) = ANY(@instance_names::text[])
      )
      AND (
          @has_video::text = ''
          OR (
              @has_video::text = 'true'
              AND EXISTS (
                  SELECT 1
                  FROM log_instance_youtube_timestamped yt
                  WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug
              )
          )
          OR (
              @has_video::text = 'false'
              AND NOT EXISTS (
                  SELECT 1
                  FROM log_instance_youtube_timestamped yt
                  WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug
              )
          )
      )
      AND (
          @realm_id::uuid = '00000000-0000-0000-0000-000000000000'::uuid
          OR li.realm_id = @realm_id::uuid
      )
      AND (
          @guild_id::uuid = '00000000-0000-0000-0000-000000000000'::uuid
          OR li.guild_id = @guild_id::uuid
      )
      AND (
          @player_guid::wow_guid = '0x0000000000000000'::wow_guid
          OR EXISTS (
              SELECT 1
              FROM log_instance_players lip_filter
              WHERE lip_filter.instance_id = li.id
                AND lip_filter.unit_guid = @player_guid
          )
      )
      AND (
          NOT @has_positions::boolean
          OR 'unit-position' = ANY(li.capabilities)
      )
),
instance_rows AS (
    SELECT
        li.id,
        li.hashed_slug AS slug,
        COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) AS name,
        li.realm_id,
        wsr.name AS realm_name,
        wlg.owner AS uploader_id,
        u.username AS uploader_name,
        wlg.created_at AS uploaded_at,
        COALESCE(li.start_time, encounters.first_encounter_time, wlg.created_at)::timestamptz AS first_encounter_time,
        COALESCE(players.player_count, 0)::bigint AS player_count,
        COALESCE(encounters.boss_count, 0)::bigint AS boss_count,
        COALESCE(encounters.encounter_count, 0)::bigint AS encounter_count,
        COALESCE(encounters.boss_kills, 0)::bigint AS boss_kills,
        COALESCE(encounters.duration_ms, 0)::float8 AS duration_ms,
        iom.total_combat_duration_ms AS combat_duration_ms,
        g.id AS guild_id,
        g.name AS guild_name,
        youtube.has_youtube_video,
        li.duplicate_group_id,
        COALESCE(li.duplicate_group_id, li.id) AS run_id,
        li.recorder_name,
        li.difficulty_name,
        li.max_players,
        li.dynamic_difficulty,
        li.mixed_difficulty,
        ('unit-position' = ANY(li.capabilities))::boolean AS has_positions
    FROM log_instances_resolved li
    JOIN matching_runs ON matching_runs.run_id = COALESCE(li.duplicate_group_id, li.id)
    JOIN parsed_log_group plg ON plg.id = li.log_group_id
    JOIN wow_log_groups wlg ON wlg.id = plg.id
      AND plg.parse_generation = wlg.parse_generation
      AND plg.finalized_at IS NOT NULL
      AND NOT wlg.unlisted
    LEFT JOIN instance_overview_metrics iom ON iom.instance_id = li.id
    LEFT JOIN server_upload_meta sm ON sm.log_group_id = li.log_group_id
    JOIN users u ON u.id = wlg.owner
    JOIN wow_server_realms wsr ON wsr.id = li.realm_id
    LEFT JOIN guilds g ON g.id = li.guild_id
    LEFT JOIN LATERAL (
        SELECT COUNT(*)::bigint AS player_count
        FROM log_instance_players lip
        WHERE lip.instance_id = li.id
    ) players ON true
    LEFT JOIN LATERAL (
        SELECT
            MIN(lie.start_time) AS first_encounter_time,
            COUNT(*)::bigint AS encounter_count,
            COUNT(*) FILTER (WHERE lie.boss = true)::bigint AS boss_count,
            COUNT(*) FILTER (
                WHERE lie.boss = true
                  AND lie.kill_type IN ('clean', 'partial')
            )::bigint AS boss_kills,
            EXTRACT(EPOCH FROM (MAX(lie.end_time) - MIN(lie.start_time))) * 1000 AS duration_ms
        FROM log_instance_encounters lie
        WHERE lie.instance_id = li.id
    ) encounters ON true
    LEFT JOIN LATERAL (
        SELECT EXISTS (
            SELECT 1
            FROM log_instance_youtube_timestamped yt
            WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug
        ) AS has_youtube_video
    ) youtube ON true
),
ranked_instances AS (
    SELECT
        instance_rows.*,
        ROW_NUMBER() OVER (
            PARTITION BY instance_rows.run_id
            ORDER BY
                instance_rows.boss_count DESC,
                instance_rows.encounter_count DESC,
                (instance_rows.id = instance_rows.duplicate_group_id) DESC NULLS LAST,
                instance_rows.first_encounter_time ASC,
                instance_rows.id ASC
        ) AS representative_rank
    FROM instance_rows
    JOIN matching_runs USING (run_id)
),
selected_runs AS (
    SELECT
        id,
        run_id,
        first_encounter_time,
        -- prefer_replay groups runs: replays, then videos, then the rest.
        CASE
            WHEN NOT @prefer_replay::boolean THEN 0
            WHEN has_positions THEN 0
            WHEN has_youtube_video THEN 1
            ELSE 2
        END AS preference_rank
    FROM ranked_instances
    WHERE representative_rank = 1
    ORDER BY preference_rank ASC, first_encounter_time DESC, id DESC
    LIMIT CASE WHEN @limit_count::int > 0 THEN @limit_count ELSE NULL END
    OFFSET @offset_count
)
SELECT
    ranked_instances.id,
    ranked_instances.slug,
    ranked_instances.name,
    ranked_instances.realm_id,
    ranked_instances.realm_name,
    ranked_instances.uploader_id,
    ranked_instances.uploader_name,
    ranked_instances.uploaded_at,
    ranked_instances.first_encounter_time,
    ranked_instances.player_count,
    ranked_instances.boss_count,
    ranked_instances.boss_kills,
    ranked_instances.duration_ms,
    ranked_instances.combat_duration_ms,
    ranked_instances.guild_id,
    ranked_instances.guild_name,
    ranked_instances.has_youtube_video,
    ranked_instances.duplicate_group_id,
    ranked_instances.recorder_name,
    ranked_instances.difficulty_name,
    ranked_instances.max_players,
    ranked_instances.dynamic_difficulty,
    ranked_instances.mixed_difficulty,
    ranked_instances.has_positions
FROM ranked_instances
JOIN selected_runs USING (run_id)
ORDER BY
    selected_runs.preference_rank ASC,
    selected_runs.first_encounter_time DESC,
    selected_runs.id DESC,
    ranked_instances.representative_rank ASC;

-- name: ListRecentInstancesByPlayer :many
SELECT DISTINCT ON (
        COALESCE((SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id), wlg.created_at),
        li.id
    )
    li.id,
    li.hashed_slug as slug,
    COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) as name,
    li.realm_id,
    wsr.name as realm_name,
    wlg.owner as uploader_id,
    u.username as uploader_name,
    wlg.created_at as uploaded_at,
    COALESCE(
        (SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id),
        wlg.created_at
    ) as first_encounter_time,
    (SELECT COUNT(*) FROM log_instance_players lip2 WHERE lip2.instance_id = li.id) as player_count,
    (SELECT COUNT(*) FROM log_instance_encounters lie WHERE lie.instance_id = li.id AND lie.boss = true) as boss_count,
    (SELECT COUNT(*) FROM log_instance_encounters lie WHERE lie.instance_id = li.id AND lie.boss = true AND lie.kill_type IN ('clean', 'partial')) as boss_kills,
    COALESCE((SELECT EXTRACT(EPOCH FROM (MAX(lie.end_time) - MIN(lie.start_time))) * 1000
     FROM log_instance_encounters lie WHERE lie.instance_id = li.id), 0)::float8 as duration_ms,
    g.id as guild_id,
    g.name as guild_name,
    EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug) as has_youtube_video,
    li.duplicate_group_id,
    li.recorder_name,
    li.difficulty_name,
    li.max_players,
    li.dynamic_difficulty
FROM log_instances_resolved li
JOIN log_instance_players lip ON lip.instance_id = li.id
JOIN parsed_log_group plg ON plg.id = li.log_group_id
JOIN wow_log_groups wlg ON wlg.id = plg.id
  AND plg.parse_generation = wlg.parse_generation
  AND plg.finalized_at IS NOT NULL
  AND NOT wlg.unlisted
LEFT JOIN server_upload_meta sm ON sm.log_group_id = li.log_group_id
JOIN users u ON u.id = wlg.owner
JOIN wow_server_realms wsr ON wsr.id = li.realm_id
LEFT JOIN guilds g ON g.id = li.guild_id
WHERE lip.name ILIKE @player_name
    -- Filter by instance names
    AND CASE
        WHEN cardinality(@instance_names :: text[]) > 0 THEN
      COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) = ANY(@instance_names :: text[])
        ELSE true
    END
    -- Filter by video presence
    AND CASE
        WHEN @has_video :: text = 'true' THEN
            EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug)
        WHEN @has_video :: text = 'false' THEN
            NOT EXISTS (SELECT 1 FROM log_instance_youtube_timestamped yt WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug)
        ELSE true
    END
    -- Filter by realm
    AND CASE
        WHEN @realm_id :: uuid != '00000000-0000-0000-0000-000000000000'::uuid THEN
            li.realm_id = @realm_id
        ELSE true
    END
    -- Filter by guild
    AND CASE
        WHEN @guild_id :: uuid != '00000000-0000-0000-0000-000000000000'::uuid THEN
            li.guild_id = @guild_id
        ELSE true
    END
    -- Cursor pagination
    AND CASE
        WHEN @cursor_time :: timestamptz != '0001-01-01'::timestamptz THEN
            (COALESCE((SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id), wlg.created_at) < @cursor_time
             OR (COALESCE((SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id), wlg.created_at) = @cursor_time AND li.id < @cursor_id :: uuid))
        ELSE true
    END
ORDER BY COALESCE((SELECT MIN(lie.start_time) FROM log_instance_encounters lie WHERE lie.instance_id = li.id), wlg.created_at) DESC, li.id DESC
LIMIT @limit_count;

-- name: GetEncounterSummariesByInstanceID :many
SELECT
    lie.id,
    lie.name,
    lie.boss,
    lie.kill_type
FROM log_instance_encounters lie
WHERE lie.instance_id = $1
ORDER BY lie.start_time ASC;

-- name: GetEncounterSummariesByInstanceIDs :many
SELECT
    lie.instance_id,
    lie.id,
    lie.name,
    lie.boss,
    lie.kill_type
FROM log_instance_encounters lie
WHERE lie.instance_id = ANY(@instance_ids :: uuid[])
ORDER BY lie.instance_id, lie.start_time ASC;

-- name: FindDuplicateInstanceCandidates :many
SELECT li.id, li.duplicate_group_id
FROM log_instances_resolved li
JOIN wow_log_groups wlg ON wlg.id = li.log_group_id AND NOT wlg.unlisted
WHERE li.realm_id = @realm_id
  AND li.name = @name
  AND li.invalidated_at IS NULL
  AND li.max_players = @max_players
  AND li.start_time >= @window_start
  AND li.start_time <= @window_end
  AND li.id != @exclude_id
ORDER BY li.start_time ASC
LIMIT 40;

-- name: SetDuplicateGroupIDs :exec
UPDATE log_instances
SET duplicate_group_id = @duplicate_group_id,
    updated_at = now()
WHERE id = ANY(@ids::uuid[])
   OR (duplicate_group_id IS NOT NULL AND duplicate_group_id = ANY(@ids::uuid[]));

-- name: InstancePlayerGUIDsByInstanceID :many
SELECT unit_guid FROM log_instance_players WHERE instance_id = $1;

-- name: UnlinkDuplicateGroup :one
WITH target AS MATERIALIZED (
    SELECT li.id, li.duplicate_group_id
    FROM log_instances li
    WHERE li.id = @id
    FOR UPDATE
),
remaining_group AS MATERIALIZED (
    SELECT li.id, li.start_time
    FROM log_instances li
    JOIN target ON li.duplicate_group_id = target.duplicate_group_id
    WHERE target.duplicate_group_id = target.id
      AND li.id <> target.id
    ORDER BY li.start_time, li.id
    FOR UPDATE
),
new_anchor AS MATERIALIZED (
    SELECT id
    FROM remaining_group
    LIMIT 1
),
reanchored AS (
    UPDATE log_instances li
    SET duplicate_group_id = new_anchor.id,
        updated_at = now()
    FROM new_anchor
    WHERE li.id IN (SELECT id FROM remaining_group)
    RETURNING li.id
),
unlinked AS (
    UPDATE log_instances li
    SET duplicate_group_id = NULL,
        updated_at = now()
    FROM target
    WHERE li.id = target.id
    RETURNING li.id
)
SELECT
    target.duplicate_group_id AS previous_group_id,
    new_anchor.id AS new_group_id
FROM target
LEFT JOIN new_anchor ON true
WHERE EXISTS (SELECT 1 FROM unlinked);

-- name: ListInstancesByDuplicateGroup :many
SELECT
    li.id,
    li.hashed_slug as slug,
    li.name,
    li.recorder_name,
    wlg.owner as uploader_id,
    u.username as uploader_name,
    (SELECT COUNT(*) FROM log_instance_players lip WHERE lip.instance_id = li.id) as player_count,
    COALESCE((SELECT EXTRACT(EPOCH FROM (MAX(lie.end_time) - MIN(lie.start_time))) * 1000
     FROM log_instance_encounters lie WHERE lie.instance_id = li.id), 0)::float8 as duration_ms,
    -- The duplicate chosen to represent this run in rankings and ratings.
    COALESCE(rr.representative_instance_id = li.id, false)::boolean as is_ranked
FROM log_instances li
LEFT JOIN ranking_runs rr ON rr.run_id = li.duplicate_group_id
JOIN parsed_log_group plg ON plg.id = li.log_group_id
JOIN wow_log_groups wlg ON wlg.id = plg.id
  AND plg.parse_generation = wlg.parse_generation
  AND plg.finalized_at IS NOT NULL
  AND NOT wlg.unlisted
JOIN users u ON u.id = wlg.owner
WHERE li.duplicate_group_id = @duplicate_group_id
ORDER BY li.id;

-- name: ListDungeonInstanceSet :many
-- A dungeon instance set is every instance in one uploaded log with the same
-- dungeon name, e.g. several resets of one dungeon. Raids are never grouped.
SELECT
    li.id,
    li.hashed_slug AS slug,
    li.name,
    li.start_time,
    li.end_time,
    (SELECT COUNT(DISTINCT lie.name) FROM log_instance_encounters lie
     WHERE lie.instance_id = li.id AND lie.boss AND lie.kill_type IN ('clean', 'partial'))::bigint AS boss_kills,
    (SELECT COUNT(*) FROM log_instance_encounters lie
     WHERE lie.instance_id = li.id AND lie.kill_type = 'wipe')::bigint AS wipes
FROM log_instances li
JOIN parsed_log_group plg ON plg.id = li.log_group_id
JOIN wow_log_groups wlg ON wlg.id = plg.id
  AND plg.parse_generation = wlg.parse_generation
  AND plg.finalized_at IS NOT NULL
WHERE li.log_group_id = @log_group_id
  AND li.name = @name
  AND li.category = 'dungeon'
ORDER BY li.start_time, li.id;






-- name: InsertInstanceRaidGroupSnapshot :exec
INSERT INTO log_instance_raid_group_snapshots (
  instance_id, encounter_id, snapshot_type, observed_at, composition
) VALUES ($1, $2, $3, $4, $5);

-- name: InstanceRaidGroupSnapshots :many
SELECT
  snapshots.*,
  encounters.name AS encounter_name,
  encounters.end_time AS killed_at
FROM log_instance_raid_group_snapshots snapshots
LEFT JOIN log_instance_encounters encounters ON encounters.id = snapshots.encounter_id
WHERE snapshots.instance_id = $1
ORDER BY
  CASE WHEN snapshots.snapshot_type = 'clean_kill' THEN 0 ELSE 1 END,
  encounters.end_time ASC NULLS LAST,
  snapshots.observed_at ASC;

-- name: InstancePlayerSpecs :many
SELECT encounter_id, player_guid, player_spec, killed_at
FROM encounter_dps_rankings
WHERE instance_id = $1
  AND encounter_id IS NOT NULL
  AND player_spec NOT IN ('', 'Unknown')
ORDER BY killed_at ASC, id ASC;

-- name: ListTopRaidRuns :many
-- Ranks full raid clears that started in the window by their average
-- server-wide boss kill-time parse, the same score the instance page shows.
-- One row per logical run: its best-scoring upload. Starts from
-- idx_log_instances_start_time, then reads the stored time-parse rows.
WITH scored AS (
    SELECT
        score.run_id,
        score.instance_id,
        AVG(boss.server_precise_score)::float8 AS kill_time_parse
    FROM log_instances_resolved li
    JOIN time_parse_scores score ON score.instance_id = li.id
      AND score.tenant_id = @tenant_id
      AND score.lookback_days = @lookback_days
      AND score.policy_version = @policy_version
      AND score.query_version = @query_version
    JOIN time_parse_boss_scores boss ON boss.time_parse_score_id = score.id
      AND boss.server_status IN ('ok', 'low_confidence')
    LEFT JOIN server_upload_meta sm ON sm.log_group_id = li.log_group_id
    WHERE li.start_time >= @start_time::timestamptz
      AND li.category = 'raid'
      AND li.invalidated_at IS NULL
      AND EXISTS (
          SELECT 1
          FROM instance_speedruns speedrun
          WHERE speedrun.instance_id = li.id
            AND speedrun.ranked_duration_ms > 0
      )
      AND (
          COALESCE(cardinality(@instance_names::text[]), 0) = 0
          OR COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) = ANY(@instance_names::text[])
      )
    GROUP BY score.run_id, score.instance_id
),
best AS (
    SELECT DISTINCT ON (run_id) run_id, instance_id, kill_time_parse
    FROM scored
    ORDER BY run_id, kill_time_parse DESC, instance_id
)
SELECT
    li.id,
    li.hashed_slug AS slug,
    COALESCE(NULLIF(btrim(li.name), ''), NULLIF(btrim(sm.instance_name), ''), li.name) AS name,
    li.realm_id,
    wsr.name AS realm_name,
    wlg.owner AS uploader_id,
    u.username AS uploader_name,
    wlg.created_at AS uploaded_at,
    li.start_time::timestamptz AS first_encounter_time,
    (SELECT COUNT(*) FROM log_instance_players lip WHERE lip.instance_id = li.id)::bigint AS player_count,
    COALESCE(encounters.boss_count, 0)::bigint AS boss_count,
    COALESCE(encounters.boss_kills, 0)::bigint AS boss_kills,
    COALESCE(encounters.duration_ms, 0)::float8 AS duration_ms,
    iom.total_combat_duration_ms AS combat_duration_ms,
    g.id AS guild_id,
    g.name AS guild_name,
    EXISTS (
        SELECT 1
        FROM log_instance_youtube_timestamped yt
        WHERE yt.log_instance_id = li.id OR yt.instance_slug = li.hashed_slug
    ) AS has_youtube_video,
    li.duplicate_group_id,
    li.recorder_name,
    li.difficulty_name,
    li.max_players,
    li.dynamic_difficulty,
    li.mixed_difficulty,
    ('unit-position' = ANY(li.capabilities))::boolean AS has_positions,
    best.kill_time_parse,
    COALESCE((
        SELECT jsonb_object_agg(classes.class, classes.players)
        FROM (
            SELECT lip.class::text AS class, COUNT(*) AS players
            FROM log_instance_players lip
            WHERE lip.instance_id = li.id
            GROUP BY lip.class
        ) classes
    ), '{}'::jsonb)::jsonb AS class_counts
FROM best
JOIN log_instances_resolved li ON li.id = best.instance_id
JOIN parsed_log_group plg ON plg.id = li.log_group_id
JOIN wow_log_groups wlg ON wlg.id = plg.id
  AND plg.parse_generation = wlg.parse_generation
  AND plg.finalized_at IS NOT NULL
  AND NOT wlg.unlisted
LEFT JOIN instance_overview_metrics iom ON iom.instance_id = li.id
LEFT JOIN server_upload_meta sm ON sm.log_group_id = li.log_group_id
JOIN users u ON u.id = wlg.owner
JOIN wow_server_realms wsr ON wsr.id = li.realm_id
LEFT JOIN guilds g ON g.id = li.guild_id
LEFT JOIN LATERAL (
    SELECT
        COUNT(*) FILTER (WHERE lie.boss = true)::bigint AS boss_count,
        COUNT(*) FILTER (
            WHERE lie.boss = true
              AND lie.kill_type IN ('clean', 'partial')
        )::bigint AS boss_kills,
        EXTRACT(EPOCH FROM (MAX(lie.end_time) - MIN(lie.start_time))) * 1000 AS duration_ms
    FROM log_instance_encounters lie
    WHERE lie.instance_id = li.id
) encounters ON true
-- An optional guild filter: a case-insensitive match anywhere in the run's guild name.
WHERE (
    @guild_name::text = ''
    OR strpos(lower(g.name), lower(@guild_name::text)) > 0
)
-- @sort_by is 'date', 'duration' or anything else for the parse; exactly one
-- of the CASE keys below is non-null, and the parse breaks ties.
ORDER BY
    CASE WHEN @sort_by::text = 'date' AND @ascending::boolean THEN li.start_time END ASC,
    CASE WHEN @sort_by::text = 'date' AND NOT @ascending::boolean THEN li.start_time END DESC,
    CASE WHEN @sort_by::text = 'duration' AND @ascending::boolean THEN encounters.duration_ms END ASC,
    CASE WHEN @sort_by::text = 'duration' AND NOT @ascending::boolean THEN encounters.duration_ms END DESC,
    CASE WHEN @sort_by::text NOT IN ('date', 'duration') AND @ascending::boolean THEN best.kill_time_parse END ASC,
    best.kill_time_parse DESC,
    li.id
LIMIT @limit_count;
