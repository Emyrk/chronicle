package api

import (
	"net/http"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/funstats"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/google/uuid"
)

func (api *API) CritterBoard(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	tenant := servicetenant.TenantFromContext(ctx)
	if tenant == nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Open a tenant site to view its leaderboard."})
		return
	}
	params := database.ListFunStatLeadersParams{TenantID: tenant.ID, StatKey: funstats.CrittersKilled}
	if raw := r.URL.Query().Get("realm_id"); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid realm_id."})
			return
		}
		params.RealmID = uuid.NullUUID{UUID: id, Valid: true}
	}
	rows, err := database.New(api.Opts.Pool).ListFunStatLeaders(ctx, params)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	entries := make([]chroniclesdk.FunStatEntry, 0, len(rows))
	for _, row := range rows {
		entries = append(entries, chroniclesdk.FunStatEntry{
			PlayerGUID: row.PlayerGuid, PlayerName: row.PlayerName, RealmID: row.RealmID, RealmName: row.RealmName, Value: row.Value,
		})
	}
	httpapi.Write(ctx, w, http.StatusOK, entries)
}
