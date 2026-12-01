-- Read-only preflight for migrations 401/402. No raw log files are needed.
-- psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v realm_id=<uuid> -f 000401_preview.sql
-- A privileged connection may bypass RLS. Keep the explicit realm predicate.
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
              'encounter_dps_rankings'::regclass, 'parse_score_receipts'::regclass,
              'parse_score_results'::regclass,
              'parse_variant_memberships'::regclass, 'parse_variant_results'::regclass);

SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE tablename IN ('log_instances', 'log_instance_encounters', 'encounter_dps_rankings',
                    'parse_score_receipts', 'parse_score_results',
                    'parse_variant_memberships', 'parse_variant_results')
ORDER BY tablename, indexname;

SELECT e.name, e.encounter_variant, e.kill_type,
       count(*) AS encounters, count(DISTINCT i.id) AS instances
FROM log_instances i
JOIN log_instance_encounters e ON e.instance_id = i.id
WHERE i.realm_id = :'realm_id'::uuid AND i.name = 'Obsidian Sanctum'
  AND e.boss
GROUP BY e.name, e.encounter_variant, e.kill_type
ORDER BY e.name, e.encounter_variant, e.kill_type;

-- Bare historical names can represent ANY drake count. Recover from retained
-- per-encounter participants, not raid-wide units (drakes killed before the pull
-- must not count). Expect Sartharion present and no missing unit mappings.
WITH evidence AS (
    SELECT e.id, e.name,
           coalesce(bool_or(u.entry = 28860), false) AS has_sartharion,
           count(DISTINCT u.entry) FILTER (WHERE u.entry IN (30449, 30451, 30452)) AS drakes,
           count(*) FILTER (WHERE h.id IS NOT NULL AND u.unit_guid IS NULL) AS missing_units
    FROM log_instances i
    JOIN log_instance_encounters e ON e.instance_id = i.id
    LEFT JOIN log_instance_encounter_hostiles h ON h.encounter_id = e.id
    LEFT JOIN log_instance_units u ON u.instance_id = i.id AND u.unit_guid = h.id
    WHERE i.realm_id = :'realm_id'::uuid AND i.name = 'Obsidian Sanctum'
      AND e.name IN ('Sartharion', 'Sartharion (1 Drake)', 'Sartharion (2 Drakes)', 'Sartharion (3 Drakes)')
      AND e.kill_type IN ('clean', 'partial')
    GROUP BY e.id, e.name
)
SELECT name, has_sartharion, drakes, missing_units > 0 AS incomplete_units, count(*) AS encounters
FROM evidence GROUP BY name, has_sartharion, drakes, missing_units > 0
ORDER BY name, drakes;

-- Scope upper bounds include all OS rows, even standalone drakes and trash.
-- No ranking payloads or parse results from another raid should be rewritten.
WITH ids AS MATERIALIZED (
    SELECT id FROM log_instances
    WHERE realm_id = :'realm_id'::uuid AND name = 'Obsidian Sanctum'
)
SELECT 'instances' AS family, count(*) AS rows FROM ids
UNION ALL SELECT 'ranking_rows', count(*) FROM encounter_dps_rankings p JOIN ids ON ids.id = p.instance_id
UNION ALL SELECT 'parse_score_receipts', count(*) FROM parse_score_receipts p JOIN ids ON ids.id = p.instance_id
UNION ALL SELECT 'parse_score_results', count(*) FROM parse_score_results p JOIN ids ON ids.id = p.instance_id
UNION ALL SELECT 'parse_score_memberships', count(*) FROM parse_score_memberships p JOIN ids ON ids.id = p.instance_id
UNION ALL SELECT 'parse_variant_memberships', count(*) FROM parse_variant_memberships p JOIN ids ON ids.id = p.instance_id
UNION ALL SELECT 'parse_variant_results', count(*) FROM parse_variant_results p JOIN ids ON ids.id = p.instance_id;

-- Canonicalization cannot safely merge two stored metrics into one unique key.
-- Expect zero rows. Investigate collisions rather than silently dropping data.
SELECT d.instance_id, d.player_guid, d.difficulty_name, d.max_players, count(*) AS rows
FROM log_instances i
JOIN encounter_dps_rankings d ON d.instance_id = i.id
WHERE i.realm_id = :'realm_id'::uuid AND i.name = 'Obsidian Sanctum'
  AND d.encounter_id IS NOT NULL
  AND d.encounter_name IN ('Sartharion', 'Sartharion (1 Drake)', 'Sartharion (2 Drakes)', 'Sartharion (3 Drakes)')
GROUP BY d.instance_id, d.player_guid, d.difficulty_name, d.max_players
HAVING count(*) > 1
ORDER BY d.instance_id, d.player_guid;

SELECT i.parser_version, count(*) AS instances
FROM log_instances i
WHERE i.realm_id = :'realm_id'::uuid AND i.name = 'Obsidian Sanctum'
GROUP BY i.parser_version ORDER BY instances DESC;

ROLLBACK;
