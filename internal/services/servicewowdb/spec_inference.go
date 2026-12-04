package servicewowdb

import (
	"context"
	"errors"
	"net/http"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/wowspec"
	"github.com/google/uuid"
)

// The read adapter takes the existing talent fetcher, keeping catalog policy in
// wowspec and allowing transport behavior to be tested without a database.
func specInferenceTriggersHandler(load func(context.Context, uuid.UUID) (*talents.TalentTreeData, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		datasetID, err := resolveDatasetID(r)
		if err != nil {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "invalid dataset_id"})
			return
		}
		w.Header().Set(httpapi.DatasetHeader, datasetID.String())
		data, err := load(ctx, datasetID)
		if err != nil {
			if errors.Is(err, talents.ErrNoTalentData) {
				httpapi.Write(ctx, w, http.StatusNotFound, chroniclesdk.Response{Message: "no talent data for this dataset"})
				return
			}
			httpapi.InternalServerError(w, err)
			return
		}
		triggers := make([]chroniclesdk.SpecInferenceTrigger, 0)
		for _, cap := range wowspec.CapstoneCatalog(data) {
			triggers = append(triggers, chroniclesdk.SpecInferenceTrigger{ClassID: cap.ClassID, ClassName: cap.ClassName, Spec: cap.Spec, SpellID: cap.SpellID, TalentName: cap.TalentName, IconTexture: cap.IconTexture})
		}
		w.Header().Set("Cache-Control", talentTreesCacheControl)
		httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.SpecInferenceTriggersResponse{DatasetID: datasetID, Triggers: triggers})
	}
}
