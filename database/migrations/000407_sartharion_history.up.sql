BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
-- Assessed production scope: 211 instances, 3136 rankings (~1MB tuple payload).
-- Only source is changed at startup. Membership/scoring work is resumable below.
-- Drain old scoring writers before deploying: only new workers honor the barrier.
CREATE TABLE sartharion_history_instances (
 instance_id uuid PRIMARY KEY,
 log_group_id uuid NOT NULL,
 run_id uuid NOT NULL,
 tenant_id uuid NOT NULL,
 scores_enqueued boolean NOT NULL DEFAULT false
);
CREATE TABLE sartharion_history_groups (
 log_group_id uuid PRIMARY KEY,
 memberships_done boolean NOT NULL DEFAULT false
);
CREATE TABLE sartharion_history_encounters (
 encounter_id uuid PRIMARY KEY,
 old_name text NOT NULL,
 variant text
);
INSERT INTO sartharion_history_instances(instance_id,log_group_id,run_id,tenant_id)
SELECT li.id,li.log_group_id,COALESCE(li.duplicate_group_id,li.id),COALESCE(s.tenant_id,'00000000-0000-0000-0000-000000000000'::uuid)
FROM log_instances li JOIN wow_server_realms r ON r.id=li.realm_id JOIN wow_servers s ON s.id=r.server_id
WHERE li.name='Obsidian Sanctum';
-- Include every duplicate source, even when its log belongs to another group.
INSERT INTO sartharion_history_instances(instance_id,log_group_id,run_id,tenant_id)
SELECT li.id,li.log_group_id,COALESCE(li.duplicate_group_id,li.id),COALESCE(s.tenant_id,'00000000-0000-0000-0000-000000000000'::uuid)
FROM log_instances li JOIN wow_server_realms r ON r.id=li.realm_id JOIN wow_servers s ON s.id=r.server_id
WHERE COALESCE(li.duplicate_group_id,li.id) IN (SELECT run_id FROM sartharion_history_instances)
ON CONFLICT DO NOTHING;
INSERT INTO sartharion_history_groups SELECT DISTINCT log_group_id,false FROM sartharion_history_instances;
DO $$ BEGIN
 IF (SELECT count(*) FROM sartharion_history_instances)>1000 OR
 (SELECT count(*) FROM encounter_dps_rankings r JOIN sartharion_history_instances i ON i.instance_id=r.instance_id)>25000 THEN
  RAISE EXCEPTION 'Sartharion history exceeds assessed startup safety bounds (1000 instances / 25000 rankings)';
 END IF;
END $$;
CREATE TABLE sartharion_history_state (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), summaries_enqueued boolean NOT NULL DEFAULT false);
INSERT INTO sartharion_history_state DEFAULT VALUES;
-- Freeze producer evidence before new writes. Old bare names predate name
-- splitting and can mean ANY tier: reconstruct from the detector's persisted
-- participating hostiles, never infer bare => 0D from the name alone.
INSERT INTO sartharion_history_encounters
SELECT e.id,e.name,
 CASE WHEN NOT e.boss OR e.end_time<=e.start_time OR e.map_id NOT IN (0,615) THEN NULL
 WHEN evidence.has_boss AND evidence.hostiles=evidence.mapped THEN 'drakes_' || evidence.drakes::text
 WHEN e.name='Sartharion (1 Drake)' THEN 'drakes_1'
 WHEN e.name='Sartharion (2 Drakes)' THEN 'drakes_2'
 WHEN e.name='Sartharion (3 Drakes)' THEN 'drakes_3'
 ELSE NULL END
FROM sartharion_history_instances i JOIN log_instance_encounters e ON e.instance_id=i.instance_id
CROSS JOIN LATERAL (
 SELECT count(*) AS hostiles,count(u.entry) AS mapped,
        COALESCE(bool_or(u.entry=28860),false) AS has_boss,
        count(DISTINCT u.entry) FILTER(WHERE u.entry IN (30449,30451,30452)) AS drakes
 FROM log_instance_encounter_hostiles h
 LEFT JOIN log_instance_units u ON u.instance_id=e.instance_id AND u.unit_guid=h.id
 WHERE h.encounter_id=e.id
) evidence
WHERE e.encounter_variant IS NULL AND e.name IN ('Sartharion','Sartharion (1 Drake)','Sartharion (2 Drakes)','Sartharion (3 Drakes)');
-- Parse and time workers use the same lock. Bound lock waits, never race an
-- already-running old computation with source mutation.
DO $$ DECLARE item record; BEGIN
 FOR item IN SELECT instance_id FROM sartharion_history_instances ORDER BY instance_id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(item.instance_id::text,0));
 END LOOP;
END $$;
-- Preserve old logical-run repair obligations; fenced projection captures old
-- evidence scopes before replacement, so derived rows must not be renamed here.
INSERT INTO leaderboard_dirty_runs(tenant_id,run_id,process_after)
SELECT tenant_id,run_id,clock_timestamp() FROM sartharion_history_instances
WHERE tenant_id <> '00000000-0000-0000-0000-000000000000'::uuid
GROUP BY tenant_id,run_id
ON CONFLICT(tenant_id,run_id) DO UPDATE SET revision=leaderboard_dirty_runs.revision+1,dirtied_at=clock_timestamp(),process_after=LEAST(leaderboard_dirty_runs.process_after,EXCLUDED.process_after);
UPDATE log_instance_encounters e SET name='Sartharion',encounter_variant=CASE WHEN e.kill_type IN ('clean','partial') THEN h.variant ELSE NULL END
FROM sartharion_history_encounters h WHERE e.id=h.encounter_id;
UPDATE encounter_dps_rankings r SET encounter_name='Sartharion',encounter_variant=e.encounter_variant
FROM sartharion_history_encounters h JOIN log_instance_encounters e ON e.id=h.encounter_id
WHERE r.encounter_id=h.encounter_id AND r.instance_id=e.instance_id;
UPDATE log_instances li SET updated_at=clock_timestamp()
FROM sartharion_history_instances h WHERE li.id=h.instance_id;
-- Durable automatic kickoff. Heavy work is NOT run by the startup transaction.
-- Fresh databases create River AFTER application migrations. Existing databases
-- enqueue now; the RunOnStart dispatcher also resumes unfinished work safely.
DO $$ BEGIN
 IF to_regclass('river_job') IS NOT NULL THEN
  INSERT INTO river_job(kind,args,queue,priority,max_attempts)
  VALUES('repair-sartharion-history','{}'::jsonb,'rankings',2,25);
 END IF;
END $$;
COMMIT;
