-- name: LockGolfPlayer :one
SELECT id FROM users WHERE id = $1 FOR UPDATE;

-- name: GolfBanned :one
SELECT EXISTS (SELECT 1 FROM golf_bans WHERE user_id = $1);

-- name: GolfSlipperyUnlocked :one
SELECT EXISTS (SELECT 1 FROM golf_rounds WHERE user_id = $1 AND course = 'rfc-v1' AND state = 'finished');

-- name: GolfAttempts :many
SELECT id, attempt, state, course, ball FROM golf_rounds
WHERE user_id = $1 AND play_day = $2 ORDER BY attempt;

-- name: StartGolfRound :one
INSERT INTO golf_rounds (user_id, play_day, attempt, course, ball)
VALUES ($1,$2,$3,$4,$5) RETURNING id;

-- name: AbortGolfRound :execrows
UPDATE golf_rounds SET state = 'aborted'
WHERE id = $1 AND user_id = $2 AND play_day = $3 AND state = 'active';

-- name: FinishGolfRound :execrows
UPDATE golf_rounds SET state = 'finished', score = $1, replay = $2
WHERE id = $3 AND user_id = $4 AND play_day = $5 AND course = $6 AND ball = $7 AND state = 'active';

-- name: GolfLeaderboard :many
SELECT best.id, u.username, best.score, best.attempt, best.play_day,
       (best.user_id = sqlc.arg(viewer)::uuid) AS mine
FROM (
  SELECT DISTINCT ON (g.user_id) g.id, g.user_id, g.score, g.attempt, g.play_day, g.started_at
  FROM golf_rounds g
  WHERE g.course = sqlc.arg(course) AND g.state = 'finished'
  ORDER BY g.user_id, g.score, g.started_at, g.id
) best JOIN users u ON u.id = best.user_id
WHERE NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id = best.user_id)
ORDER BY best.score, best.started_at, best.id LIMIT 100;

-- name: GolfResults :many
SELECT g.id, u.username, g.score, g.attempt, g.play_day
FROM golf_rounds g JOIN users u ON u.id = g.user_id
WHERE g.user_id = sqlc.arg(user_id) AND g.course = sqlc.arg(course) AND g.state = 'finished'
AND NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id = g.user_id)
ORDER BY g.play_day DESC, g.attempt DESC
LIMIT 26 OFFSET sqlc.arg(skip_rows)::int;

-- name: GolfReplay :one
SELECT g.id, u.username, g.play_day, g.course, g.score, g.replay
FROM golf_rounds g JOIN users u ON u.id = g.user_id
WHERE g.id = $1 AND g.state = 'finished'
AND NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id = g.user_id);

-- name: ReportGolfRound :execrows
INSERT INTO golf_reports (round_id, reporter)
SELECT id, sqlc.arg(reporter)::uuid FROM golf_rounds
WHERE id = $1 AND state = 'finished' AND user_id <> sqlc.arg(reporter)::uuid
AND NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id IN (golf_rounds.user_id, sqlc.arg(reporter)::uuid))
ON CONFLICT DO NOTHING;

-- name: GolfReports :many
SELECT g.id, g.user_id, u.username, g.score, count(*) AS reports
FROM golf_reports r JOIN golf_rounds g ON g.id = r.round_id JOIN users u ON u.id = g.user_id
WHERE g.state = 'finished' AND NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id = g.user_id)
GROUP BY g.id, u.username ORDER BY reports DESC, g.id LIMIT 100;

-- name: InvalidateGolfRound :execrows
UPDATE golf_rounds SET state = 'invalid' WHERE id = $1 AND state = 'finished';

-- name: BanGolfPlayer :exec
INSERT INTO golf_bans (user_id, banned_by) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: UnbanGolfPlayer :exec
DELETE FROM golf_bans WHERE user_id = $1;
