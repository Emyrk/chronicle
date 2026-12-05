package gamedataapi

import (
	"fmt"
	"net/http"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/services/servicecache"
	"github.com/Emyrk/chronicle/internal/spellrank"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// UploadSpellRanks replaces only this dataset's client-authoritative snapshot.
func (h *Handler) UploadSpellRanks(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	datasetID, err := uuid.Parse(chi.URLParam(r, "datasetID"))
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid datasetID"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxTalentJSONSize)
	var req chroniclesdk.UploadSpellRanksRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	if req.Links == nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Missing client rank links"})
		return
	}
	links := make([]spellrank.Link, len(req.Links))
	for i, link := range req.Links {
		links[i] = spellrank.Link(link)
	}
	rows, err := spellrank.Chains(links)
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid client rank links", Detail: err.Error()})
		return
	}
	err = h.mutateDataset(ctx, datasetID, []servicecache.Namespace{servicecache.NamespaceTalents}, func(tx database.Store) error {
		// Serialize complete replacements, including concurrent empty snapshots.
		if _, err := tx.LockDatasetSpellRankSnapshot(ctx, datasetID); err != nil {
			return err
		}
		if err := tx.DeleteDatasetSpellRankChains(ctx, datasetID); err != nil {
			return err
		}
		for _, row := range rows {
			if err := tx.InsertDatasetSpellRankChain(ctx, database.InsertDatasetSpellRankChainParams{DatasetID: datasetID, SpellID: row.Spell, PrevSpell: row.Previous, FirstSpell: row.First, Rank: row.Rank}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpapi.InternalServerError(w, fmt.Errorf("replace client spell ranks: %w", err))
		return
	}
	httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.Response{Message: "spell ranks updated"})
}
