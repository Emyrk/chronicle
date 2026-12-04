\set ON_ERROR_STOP on
\ir crusader_player_guids_scope.sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
TABLE crusader_scope;
TABLE crusader_map;
-- Both native 2.5.3 and converted 2.4.3 Crusader groups are eligible.
SELECT format, count(*) AS groups FROM crusader_groups GROUP BY format;
SELECT count(*) AS players_to_retire FROM crusader_map;
SELECT g.id AS log_group_id, g.format, f.id AS file_id, f.hash, f.size_bytes,
       f.compressed_size_bytes, f.content_encoding, f.storage_deleted_at,
       p.object_key, p.status AS part_status, p.size_bytes AS part_bytes
FROM crusader_groups g LEFT JOIN public.log_file f ON f.wow_log_id = g.id
LEFT JOIN public.log_file_parts p ON p.log_file_id = f.id ORDER BY g.id, f.id, p.sequence;
SELECT count(DISTINCT f.id) AS raw_files, sum(f.size_bytes) AS raw_bytes,
       sum(f.compressed_size_bytes) AS compressed_bytes,
       count(*) FILTER (WHERE f.storage_deleted_at IS NOT NULL) AS deleted_files
FROM public.log_file f JOIN crusader_groups g ON g.id = f.wow_log_id;
-- Cohort size and object-rewrite IO before authorizing reparses. Do not fetch blobs.
SELECT count(*) AS target_instances FROM public.log_instances i
JOIN crusader_groups g ON g.id=i.log_group_id;
SELECT count(*) AS stored_streams, sum(octet_length(e.events)) AS compressed_event_bytes
FROM public.log_instance_events e JOIN public.log_instances i ON i.id=e.instance_id
JOIN crusader_groups g ON g.id=i.log_group_id;
SELECT count(*) AS affected_rankings FROM public.encounter_dps_rankings r
JOIN crusader_map m ON m.realm_id=r.realm_id AND m.old_id=r.player_guid;
-- Account/proof collisions need explicit resolution, never an ownership guess.
SELECT m.old_id, m.new_id,
  EXISTS (SELECT 1 FROM public.game_players p WHERE p.realm_id=m.realm_id AND p.id=m.new_id) AS canonical_exists,
  EXISTS (SELECT 1 FROM public.user_character_links l WHERE l.realm_id=m.realm_id AND l.character_guid=m.old_id) AS old_linked,
  EXISTS (SELECT 1 FROM public.user_character_links l WHERE l.realm_id=m.realm_id AND l.character_guid=m.new_id) AS canonical_linked
FROM crusader_map m ORDER BY m.old_id;
-- One deliberately small API request per group. Review before sending; never auto-apply.
SELECT g.id AS log_group_id, jsonb_build_object('log_ids', jsonb_build_array(g.id)) AS request_body
FROM crusader_groups g WHERE g.format IN ('crusader_2_5_3_cc', '2.4.3-cc-addon') ORDER BY g.id;
-- Footprint estimates are not a runtime/WAL estimate; the scans can be expensive.
SELECT c.relname, c.reltuples::bigint AS estimated_rows,
       pg_table_size(c.oid) AS table_bytes, pg_indexes_size(c.oid) AS index_bytes,
       pg_total_relation_size(c.oid) AS total_bytes
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY pg_total_relation_size(c.oid) DESC;
SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
AND (tablename LIKE 'log_%' OR tablename LIKE 'leaderboard_%'
 OR tablename LIKE 'parse_%' OR tablename IN ('game_players', 'game_player_gear_history',
 'encounter_dps_rankings', 'renown_kill_facts', 'instance_loot')) ORDER BY tablename, indexname;
ROLLBACK;
