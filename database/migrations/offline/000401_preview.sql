-- Read-only operator preflight. Run with an explicitly selected realm:
-- psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v realm_id=<uuid> -f 000401_preview.sql
-- A privileged connection may bypass RLS. Do not omit the realm predicate.
\if :{?realm_id}
\else
  \echo 'Pass -v realm_id=<uuid> for the realm being migrated.'
  \quit 1
\endif

BEGIN READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '1s';

SELECT relname, reltuples::bigint AS estimated_rows,
       pg_size_pretty(pg_total_relation_size(oid)) AS total_size
FROM pg_class
WHERE oid IN ('log_instances'::regclass, 'log_instance_encounters'::regclass,
              'encounter_dps_rankings'::regclass,
              'parse_variant_memberships'::regclass, 'parse_variant_results'::regclass);

SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE tablename IN ('log_instances', 'log_instance_encounters', 'encounter_dps_rankings')
ORDER BY tablename, indexname;

-- Include all legacy suffixed encounters, plus unclassified successful kills.
-- NULL variants on newly parsed wipes/resets are intentional, not migration failures.
SELECT e.name, e.encounter_variant, e.kill_type,
       count(*) AS encounters, count(DISTINCT i.log_group_id) AS log_groups
FROM log_instances i
JOIN log_instance_encounters e ON e.instance_id = i.id
WHERE i.realm_id = :'realm_id'::uuid AND i.name = 'Obsidian Sanctum'
  AND e.boss
GROUP BY e.name, e.encounter_variant, e.kill_type
ORDER BY e.name, e.encounter_variant, e.kill_type;

-- File retention is a prerequisite for source reparsing. A group can contain
-- other raids too; reparse cost is the whole retained upload, not just Sartharion.
WITH candidates AS (
    SELECT DISTINCT i.log_group_id
    FROM log_instances i
    JOIN log_instance_encounters e ON e.instance_id = i.id
    WHERE i.realm_id = :'realm_id'::uuid AND i.name = 'Obsidian Sanctum'
      AND e.boss
      AND (e.name IN ('Sartharion (1 Drake)', 'Sartharion (2 Drakes)', 'Sartharion (3 Drakes)')
           OR (e.name = 'Sartharion' AND e.encounter_variant IS NULL
               AND e.kill_type IN ('clean', 'partial')))
)
SELECT c.log_group_id,
       count(f.id) AS files,
       count(f.id) FILTER (WHERE f.storage_deleted_at IS NOT NULL) AS deleted_files,
       coalesce(sum(f.size_bytes), 0) AS uncompressed_bytes,
       coalesce(sum(coalesce(f.compressed_size_bytes, f.size_bytes)), 0) AS stored_bytes
FROM candidates c
LEFT JOIN log_file f ON f.wow_log_id = c.log_group_id
GROUP BY c.log_group_id
ORDER BY c.log_group_id;

-- Proposed requests only. This does not enqueue jobs or mutate history.
-- Review one canary first, then submit bounded batches through the admin API.
WITH candidates AS (
    SELECT DISTINCT i.log_group_id
    FROM log_instances i
    JOIN log_instance_encounters e ON e.instance_id = i.id
    WHERE i.realm_id = :'realm_id'::uuid AND i.name = 'Obsidian Sanctum'
      AND e.boss
      AND (e.name IN ('Sartharion (1 Drake)', 'Sartharion (2 Drakes)', 'Sartharion (3 Drakes)')
           OR (e.name = 'Sartharion' AND e.encounter_variant IS NULL
               AND e.kill_type IN ('clean', 'partial')))
      AND EXISTS (SELECT 1 FROM log_file f WHERE f.wow_log_id = i.log_group_id)
      AND NOT EXISTS (SELECT 1 FROM log_file f
                      WHERE f.wow_log_id = i.log_group_id AND f.storage_deleted_at IS NOT NULL)
), numbered AS (
    SELECT log_group_id, (row_number() OVER (ORDER BY log_group_id) - 1) / 10 AS batch
    FROM candidates
)
SELECT batch, jsonb_build_object('log_ids', jsonb_agg(log_group_id ORDER BY log_group_id)) AS request
FROM numbered GROUP BY batch ORDER BY batch;

ROLLBACK;
