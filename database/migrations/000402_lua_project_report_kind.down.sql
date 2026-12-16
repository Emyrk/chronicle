BEGIN;

-- Rollback requires removing report modules first. Validate the narrower CHECK
-- so rollback fails rather than leaving report rows in an incompatible schema.
ALTER TABLE lua_projects DROP CONSTRAINT lua_projects_kind_check;
ALTER TABLE lua_projects ADD CONSTRAINT lua_projects_kind_check
    CHECK (kind IN ('panel', 'guide'));

COMMIT;
