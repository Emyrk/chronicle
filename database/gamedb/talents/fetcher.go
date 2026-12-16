package talents

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/lrucache"
	"github.com/Emyrk/chronicle/internal/services/servicecache"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ErrNoTalentData indicates a dataset has no talent tree data imported yet.
// Callers should treat this as a 404, not a server error.
var ErrNoTalentData = errors.New("no talent data for dataset")

// TalentFetcher loads and caches pre-computed talent tree data per dataset.
type TalentFetcher interface {
	// TalentTrees returns the talent tree data for a dataset.
	// Results are cached per dataset_id.
	TalentTrees(ctx context.Context, datasetID uuid.UUID) (*TalentTreeData, error)
	InvalidateDataset(datasetID uuid.UUID)
	InvalidateAll()
}

// TalentQuerier is the narrow DB interface for talent tree data.
// database.Store satisfies this implicitly.
type TalentQuerier interface {
	GetDatasetTalentTrees(ctx context.Context, datasetID uuid.UUID) ([]byte, error)
	GetDatasetSpellRankChains(ctx context.Context, datasetID uuid.UUID) ([]database.WorldSpellChain, error)
}

type fetcher struct {
	db    TalentQuerier
	cache *lrucache.Cache[uuid.UUID, *TalentTreeData]
}

// NewFetcher creates a TalentFetcher backed by the given DB and an LRU cache.
func NewFetcher(db TalentQuerier, cacheSvc *servicecache.Service, cacheSize int) TalentFetcher {
	cache, _ := servicecache.NewCache(cacheSvc, lrucache.Opts[uuid.UUID, *TalentTreeData]{
		Name:      "talents",
		Capacity:  cacheSize,
		TTL:       servicecache.TTLTalents,
		DatasetOf: func(k uuid.UUID) string { return k.String() },
	})
	return &fetcher{db: db, cache: cache}
}

func (f *fetcher) InvalidateDataset(datasetID uuid.UUID) {
	f.cache.Remove(datasetID)
}

func (f *fetcher) InvalidateAll() {
	f.cache.Purge()
}

func (f *fetcher) TalentTrees(ctx context.Context, datasetID uuid.UUID) (*TalentTreeData, error) {
	if cached, ok := f.cache.Get(datasetID); ok {
		return cached, nil
	}

	raw, err := f.db.GetDatasetTalentTrees(ctx, datasetID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: %s", ErrNoTalentData, datasetID)
		}
		return nil, fmt.Errorf("get talent trees for dataset %s: %w", datasetID, err)
	}

	var data TalentTreeData
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, fmt.Errorf("unmarshal talent trees for dataset %s: %w", datasetID, err)
	}

	chains, err := f.db.GetDatasetSpellRankChains(ctx, datasetID)
	if err != nil {
		return nil, fmt.Errorf("get spell rank chains for dataset %s: %w", datasetID, err)
	}
	for _, chain := range chains {
		data.SpellRankChains = append(data.SpellRankChains, SpellRankChain{SpellID: chain.SpellID, PrevSpell: chain.PrevSpell, FirstSpell: chain.FirstSpell, Rank: chain.Rank})
	}
	f.cache.Add(datasetID, &data)
	return &data, nil
}
