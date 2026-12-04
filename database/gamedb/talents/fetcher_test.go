package talents

import (
	"context"
	"errors"
	"testing"

	"github.com/Emyrk/chronicle/database"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

type rankQuerier struct {
	chains map[uuid.UUID][]database.WorldSpellChain
	calls  map[uuid.UUID]int
	err    error
}

func (q *rankQuerier) GetDatasetTalentTrees(context.Context, uuid.UUID) ([]byte, error) {
	return []byte(`{"classes":{}}`), nil
}
func (q *rankQuerier) GetDatasetSpellRankChains(_ context.Context, id uuid.UUID) ([]database.WorldSpellChain, error) {
	q.calls[id]++
	return q.chains[id], q.err
}

func TestRankChainsDatasetIsolationAndInvalidation(t *testing.T) {
	t.Parallel()
	a, b := uuid.New(), uuid.New()
	q := &rankQuerier{chains: map[uuid.UUID][]database.WorldSpellChain{a: {{DatasetID: a, SpellID: 20066, FirstSpell: 20066, Rank: 1}, {DatasetID: a, SpellID: 51558, FirstSpell: 20066, PrevSpell: 51557, Rank: 3}}}, calls: make(map[uuid.UUID]int)}
	f := NewFetcher(q, nil, 4)
	first, err := f.TalentTrees(t.Context(), a)
	require.NoError(t, err)
	require.Len(t, first.SpellRankChains, 2)
	other, err := f.TalentTrees(t.Context(), b)
	require.NoError(t, err)
	require.Empty(t, other.SpellRankChains)
	cached, err := f.TalentTrees(t.Context(), a)
	require.NoError(t, err)
	require.Same(t, first, cached)
	require.Equal(t, 1, q.calls[a])
	q.chains[a] = nil
	f.InvalidateDataset(a)
	refreshed, err := f.TalentTrees(t.Context(), a)
	require.NoError(t, err)
	require.Empty(t, refreshed.SpellRankChains)
	require.Len(t, first.SpellRankChains, 2, "published data remains immutable")
	require.Equal(t, 2, q.calls[a])
	require.Equal(t, 1, q.calls[b])
	q.err = errors.New("chain load failed")
	f.InvalidateAll()
	_, err = f.TalentTrees(t.Context(), a)
	require.ErrorContains(t, err, "chain load failed")
	q.err = nil
	_, err = f.TalentTrees(t.Context(), a)
	require.NoError(t, err)
	require.Equal(t, 4, q.calls[a], "failed loads are not cached")
}
