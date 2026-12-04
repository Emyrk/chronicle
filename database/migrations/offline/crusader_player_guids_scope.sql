-- Shared session-local inventory. No persistent writes. Run via preview/cleanup.
CREATE TEMP VIEW crusader_scope AS
SELECT s.id AS server_id, r.id AS realm_id, s.tenant_id
FROM public.wow_servers s JOIN public.wow_server_realms r ON r.server_id = s.id
WHERE s.id = 'f95650f7-d6cf-442c-a920-272f1d74ab6f'
  AND r.id = '679d5523-5a22-40e2-b827-61e21ed68e79';
DO $$ BEGIN
  IF NOT (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'BYPASSRLS/superuser read role required; partial RLS visibility is unsafe';
  END IF;
  IF (SELECT count(*) FROM crusader_scope WHERE tenant_id IS NOT NULL) <> 1 THEN
    RAISE EXCEPTION 'Exact Crusader server/realm relation with tenant required';
  END IF;
END $$;
CREATE TEMP VIEW crusader_groups AS
SELECT DISTINCT g.id, g.format::text AS format
FROM public.wow_log_groups g
WHERE g.format::text IN ('crusader_2_5_3_cc', '2.4.3-cc-addon') AND g.id IN (
  SELECT i.log_group_id FROM public.log_instances i JOIN crusader_scope s USING (realm_id)
  UNION
  SELECT m.log_group_id FROM public.server_upload_meta m JOIN crusader_scope s USING (realm_id)
);
CREATE TEMP VIEW crusader_map AS
SELECT p.id::text AS old_id, '0x00000000' || upper(substr(p.id::text, 11)) AS new_id,
       p.realm_id
FROM public.game_players p JOIN crusader_scope s USING (realm_id)
WHERE p.id::text ~ '^0x00000001[0-9A-Fa-f]{8}$';
-- Freeze the same known-value legacy fallback used by UpsertPlayers before
-- raising snapshot freshness. Scouting-only rows do not inherit snapshot clocks.
CREATE TEMP VIEW crusader_observations AS
SELECT p.id,p.realm_id,p.created_at,p.updated_at,p.scouting_last_seen_at,
 p.name,p.class,p.race,p.gender,p.faction,p.level,p.guild_id,p.gear,p.talents,
 COALESCE(p.name_observed_at, CASE WHEN p.scouting_last_seen_at IS NULL AND p.name NOT IN ('', 'Unknown') THEN p.updated_at END) AS name_observed_at,
 COALESCE(p.class_observed_at, CASE WHEN p.scouting_last_seen_at IS NULL AND p.class <> 'UNKNOWN' THEN p.updated_at END) AS class_observed_at,
 COALESCE(p.race_observed_at, CASE WHEN p.scouting_last_seen_at IS NULL AND p.race <> 'Unknown' THEN p.updated_at END) AS race_observed_at,
 COALESCE(p.gender_observed_at, CASE WHEN p.scouting_last_seen_at IS NULL AND p.gender NOT IN ('Unknown', 'NotSet') THEN p.updated_at END) AS gender_observed_at,
 COALESCE(p.faction_observed_at, CASE WHEN p.scouting_last_seen_at IS NULL AND p.faction IS NOT NULL THEN p.updated_at END) AS faction_observed_at,
 COALESCE(p.level_observed_at, CASE WHEN p.scouting_last_seen_at IS NULL AND p.level > 0 THEN p.updated_at END) AS level_observed_at,
 COALESCE(p.guild_observed_at, CASE WHEN p.scouting_last_seen_at IS NULL AND p.guild_id IS NOT NULL THEN p.updated_at END) AS guild_observed_at
FROM public.game_players p JOIN crusader_scope s USING(realm_id);
