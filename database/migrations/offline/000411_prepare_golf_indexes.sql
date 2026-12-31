-- MANUAL, only after reviewing 000411_preview.sql and operator approval.
-- Run outside a transaction, one statement at a time.
-- Drop a failed INVALID index concurrently before retrying.
CREATE UNIQUE INDEX CONCURRENTLY golf_rounds_course_attempt ON golf_rounds (user_id, play_day, course, attempt);
CREATE UNIQUE INDEX CONCURRENTLY golf_active_course ON golf_rounds (user_id, play_day, course) WHERE state = 'active';
CREATE INDEX CONCURRENTLY golf_course_bests ON golf_rounds (course, user_id, score, started_at, id) WHERE state = 'finished';
