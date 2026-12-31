-- READ ONLY. Run before approving the index builds in 000411_golf_courses.md.
SET statement_timeout = '10s';
-- Estimates only, from table statistics.
SELECT relname, reltuples::bigint AS estimated_rows,
       pg_size_pretty(pg_relation_size(oid)) AS heap_size,
       pg_size_pretty(pg_total_relation_size(oid)) AS total_size
FROM pg_class WHERE oid = 'golf_rounds'::regclass;
SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'golf_rounds';
-- Every row must be valid and ready before deploying.
SELECT indexrelid::regclass, indisvalid, indisready,
       pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
FROM pg_index WHERE indrelid = 'golf_rounds'::regclass;
-- Builds wait for older transactions, and the migration waits at most 5 seconds.
SELECT pid, state, now() - xact_start AS age, left(query, 80) AS query
FROM pg_stat_activity
WHERE datname = current_database() AND now() - xact_start > interval '1 minute';
