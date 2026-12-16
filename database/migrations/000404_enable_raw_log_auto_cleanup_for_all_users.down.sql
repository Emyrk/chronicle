BEGIN;

-- Intentionally leave preferences unchanged. The rollout cannot distinguish
-- prior opt-ins from migration-enabled accounts, or subsequent user choices.
-- Users can disable automatic cleanup in their storage settings.

COMMIT;
