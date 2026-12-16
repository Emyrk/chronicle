-- name: GetDatasetSpellRankChains :many
SELECT * FROM world_spell_chain WHERE dataset_id = $1 ORDER BY first_spell, rank, spell_id;

-- name: LockDatasetSpellRankSnapshot :one
SELECT id FROM datasets WHERE id = $1 FOR UPDATE;

-- name: DeleteDatasetSpellRankChains :exec
DELETE FROM world_spell_chain WHERE dataset_id = $1;

-- name: InsertDatasetSpellRankChain :exec
INSERT INTO world_spell_chain (dataset_id, spell_id, prev_spell, first_spell, rank)
VALUES ($1, $2, $3, $4, $5);
