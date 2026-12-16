BEGIN;
SET LOCAL lock_timeout = '5s';
-- Retain the widened domain and canonical configuration: old and new source
-- identities may coexist until the separately approved offline history repair.
-- Re-enabling legacy identities here could double-count Renown. Rollback of the
-- identity cutover requires an assessed offline data/config rollback together.
COMMIT;
