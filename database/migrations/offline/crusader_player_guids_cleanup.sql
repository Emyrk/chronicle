\set ON_ERROR_STOP on
-- Explicit operator attestation is intentionally not inferred from SQL rows.
-- SET chronicle.crusader_decoded_validation = 'verified'; in this psql session
-- ONLY after following crusader_player_guids.md and retaining decoded-validation evidence.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30min';
-- All scoped writers MUST already be stopped (see runbook). Lock only identity
-- tables against concurrent links/favorites/proofs while retiring identities.
DO $$ BEGIN
  IF current_setting('chronicle.crusader_decoded_validation', true) IS DISTINCT FROM 'verified' THEN
    RAISE EXCEPTION 'Decoded gzip/protobuf validation attestation required';
  END IF;
  IF NOT (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'BYPASSRLS/superuser maintenance role required (never silently miss rows)';
  END IF;
END $$;
LOCK TABLE public.game_players, public.user_character_links,
  public.user_favorite_players, public.proof_request_subjects IN SHARE ROW EXCLUSIVE MODE;
\ir crusader_player_guids_scope.sql
DO $$
DECLARE t record; predicate text; bad boolean; col text;
BEGIN
  -- Legitimate older-format logs are not reparsed. Bad IDs there need explicit
  -- investigation rather than silently widening this Crusader 2.5.3 repair.
  IF EXISTS (SELECT 1 FROM public.log_instances i JOIN crusader_scope s USING(realm_id)
    JOIN public.wow_log_groups g ON g.id=i.log_group_id
    WHERE g.format::text IS DISTINCT FROM 'crusader_2_5_3_cc'
      AND (i.recorder_guid ~ '^0x00000001[0-9A-Fa-f]{8}$' OR EXISTS (
        SELECT 1 FROM public.log_instance_players p WHERE p.instance_id=i.id
          AND p.unit_guid::text ~ '^0x00000001[0-9A-Fa-f]{8}$'))) THEN
    RAISE EXCEPTION 'Bad GUID evidence in non-target format; investigate separately';
  END IF;
  PERFORM 1 FROM public.log_instances i JOIN crusader_scope s USING(realm_id) FOR UPDATE OF i;
  -- Saved before reparse: fail closed if a failed reparse removed all source
  -- instances and would otherwise disappear from the current scope inventory.
  IF NOT EXISTS (SELECT 1 FROM pg_temp.crusader_expected_groups) OR EXISTS (
    SELECT 1 FROM pg_temp.crusader_expected_groups e
    WHERE NOT EXISTS (SELECT 1 FROM crusader_groups g WHERE g.id=e.log_group_id)
       OR NOT EXISTS (SELECT 1 FROM public.log_instances i JOIN crusader_scope s USING(realm_id)
                      WHERE i.log_group_id=e.log_group_id)
  ) OR EXISTS (SELECT 1 FROM crusader_groups g WHERE NOT EXISTS (
    SELECT 1 FROM pg_temp.crusader_expected_groups e WHERE e.log_group_id=g.id)) THEN
    RAISE EXCEPTION 'Saved group manifest does not match complete reparsed inventory';
  END IF;
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public'
    AND (tablename LIKE 'leaderboard_dirty_%' OR tablename LIKE 'leaderboard_variant_dirty_%') LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE tenant_id IN
      (SELECT tenant_id FROM crusader_scope))', t.tablename) INTO bad;
    IF bad THEN RAISE EXCEPTION 'Undrained projection queue %',t.tablename; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.leaderboard_operations WHERE tenant_id IN
    (SELECT tenant_id FROM crusader_scope) AND state NOT IN ('completed','cancelled')) THEN
    RAISE EXCEPTION 'Unresolved leaderboard operation';
  END IF;
  -- Tenant/log-scoped jobs; global recurring dispatchers do not count unless
  -- running now (they can enqueue work for this tenant during cleanup).
  IF EXISTS (SELECT 1 FROM public.river_job j
    WHERE j.state::text NOT IN ('completed','cancelled') AND (
      j.args->>'tenant_id' IN (SELECT tenant_id::text FROM crusader_scope)
      OR j.args->>'log_group_id' IN (SELECT id::text FROM crusader_groups)
      OR j.args->>'instance_id' IN (SELECT id::text FROM public.log_instances
        WHERE realm_id IN (SELECT realm_id FROM crusader_scope))
      OR (j.state::text='running' AND (j.kind LIKE 'leaderboard-%' OR j.kind LIKE '%parse%'))
    )) THEN
    RAISE EXCEPTION 'Scoped parse/rating jobs unresolved; drain/reconcile queues first';
  END IF;
  IF EXISTS (SELECT 1 FROM crusader_map m LEFT JOIN public.game_players p
    ON p.realm_id=m.realm_id AND p.id=m.new_id WHERE p.id IS NULL) THEN
    RAISE EXCEPTION 'Canonical target missing; reparse first';
  END IF;
  -- Refuse newer *different* observations; identical values can safely retain
  -- the later clock below. Do not synthesize a metadata merge from stale values.
  FOR col IN SELECT unnest(ARRAY['name','class','race','gender','faction','level','guild']) LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM crusader_map m JOIN crusader_observations old
      ON old.id=m.old_id AND old.realm_id=m.realm_id JOIN crusader_observations new
      ON new.id=m.new_id AND new.realm_id=m.realm_id
      WHERE old.%1$I IS NOT NULL AND (new.%1$I IS NULL OR new.%1$I < old.%1$I)
      AND to_jsonb(old)->%2$L IS DISTINCT FROM to_jsonb(new)->%2$L)',
      col || '_observed_at', CASE WHEN col='guild' THEN 'guild_id' ELSE col END) INTO bad;
    IF bad THEN RAISE EXCEPTION 'Canonical target has not preserved newer source %', col; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM crusader_map m JOIN crusader_observations old
    ON old.id=m.old_id AND old.realm_id=m.realm_id JOIN crusader_observations new
    ON new.id=m.new_id AND new.realm_id=m.realm_id
    WHERE (old.updated_at > new.updated_at AND
      (old.gear IS DISTINCT FROM new.gear OR old.talents IS DISTINCT FROM new.talents))
    OR (old.gear IS NOT NULL AND old.gear NOT IN ('null'::jsonb, '[]'::jsonb)
        AND (new.gear IS NULL OR new.gear IN ('null'::jsonb, '[]'::jsonb)))
    OR (old.talents NOT IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb)
        AND new.talents IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb))) THEN
    RAISE EXCEPTION 'Canonical target has not preserved source gear/talents; reparse snapshot first';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_character_links old JOIN crusader_map m
    ON old.realm_id=m.realm_id AND old.character_guid=m.old_id
    JOIN public.user_character_links new ON new.realm_id=m.realm_id AND new.character_guid=m.new_id) THEN
    RAISE EXCEPTION 'Account-link collision (even same user); preserve link UUID/cosmetics manually';
  END IF;
  IF EXISTS (SELECT 1 FROM public.proof_request_subjects old JOIN crusader_map m
    ON old.realm_id=m.realm_id AND old.character_guid=m.old_id
    JOIN public.proof_request_subjects new ON new.realm_id=m.realm_id AND new.character_guid=m.new_id
      AND (new.request_id=old.request_id OR
        (old.subject_type='character' AND new.subject_type='character'
         AND old.status='pending' AND new.status='pending'))) THEN
    RAISE EXCEPTION 'Proof subject collision';
  END IF;
  -- Explicit source/projection allowlist. No event bytea or arbitrary public
  -- tables are serialized: gzip/protobuf is handled by the external verifier.
  -- JSON serialization of scoped rows catches GUID arrays and JSON keys/values.
  FOR t IN SELECT * FROM (VALUES
    ('log_instance_players', 'r.realm_id IN (SELECT realm_id FROM crusader_scope) OR r.instance_id IN (SELECT id FROM public.log_instances WHERE realm_id IN (SELECT realm_id FROM crusader_scope))'),
    ('log_instance_units', 'r.instance_id IN (SELECT id FROM public.log_instances WHERE realm_id IN (SELECT realm_id FROM crusader_scope))'),
    ('log_instance_encounter_damage_unit_summary', 'r.encounter_id IN (SELECT e.id FROM public.log_instance_encounters e JOIN public.log_instances i ON i.id=e.instance_id WHERE i.realm_id IN (SELECT realm_id FROM crusader_scope))'),
    ('log_instance_encounters', 'r.instance_id IN (SELECT id FROM public.log_instances WHERE realm_id IN (SELECT realm_id FROM crusader_scope))'),
    ('log_instance_encounter_hostiles', 'r.encounter_id IN (SELECT e.id FROM public.log_instance_encounters e JOIN public.log_instances i ON i.id=e.instance_id WHERE i.realm_id IN (SELECT realm_id FROM crusader_scope))'),
    ('log_instances', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('log_instance_raid_group_snapshots', 'r.instance_id IN (SELECT id FROM public.log_instances WHERE realm_id IN (SELECT realm_id FROM crusader_scope))'),
    ('instance_loot', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('encounter_dps_rankings', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('encounter_player_performance_invalidations', 'r.tenant_id IN (SELECT tenant_id FROM crusader_scope)'),
    ('parse_score_memberships', 'r.tenant_id IN (SELECT tenant_id FROM crusader_scope)'),
    ('parse_score_results', 'r.tenant_id IN (SELECT tenant_id FROM crusader_scope)'),
    ('parse_variant_memberships', 'r.tenant_id IN (SELECT tenant_id FROM crusader_scope)'),
    ('parse_variant_results', 'r.tenant_id IN (SELECT tenant_id FROM crusader_scope)'),
    ('renown_kill_facts', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('game_player_gear_history', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_career_identities', 'r.realm_id IN (SELECT realm_id FROM crusader_scope) AND r.subject_kind=''player'' AND NOT EXISTS (SELECT 1 FROM crusader_map m WHERE m.realm_id=r.realm_id AND m.old_id=r.subject_id)'),
    ('leaderboard_career_renown_facts', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_career_subjects', 'r.realm_id IN (SELECT realm_id FROM crusader_scope) AND r.subject_kind=''player'''),
    ('leaderboard_dirty_player_boss_subjects', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_dirty_player_renown', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_player_boss_subjects', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_player_observations', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_player_renown_counts', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_player_renown_facts', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_variant_dirty_player_boss_subjects', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_variant_player_boss_subjects', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_variant_player_observations', 'r.realm_id IN (SELECT realm_id FROM crusader_scope)'),
    ('leaderboard_highlights', 'r.tenant_id IN (SELECT tenant_id FROM crusader_scope)'),
    ('leaderboard_dirty_careers', 'r.tenant_id IN (SELECT tenant_id FROM crusader_scope)')
  ) AS refs(relname, scope_predicate) LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I r WHERE (%s)
      AND to_jsonb(r)::text ~ ''0x00000001[0-9A-Fa-f]{8}'')',
      t.relname,t.scope_predicate) INTO bad;
    IF bad THEN RAISE EXCEPTION 'Residual old GUID in %; reparse/recompute before cleanup',t.relname; END IF;
  END LOOP;
  -- Loot GUIDs are decimal bigint, not wow_guid strings. Check the entire bad
  -- player namespace, including orphan IDs absent from game_players.
  IF EXISTS (SELECT 1 FROM public.instance_loot l JOIN crusader_scope s USING(realm_id)
    WHERE l.source_guid BETWEEN 4294967296 AND 8589934591
       OR l.received_guid BETWEEN 4294967296 AND 8589934591) THEN
    RAISE EXCEPTION 'Residual numeric loot GUID';
  END IF;
  -- Excluded identity tables must not contain unmapped orphan references.
  FOR t IN SELECT unnest(ARRAY['user_character_links','user_favorite_players','proof_request_subjects']) AS relname LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I r JOIN crusader_scope s USING(realm_id)
      WHERE r.character_guid::text ~ ''^0x00000001[0-9A-Fa-f]{8}$''
      AND NOT EXISTS (SELECT 1 FROM crusader_map m WHERE m.old_id=r.character_guid AND m.realm_id=r.realm_id))',t.relname) INTO bad;
    IF bad THEN RAISE EXCEPTION 'Unmapped identity reference in %',t.relname; END IF;
  END LOOP;
END $$;
-- Career identities are an insert-only discovery registry, not a score. After
-- every fact/subject and dirty-career guard above is clean, retire only mapped
-- obsolete player registry keys; unknown old registry keys still block above.
DELETE FROM public.leaderboard_career_identities c USING crusader_map m
WHERE c.realm_id=m.realm_id AND c.subject_kind='player' AND c.subject_id=m.old_id;
-- Preserve clocks only after the value guards; never overwrite canonical values.
UPDATE public.game_players p SET
  created_at=LEAST(p.created_at, old.created_at),
  updated_at=GREATEST(p.updated_at, old.updated_at),
  scouting_last_seen_at=GREATEST(p.scouting_last_seen_at, old.scouting_last_seen_at),
  name_observed_at=GREATEST(new.name_observed_at, old.name_observed_at),
  class_observed_at=GREATEST(new.class_observed_at, old.class_observed_at),
  race_observed_at=GREATEST(new.race_observed_at, old.race_observed_at),
  gender_observed_at=GREATEST(new.gender_observed_at, old.gender_observed_at),
  faction_observed_at=GREATEST(new.faction_observed_at, old.faction_observed_at),
  level_observed_at=GREATEST(new.level_observed_at, old.level_observed_at),
  guild_observed_at=GREATEST(new.guild_observed_at, old.guild_observed_at)
FROM crusader_map m JOIN crusader_observations old ON old.id=m.old_id AND old.realm_id=m.realm_id
JOIN crusader_observations new ON new.id=m.new_id AND new.realm_id=m.realm_id
WHERE p.id=m.new_id AND p.realm_id=m.realm_id;
-- Preserve UUID, primary status, provenance, creation time and cosmetic FK links.
UPDATE public.user_character_links l SET character_guid=m.new_id
FROM crusader_map m WHERE l.realm_id=m.realm_id AND l.character_guid=m.old_id;
-- Favorite collisions intentionally retain the existing canonical favorite.
DELETE FROM public.user_favorite_players old USING crusader_map m, public.user_favorite_players new
WHERE old.realm_id=m.realm_id AND old.character_guid=m.old_id
AND new.realm_id=m.realm_id AND new.character_guid=m.new_id AND new.user_id=old.user_id;
UPDATE public.user_favorite_players f SET character_guid=m.new_id
FROM crusader_map m WHERE f.realm_id=m.realm_id AND f.character_guid=m.old_id;
UPDATE public.proof_request_subjects p SET character_guid=m.new_id
FROM crusader_map m WHERE p.realm_id=m.realm_id AND p.character_guid=m.old_id;
DELETE FROM public.game_players p USING crusader_map m WHERE p.realm_id=m.realm_id AND p.id=m.old_id;
COMMIT;
