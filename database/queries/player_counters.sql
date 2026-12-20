-- name: InsertInstancePlayerCounter :exec
INSERT INTO instance_player_counters (instance_id, player_guid, stat_key, value)
VALUES (@instance_id, @player_guid, @stat_key, @value);

-- name: ListPlayerCounterLeaders :many
-- Keep observations on each upload. Only the current listed representative
-- contributes, even if a duplicate has a higher count or the winner has none.
WITH leaders AS (
    SELECT li.realm_id, s.player_guid, sum(s.value)::bigint AS value
    FROM instance_player_counters s
    JOIN ranking_runs rr ON rr.representative_instance_id = s.instance_id
    JOIN log_instances li ON li.id = s.instance_id AND li.realm_id = rr.realm_id
        AND COALESCE(li.duplicate_group_id, li.id) = rr.run_id
    JOIN wow_log_groups lg ON lg.id = li.log_group_id AND NOT lg.unlisted
    JOIN wow_server_realms realm ON realm.id = li.realm_id
    JOIN wow_servers server ON server.id = realm.server_id AND server.tenant_id = @tenant_id::uuid
    WHERE s.stat_key = @stat_key AND li.invalidated_at IS NULL
      AND rr.start_time >= TIMESTAMPTZ '2027-01-02 00:00:00+00'
      AND (sqlc.narg(realm_id)::uuid IS NULL OR li.realm_id = sqlc.narg(realm_id))
    GROUP BY li.realm_id, s.player_guid
    ORDER BY value DESC, li.realm_id, s.player_guid
    LIMIT 100
)
SELECT l.*, realm.name AS realm_name, COALESCE(NULLIF(p.name, ''), l.player_guid)::text AS player_name
FROM leaders l
JOIN wow_server_realms realm ON realm.id = l.realm_id
LEFT JOIN game_players p ON p.realm_id = l.realm_id AND p.id = l.player_guid
ORDER BY l.value DESC, l.realm_id, l.player_guid;
