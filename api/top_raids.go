package api

import (
	"encoding/json"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/services/servicerankings"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/timeparsepolicy"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	topRaidsDefaultDays  = 7
	topRaidsMaxDays      = 30
	topRaidsDefaultLimit = 24
	topRaidsMaxLimit     = 100
	// topRaidsMaxGuildName bounds the free-text guild filter.
	topRaidsMaxGuildName = 64
)

// TopRaids returns the best full raid clears of a recent window, ranked by
// their average server-wide boss kill-time parse. Successful responses carry
// the leaderboard cache headers: a minute in browsers, and at the CDN until
// the next half hour. The response holds nothing per-user.
// @Summary List the best-performing raid clears of a recent window
// @Tags raidlogs
// @Produce json
// @Param days query int false "Number of days to look back (default 7, max 30)"
// @Param instance_name query []string false "Filter by instance names"
// @Param limit query int false "Max runs (default 24, max 100)"
// @Param sort query string false "Sort column: parse (default), date or duration"
// @Param dir query string false "Sort direction: desc (default) or asc"
// @Param guild query string false "Only runs whose guild name contains this text"
// @Success 200 {object} chroniclesdk.RecentInstancesResponse
// @Router /api/v1/raidlogs/top [get]
func (api *API) TopRaids(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	q := r.URL.Query()

	days := topRaidsDefaultDays
	if parsed, err := strconv.Atoi(q.Get("days")); err == nil && parsed > 0 {
		days = min(parsed, topRaidsMaxDays)
	}
	limit := topRaidsDefaultLimit
	if parsed, err := strconv.Atoi(q.Get("limit")); err == nil && parsed > 0 {
		limit = min(parsed, topRaidsMaxLimit)
	}

	guildName := strings.TrimSpace(q.Get("guild"))
	if runes := []rune(guildName); len(runes) > topRaidsMaxGuildName {
		guildName = string(runes[:topRaidsMaxGuildName])
	}

	resp := chroniclesdk.RecentInstancesResponse{Instances: []chroniclesdk.RecentInstance{}}

	tenantID := servicetenant.TenantIDFromContext(ctx)
	if tenantID != uuid.Nil {
		tenant, err := api.Opts.Zed.GetTenantByID(ctx, tenantID)
		if err == nil && servicerankings.IsParseDisabled(tenant.ParseConfig) {
			writeCacheableLeaderboardResponse(ctx, w, http.StatusOK, resp)
			return
		}
	}

	rows, err := api.Opts.Zed.ListTopRaidRuns(ctx, database.ListTopRaidRunsParams{
		TenantID:      tenantID,
		LookbackDays:  servicerankings.TimeParseScoreLookbackDays,
		PolicyVersion: int16(timeparsepolicy.PolicyVersion),
		QueryVersion:  timeparsepolicy.QueryVersion,
		StartTime:     pgtype.Timestamptz{Time: time.Now().AddDate(0, 0, -days), Valid: true},
		InstanceNames: q["instance_name"],
		SortBy:        q.Get("sort"),
		Ascending:     q.Get("dir") == "asc",
		GuildName:     guildName,
		LimitCount:    int32(limit),
	})
	if err != nil {
		writeRecentInstancesError(ctx, w, err)
		return
	}

	for _, row := range rows {
		parse := int(math.Round(row.KillTimeParse))
		inst := chroniclesdk.RecentInstance{
			ID:                 row.ID,
			Slug:               row.Slug.String,
			Name:               row.Name,
			RealmID:            row.RealmID,
			RealmName:          row.RealmName,
			UploaderID:         row.UploaderID,
			UploaderName:       row.UploaderName,
			UploadedAt:         row.UploadedAt.Time,
			FirstEncounterTime: row.FirstEncounterTime.Time,
			PlayerCount:        row.PlayerCount,
			BossCount:          row.BossCount,
			BossKills:          row.BossKills,
			HasYoutubeVideo:    row.HasYoutubeVideo,
			RecorderName:       row.RecorderName,
			DifficultyName:     row.DifficultyName,
			MaxPlayers:         int(row.MaxPlayers),
			DynamicDifficulty:  int(row.DynamicDifficulty),
			MixedDifficulty:    row.MixedDifficulty,
			HasPositions:       row.HasPositions,
			KillTimeParse:      &parse,
		}
		// Best effort: a row without a composition still lists.
		_ = json.Unmarshal(row.ClassCounts, &inst.ClassCounts)
		if row.DuplicateGroupID.Valid {
			inst.DuplicateGroupID = &row.DuplicateGroupID.UUID
		}
		if row.DurationMs != 0 {
			d := row.DurationMs
			inst.DurationMs = &d
		}
		if row.CombatDurationMs.Valid {
			c := row.CombatDurationMs.Int64
			inst.CombatDurationMs = &c
		}
		if row.GuildID.Valid {
			inst.GuildID = &row.GuildID.UUID
		}
		if row.GuildName.Valid {
			inst.GuildName = &row.GuildName.String
		}
		resp.Instances = append(resp.Instances, inst)
	}
	writeCacheableLeaderboardResponse(ctx, w, http.StatusOK, resp)
}
