BEGIN;

-- One-time rollout, including accounts that previously opted out.
-- New accounts already default to true; users can opt out again after rollout.
-- Prior production baseline: 1,637 users on November 10, 2026 (migration 000362).
-- This scans users and writes only opted-out rows, not log/history tables.
-- Preview current deployment impact before applying:
-- SELECT count(*) AS users_scanned,
--        count(*) FILTER (WHERE NOT auto_delete_raw_logs_at_storage_capacity) AS users_updated
-- FROM users;
UPDATE users
SET auto_delete_raw_logs_at_storage_capacity = true
WHERE NOT auto_delete_raw_logs_at_storage_capacity;

COMMIT;
