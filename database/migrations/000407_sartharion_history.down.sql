BEGIN;
-- Intentional forward-only repair. Restoring split identities requires an
-- assessed data+projection rollback; do not discard the audit/work snapshot.
COMMIT;
