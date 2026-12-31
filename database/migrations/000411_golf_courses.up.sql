-- Golf gains a nine-hole course and a daily allowance per course.
--
-- On a populated table, build the three indexes first with
-- offline/000411_prepare_golf_indexes.sql. The statements below then skip them
-- and only change the catalog. See offline/000411_golf_courses.md.
BEGIN;
SET LOCAL lock_timeout = '5s';
-- Three attempts and one active round for each player, day and course. Existing
-- rows satisfy these keys because the old ones were stricter.
CREATE UNIQUE INDEX IF NOT EXISTS golf_rounds_course_attempt ON golf_rounds (user_id, play_day, course, attempt);
CREATE UNIQUE INDEX IF NOT EXISTS golf_active_course ON golf_rounds (user_id, play_day, course) WHERE state = 'active';
-- Best rounds for every leaderboard. The all-time boards never filter by day,
-- which golf_scores leads with.
CREATE INDEX IF NOT EXISTS golf_course_bests ON golf_rounds (course, user_id, score, started_at, id) WHERE state = 'finished';
DROP INDEX IF EXISTS golf_active, golf_scores;
-- Nine holes score from 9 to 90. NOT VALID skips scanning existing rows, which
-- already fit the wider range. New and updated rows are still checked.
ALTER TABLE golf_rounds
  DROP CONSTRAINT IF EXISTS golf_rounds_user_id_play_day_attempt_key,
  DROP CONSTRAINT golf_rounds_check,
  ADD CONSTRAINT golf_rounds_check CHECK ((state IN ('finished','invalid') AND score IS NOT NULL AND score BETWEEN 8 AND 90 AND replay IS NOT NULL)
    OR (state IN ('active','aborted') AND score IS NULL AND replay IS NULL)) NOT VALID;
COMMIT;
