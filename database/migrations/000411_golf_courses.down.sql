-- Keep the wider keys and score range on rollback. Restoring them would fail or
-- need deletes once a player has rounds on two courses in one day. The previous
-- binary runs unchanged against the wider schema, and the up migration can be
-- applied again.
SELECT 1;
