-- name: LockGolfPlayer :one
SELECT id FROM users WHERE id = $1 FOR UPDATE;

-- name: GolfBanned :one
SELECT EXISTS (SELECT 1 FROM golf_bans WHERE user_id = $1);

-- name: GolfAttempts :many
SELECT id, attempt, state, course FROM golf_rounds
WHERE user_id = $1 AND play_day = $2 ORDER BY attempt;

-- name: StartGolfRound :one
INSERT INTO golf_rounds (user_id, play_day, attempt, course)
VALUES ($1,$2,$3,$4) RETURNING id;

-- name: AbortGolfRound :execrows
UPDATE golf_rounds SET state = 'aborted'
WHERE id = $1 AND user_id = $2 AND play_day = $3 AND state = 'active';

-- name: FinishGolfRound :execrows
UPDATE golf_rounds SET state = 'finished', score = $1, replay = $2
WHERE id = $3 AND user_id = $4 AND play_day = $5 AND course = $6 AND state = 'active';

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

-- name: GolfTotalLeaderboard :many
-- Sums each player's best round per course. Only players with a valid round on
-- every course qualify. Ranks cover the whole field, before the limit.
SELECT total.rank::int AS rank, u.username, total.score::int AS score,
       total.scores::jsonb AS scores, (total.user_id = sqlc.arg(viewer)::uuid)::bool AS mine
FROM (
  SELECT best.user_id, sum(best.score) AS score,
         jsonb_object_agg(best.course, best.score) AS scores,
         max(best.started_at) AS completed_at,
         rank() OVER (ORDER BY sum(best.score)) AS rank
  FROM (
    SELECT DISTINCT ON (g.course, g.user_id) g.user_id, g.course, g.score, g.started_at
    FROM golf_rounds g
    WHERE g.course = ANY(sqlc.arg(courses)::text[]) AND g.state = 'finished'
    AND NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id = g.user_id)
    ORDER BY g.course, g.user_id, g.score, g.started_at, g.id
  ) best
  GROUP BY best.user_id HAVING count(*) = cardinality(sqlc.arg(courses)::text[])
) total JOIN users u ON u.id = total.user_id
ORDER BY total.score, total.completed_at, total.user_id LIMIT sqlc.arg(max_rows)::int;

-- name: GolfCourseLeaders :many
-- The first three places on every course in one read, for course previews.
SELECT ranked.course, ranked.rank::int AS rank, u.username, ranked.score::int AS score,
       (ranked.user_id = sqlc.arg(viewer)::uuid)::bool AS mine
FROM (
  SELECT best.course, best.user_id, best.score,
         rank() OVER (PARTITION BY best.course ORDER BY best.score) AS rank,
         row_number() OVER (PARTITION BY best.course ORDER BY best.score, best.started_at, best.id) AS place
  FROM (
    SELECT DISTINCT ON (g.course, g.user_id) g.course, g.user_id, g.score, g.started_at, g.id
    FROM golf_rounds g
    WHERE g.course = ANY(sqlc.arg(courses)::text[]) AND g.state = 'finished'
    AND NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id = g.user_id)
    ORDER BY g.course, g.user_id, g.score, g.started_at, g.id
  ) best
) ranked JOIN users u ON u.id = ranked.user_id
WHERE ranked.place <= 3
ORDER BY ranked.course, ranked.place;

-- name: GolfBests :many
SELECT course, min(score)::int AS score FROM golf_rounds
WHERE user_id = $1 AND state = 'finished' GROUP BY course;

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
SELECT g.id, g.user_id, u.username, g.course, g.score, count(*) AS reports
FROM golf_reports r JOIN golf_rounds g ON g.id = r.round_id JOIN users u ON u.id = g.user_id
WHERE g.state = 'finished' AND NOT EXISTS (SELECT 1 FROM golf_bans b WHERE b.user_id = g.user_id)
GROUP BY g.id, u.username ORDER BY reports DESC, g.id LIMIT 100;

-- name: InvalidateGolfRound :execrows
UPDATE golf_rounds SET state = 'invalid' WHERE id = $1 AND state = 'finished';

-- name: BanGolfPlayer :exec
INSERT INTO golf_bans (user_id, banned_by) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: UnbanGolfPlayer :exec
DELETE FROM golf_bans WHERE user_id = $1;
