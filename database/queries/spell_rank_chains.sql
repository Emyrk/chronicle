-- name: GetDatasetSpellRankChains :many
SELECT * FROM world_spell_chain WHERE dataset_id = $1 ORDER BY first_spell, rank, spell_id;
