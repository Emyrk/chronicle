package gamedataapi

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/services/servicecache"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"
)

func TestUploadSpellRanksSnapshot(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	pool, _ := dbtestutil.NewPGXPool(t)
	store := database.New(pool)
	dataset, err := store.InsertDataset(ctx, database.InsertDatasetParams{Name: "Ranks", Slug: "ranks", WowVersion: "1.12.1", BuildVersion: 5875, DefaultFlavor: []string{}})
	require.NoError(t, err)
	other, err := store.InsertDataset(ctx, database.InsertDatasetParams{Name: "Other", Slug: "other", WowVersion: "1.12.1", BuildVersion: 5875, DefaultFlavor: []string{}})
	require.NoError(t, err)
	require.NoError(t, store.InsertDatasetSpellRankChain(ctx, database.InsertDatasetSpellRankChainParams{DatasetID: other.ID, SpellID: 99, FirstSpell: 99, Rank: 1}))
	// The talent-point node remains one rank even when the learned spell has three.
	require.NoError(t, store.UpsertDatasetTalentTrees(ctx, database.UpsertDatasetTalentTreesParams{DatasetID: dataset.ID, Data: []byte(`{"classes":{"2":{"tabs":[{"talents":[{"id":1,"maxRank":1,"spellRanks":[20066]}]}]}}}`)}))
	cache := servicecache.New(nil)
	fetcher := talents.NewFetcher(store, nil, 4)
	require.NoError(t, cache.RegisterInvalidator(servicecache.NamespaceTalents, servicecache.ScopeDataset, "test_talents", func(_ context.Context, inv servicecache.Invalidation) error {
		fetcher.InvalidateDataset(inv.DatasetID)
		return nil
	}))
	h := New(nil, nil, pool, cache)
	router := chi.NewRouter()
	router.Put("/{datasetID}", h.UploadSpellRanks)
	upload := func(body string, status int) {
		t.Helper()
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/"+dataset.ID.String(), bytes.NewBufferString(body)).WithContext(ctx))
		require.Equal(t, status, rec.Code, rec.Body.String())
	}
	before, err := fetcher.TalentTrees(ctx, dataset.ID)
	require.NoError(t, err)
	require.Empty(t, before.SpellRankChains)
	upload(`{"links":[{"previous":20066,"next":51557},{"previous":51557,"next":51558}]}`, http.StatusOK)
	rows, err := store.GetDatasetSpellRankChains(ctx, dataset.ID)
	require.NoError(t, err)
	require.Len(t, rows, 3)
	require.EqualValues(t, 3, rows[2].Rank)
	require.Zero(t, rows[2].ReqSpell)
	generations, err := store.ListCacheGenerations(ctx)
	require.NoError(t, err)
	require.Len(t, generations, 1)
	require.Equal(t, string(servicecache.NamespaceTalents), generations[0].Namespace)
	// Synchronously apply the committed generation, without sleeps or relying on NOTIFY.
	require.NoError(t, cache.ApplyPublished(ctx, servicecache.PublishedGeneration{Invalidation: servicecache.DatasetInvalidation(servicecache.NamespaceTalents, dataset.ID), Generation: generations[0].Generation}))
	after, err := fetcher.TalentTrees(ctx, dataset.ID)
	require.NoError(t, err)
	require.Len(t, after.SpellRankChains, 3)
	require.Equal(t, []int32{20066}, after.Classes[2].Tabs[0].Talents[0].SpellRanks)
	require.EqualValues(t, 1, after.Classes[2].Tabs[0].Talents[0].MaxRank)
	for _, bad := range []string{`{}`, `{"links":null}`, `{"links":[{"previous":1,"next":1}]}`, `{"links":[{"previous":1,"next":2},{"previous":2,"next":1}]}`} {
		upload(bad, http.StatusBadRequest)
	}
	// Even a publication failure after deletion and a successful first
	// generation bump rolls back both the snapshot and every generation.
	err = h.mutateDataset(ctx, dataset.ID, []servicecache.Namespace{servicecache.NamespaceTalents, "invalid_namespace"}, func(tx database.Store) error {
		return tx.DeleteDatasetSpellRankChains(ctx, dataset.ID)
	})
	require.ErrorIs(t, err, servicecache.ErrUnknownNamespace)
	unchanged, err := store.GetDatasetSpellRankChains(ctx, dataset.ID)
	require.NoError(t, err)
	require.Equal(t, rows, unchanged)
	unchangedGen, err := store.ListCacheGenerations(ctx)
	require.NoError(t, err)
	require.Equal(t, generations, unchangedGen)
	upload(`{"links":[{"previous":7,"next":8}]}`, http.StatusOK)
	rows, err = store.GetDatasetSpellRankChains(ctx, dataset.ID)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.EqualValues(t, 7, rows[0].SpellID)
	upload(`{"links":[]}`, http.StatusOK)
	rows, err = store.GetDatasetSpellRankChains(ctx, dataset.ID)
	require.NoError(t, err)
	require.Empty(t, rows)
	rows, err = store.GetDatasetSpellRankChains(ctx, other.ID)
	require.NoError(t, err)
	require.Len(t, rows, 1)
}
