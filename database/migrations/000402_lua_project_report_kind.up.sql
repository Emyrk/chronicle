BEGIN;

-- The previous validated CHECK allowed only panel and guide, so all existing
-- rows already satisfy this wider constraint. NOT VALID avoids a startup table
-- scan while still checking every new or updated row. No data rewrite is needed.
ALTER TABLE lua_projects DROP CONSTRAINT lua_projects_kind_check;
ALTER TABLE lua_projects ADD CONSTRAINT lua_projects_kind_check
    CHECK (kind IN ('panel', 'guide', 'report')) NOT VALID;

COMMIT;
