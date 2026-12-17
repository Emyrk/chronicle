package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"time"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/db2sdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/authz/policy"
	"github.com/Emyrk/chronicle/internal/cosmetics"
	"github.com/Emyrk/chronicle/internal/semverenc"
	"github.com/Emyrk/chronicle/internal/services/servicerankings"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/version"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/sync/errgroup"
)

func adminMinParserVersion(requested string) (string, int64) {
	if requested == "" {
		requested = version.ExactParserVersion()
	}
	return requested, semverenc.Encode(requested)
}

// AdminListUsers returns all users in the system.
// @Summary List all users
// @Tags Admin
// @Success 200 {object} chroniclesdk.AdminUsersResponse
// @Router /api/v1/admin/users [get]
func (a *API) AdminListUsers(w http.ResponseWriter, r *http.Request) {
	users, err := a.Opts.Zed.ListAllUsers(r.Context())
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	resp := chroniclesdk.AdminUsersResponse{
		Users: make([]chroniclesdk.User, len(users)),
	}
	for i, u := range users {
		roles, err := a.Opts.Zed.UserChronicleRoles(r.Context(), u.ChronicleUser.ID)
		if err != nil {
			httpapi.InternalServerError(w, err)
			return
		}

		resp.Users[i] = db2sdk.User(u, roles)
	}

	httpapi.Write(r.Context(), w, http.StatusOK, resp)
}

// UpsertUserGrant creates or updates a storage grant for a user.
// @Summary Upsert user storage grant
// @Tags Admin
// @Param userID path string true "User ID"
// @Param request body chroniclesdk.UpsertDataGrantRequest true "Grant details"
// @Success 200 {object} chroniclesdk.DataGrant
// @Router /api/v1/admin/users/{userID}/grants [put]
func (a *API) UpsertUserGrant(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userIDStr := chi.URLParam(r, "userID")

	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
			Message: "Invalid user ID",
			Detail:  err.Error(),
		})
		return
	}

	actor, _ := authz.ActorFromContext(ctx)
	b := policy.New()

	ok, err := a.Zed.CheckOne(ctx, nil, b.GlobalChronicle().CanSet_user_data_limit_User(actor))
	if err != nil || !ok {
		httpapi.Forbidden(w, err)
		return
	}

	var req chroniclesdk.UpsertDataGrantRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}

	if req.Source == "" {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
			Message: "Source is required",
		})
		return
	}

	var expiresAt pgtype.Timestamptz
	if req.ExpiresAt != nil {
		expiresAt = pgtype.Timestamptz{Time: *req.ExpiresAt, Valid: true}
	}

	grant, err := a.Opts.Zed.UpsertDataGrant(ctx, database.UpsertDataGrantParams{
		UserID:       userID,
		Source:       req.Source,
		StorageBytes: req.StorageBytes,
		Description:  pgtype.Text{String: req.Description, Valid: req.Description != ""},
		ExpiresAt:    expiresAt,
	})
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	httpapi.Write(ctx, w, http.StatusOK, db2sdk.DataGrant(grant))
}

// DeleteUserGrant removes a storage grant from a user.
// @Summary Delete user storage grant
// @Tags Admin
// @Param userID path string true "User ID"
// @Param source path string true "Grant source"
// @Success 204
// @Router /api/v1/admin/users/{userID}/grants/{source} [delete]
func (a *API) DeleteUserGrant(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userIDStr := chi.URLParam(r, "userID")
	source := chi.URLParam(r, "source")

	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
			Message: "Invalid user ID",
			Detail:  err.Error(),
		})
		return
	}

	actor, _ := authz.ActorFromContext(ctx)
	b := policy.New()

	ok, err := a.Zed.CheckOne(ctx, nil, b.GlobalChronicle().CanSet_user_data_limit_User(actor))
	if err != nil || !ok {
		httpapi.Forbidden(w, err)
		return
	}

	err = a.Opts.Zed.DeleteDataGrant(ctx, database.DeleteDataGrantParams{
		UserID: userID,
		Source: source,
	})
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// GetUserGrants returns all active grants for a user.
// @Summary Get user storage grants
// @Tags Admin
// @Param userID path string true "User ID"
// @Success 200 {array} chroniclesdk.DataGrant
// @Router /api/v1/admin/users/{userID}/grants [get]
func (a *API) GetUserGrants(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userIDStr := chi.URLParam(r, "userID")

	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
			Message: "Invalid user ID",
			Detail:  err.Error(),
		})
		return
	}

	grants, err := a.Opts.Zed.GetUserDataGrants(ctx, userID)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	httpapi.Write(ctx, w, http.StatusOK, db2sdk.DataGrants(grants))
}

// AdminResyncUserRoles re-syncs a user's primary roles from Discord.
// @Summary Resync user roles from Discord
// @Tags Admin
// @Param userID path string true "User ID"
// @Success 200 {object} chroniclesdk.User
// @Router /api/v1/admin/users/{userID}/resync [post]
func (a *API) AdminResyncUserRoles(w http.ResponseWriter, r *http.Request) {
	userIDStr := chi.URLParam(r, "userID")
	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		httpapi.Write(r.Context(), w, http.StatusBadRequest, map[string]string{
			"message": "Invalid user ID",
		})
		return
	}

	// Get the user's Discord link. Accounts can also have a password link.
	link, err := a.Opts.Zed.GetUserAuthLinkByUserIDAndProvider(r.Context(), database.GetUserAuthLinkByUserIDAndProviderParams{
		UserID: userID, Provider: "discord",
	})
	if err != nil {
		httpapi.Write(r.Context(), w, http.StatusNotFound, map[string]string{
			"message": "User has no linked Discord account",
		})
		return
	}

	// Resync via bot
	if a.Opts.Bot == nil {
		httpapi.Write(r.Context(), w, http.StatusServiceUnavailable, map[string]string{
			"message": "Discord bot not configured",
		})
		return
	}

	err = a.Opts.Bot.SyncDiscordUser(r.Context(), a.Opts.Zed, link.LinkedID, userID)
	if err != nil {
		httpapi.Write(r.Context(), w, http.StatusInternalServerError, map[string]string{
			"message": "Failed to sync user roles: " + err.Error(),
		})
		return
	}

	_ = cosmetics.EnqueueUserAudit(r.Context(), a.Queues, userID)

	// Fetch updated user
	user, err := a.Opts.Zed.GetUserByID(r.Context(), userID)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	roles, err := a.Opts.Zed.UserChronicleRoles(r.Context(), userID)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	httpapi.Write(r.Context(), w, http.StatusOK, db2sdk.User(user, roles))
}

// AdminSetUserRoles sets a user's Chronicle roles directly.
// @Summary Set user roles
// @Tags Admin
// @Param userID path string true "User ID"
// @Param request body chroniclesdk.SetUserRolesRequest true "Role list"
// @Success 200 {object} chroniclesdk.User
// @Router /api/v1/admin/users/{userID}/roles [put]
func (a *API) AdminSetUserRoles(w http.ResponseWriter, r *http.Request) {
	userIDStr := chi.URLParam(r, "userID")
	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		httpapi.Write(r.Context(), w, http.StatusBadRequest, map[string]string{
			"message": "Invalid user ID",
		})
		return
	}

	var req chroniclesdk.SetUserRolesRequest
	if !httpapi.Read(r.Context(), w, r, &req) {
		return
	}

	if err := a.Opts.Zed.SetUserChronicleRoles(r.Context(), userID, req.Roles); err != nil {
		httpapi.Write(r.Context(), w, http.StatusBadRequest, map[string]string{
			"message": err.Error(),
		})
		return
	}

	_ = cosmetics.EnqueueUserAudit(r.Context(), a.Queues, userID)

	// Return updated user
	user, err := a.Opts.Zed.GetUserByID(r.Context(), userID)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	roles, err := a.Opts.Zed.UserChronicleRoles(r.Context(), userID)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	httpapi.Write(r.Context(), w, http.StatusOK, db2sdk.User(user, roles))
}

// AdminSetUserRetention sets a user's raw log retention policy.
// @Summary Set user raw log retention
// @Tags Admin
// @Param userID path string true "User ID"
// @Param request body chroniclesdk.AdminSetUserRetentionRequest true "Retention settings"
// @Success 200 {object} chroniclesdk.User
// @Router /api/v1/admin/users/{userID}/retention [put]
func (a *API) AdminSetUserRetention(w http.ResponseWriter, r *http.Request) {
	userID, err := uuid.Parse(chi.URLParam(r, "userID"))
	if err != nil {
		httpapi.Write(r.Context(), w, http.StatusBadRequest, map[string]string{
			"message": "invalid user ID",
		})
		return
	}

	var req chroniclesdk.AdminSetUserRetentionRequest
	if !httpapi.Read(r.Context(), w, r, &req) {
		return
	}

	var retentionHours pgtype.Int4
	if req.RawLogRetentionHours > 0 {
		retentionHours = pgtype.Int4{Int32: req.RawLogRetentionHours, Valid: true}
	}
	// 0 means "keep forever" → NULL in DB

	_, err = a.Opts.Zed.UpdateUserRawLogRetentionHours(r.Context(), database.UpdateUserRawLogRetentionHoursParams{
		ID:                   userID,
		RawLogRetentionHours: retentionHours,
	})
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	user, err := a.Opts.Zed.GetUserByID(r.Context(), userID)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	roles, err := a.Opts.Zed.UserChronicleRoles(r.Context(), userID)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	httpapi.Write(r.Context(), w, http.StatusOK, db2sdk.User(user, roles))
}

const (
	defaultAdminLogsLimit = 50
	maxAdminLogsLimit     = 100
)

// AdminListLogs returns all logs in the system with pagination, sorting, and filtering.
// @Summary List all logs
// @Tags Admin
// @Param limit query int false "Number of results per page (default 50, max 100)"
// @Param offset query int false "Offset for pagination"
// @Param sort_by query string false "Sort field: date, user, size, instance (default: date)"
// @Param sort_order query string false "Sort order: asc, desc (default: desc)"
// @Param user_id query string false "Filter by user ID (UUID)"
// @Param instance_name query string false "Filter by instance name"
// @Param without_instance query bool false "Filter to logs without an instance"
// @Param tenant_id query string false "Filter by tenant ID"
// @Param validity query string false "Filter by validity: all, valid, invalid"
// @Param created_from query string false "Filter to uploads on or after this UTC date (YYYY-MM-DD)"
// @Param created_to query string false "Filter to uploads through this UTC date (YYYY-MM-DD)"
// @Success 200 {object} chroniclesdk.AdminLogsResponse
// @Router /api/v1/admin/logs [get]
func (a *API) AdminListLogs(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	// Parse limit
	limit := defaultAdminLogsLimit
	if l := r.URL.Query().Get("limit"); l != "" {
		if parsed, err := strconv.Atoi(l); err == nil && parsed > 0 {
			limit = parsed
		}
	}
	if limit > maxAdminLogsLimit {
		limit = maxAdminLogsLimit
	}

	// Parse offset
	offset := 0
	if o := r.URL.Query().Get("offset"); o != "" {
		if parsed, err := strconv.Atoi(o); err == nil && parsed >= 0 {
			offset = parsed
		}
	}

	// Parse sort_by with allowlist validation
	sortBy := r.URL.Query().Get("sort_by")
	if sortBy == "" {
		sortBy = "date"
	}
	if sortBy != "date" && sortBy != "user" && sortBy != "size" && sortBy != "instance" {
		sortBy = "date"
	}

	// Parse sort_order with allowlist validation
	sortOrder := r.URL.Query().Get("sort_order")
	if sortOrder == "" {
		sortOrder = "desc"
	}
	if sortOrder != "asc" && sortOrder != "desc" {
		sortOrder = "desc"
	}

	// Parse filter parameters
	filterUserID := uuid.Nil
	if userIDStr := r.URL.Query().Get("user_id"); userIDStr != "" {
		if parsed, err := uuid.Parse(userIDStr); err == nil {
			filterUserID = parsed
		}
	}
	filterInstanceName := r.URL.Query().Get("instance_name")
	filterWithoutInstance := r.URL.Query().Get("without_instance") == "true"

	filterTenantID := uuid.Nil
	if tenantIDStr := r.URL.Query().Get("tenant_id"); tenantIDStr != "" {
		parsed, err := uuid.Parse(tenantIDStr)
		if err != nil {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid tenant ID"})
			return
		}
		filterTenantID = parsed
	}

	filterValidity := r.URL.Query().Get("validity")
	if filterValidity == "" {
		filterValidity = "all"
	}
	if filterValidity != "all" && filterValidity != "valid" && filterValidity != "invalid" {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid validity filter"})
		return
	}

	createdFrom, ok := parseAdminLogDate(r.URL.Query().Get("created_from"), false)
	if !ok {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid created_from date"})
		return
	}
	createdBefore, ok := parseAdminLogDate(r.URL.Query().Get("created_to"), true)
	if !ok {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid created_to date"})
		return
	}
	if createdFrom.Valid && createdBefore.Valid && !createdFrom.Time.Before(createdBefore.Time) {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "created_from must be on or before created_to"})
		return
	}

	countParams := database.CountAllWoWLogGroupsParams{
		FilterUserID:          filterUserID,
		FilterInstanceName:    filterInstanceName,
		FilterWithoutInstance: filterWithoutInstance,
		FilterTenantID:        filterTenantID,
		FilterValidity:        filterValidity,
		CreatedFrom:           createdFrom,
		CreatedBefore:         createdBefore,
	}
	listParams := database.ListAllWoWLogGroupsWithOwnerPaginatedParams{
		FilterUserID:          filterUserID,
		FilterInstanceName:    filterInstanceName,
		FilterWithoutInstance: filterWithoutInstance,
		FilterTenantID:        filterTenantID,
		FilterValidity:        filterValidity,
		CreatedFrom:           createdFrom,
		CreatedBefore:         createdBefore,
		SortBy:                sortBy,
		SortOrder:             sortOrder,
		LimitCount:            int32(limit + 1),
		OffsetCount:           int32(offset),
	}

	var totalCount int32
	var logs []database.ListAllWoWLogGroupsWithOwnerPaginatedRow
	group, queryCtx := errgroup.WithContext(ctx)
	group.Go(func() error {
		var err error
		totalCount, err = a.Opts.Zed.CountAllWoWLogGroups(queryCtx, countParams)
		return err
	})
	group.Go(func() error {
		var err error
		logs, err = a.Opts.Zed.ListAllWoWLogGroupsWithOwnerPaginated(queryCtx, listParams)
		return err
	})
	if err := group.Wait(); err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	// Determine hasMore
	hasMore := len(logs) > limit
	if hasMore {
		logs = logs[:limit]
	}

	resp := chroniclesdk.AdminLogsResponse{
		Logs:       make([]chroniclesdk.AdminLog, len(logs)),
		HasMore:    hasMore,
		TotalCount: int(totalCount),
	}

	for i, l := range logs {
		state := "unknown"
		if l.Processed {
			state = "processed"
		}

		if l.WoWLogGroup.InvalidatedAt.Valid {
			state = "invalid"
		}

		ownerName := ""
		if l.OwnerName.Valid {
			ownerName = l.OwnerName.String
		}

		sizeBytes := l.TotalSizeBytes

		instanceNames := adminLogStrings(l.InstanceNames)
		tenantNames := adminLogStrings(l.TenantNames)

		var format string
		if l.WoWLogGroup.Format.Valid {
			format = string(l.WoWLogGroup.Format.LogFormat)
		}
		flavors := l.WoWLogGroup.Flavor
		if flavors == nil {
			flavors = []string{}
		}

		var invalidatedAt *time.Time
		if l.WoWLogGroup.InvalidatedAt.Valid {
			invalidatedAt = &l.WoWLogGroup.InvalidatedAt.Time
		}

		resp.Logs[i] = chroniclesdk.AdminLog{
			Pinned:        l.WoWLogGroup.AdminPinned,
			ID:            l.WoWLogGroup.ID,
			OwnerID:       l.WoWLogGroup.Owner,
			OwnerName:     ownerName,
			Description:   "",
			CreatedAt:     l.WoWLogGroup.CreatedAt.Time.Format("2006-01-02T15:04:05Z"),
			State:         state,
			SizeBytes:     sizeBytes,
			InvalidatedAt: invalidatedAt,
			InvalidReason: l.WoWLogGroup.InvalidReason,
			InstanceNames: instanceNames,
			TenantNames:   tenantNames,
			Format:        format,
			Flavors:       flavors,
		}
	}

	httpapi.Write(ctx, w, http.StatusOK, resp)
}

// adminLogStrings converts a sqlc-untyped text[] aggregate into a non-nil slice.
func adminLogStrings(v interface{}) []string {
	out := []string{}
	switch vals := v.(type) {
	case []string:
		out = append(out, vals...)
	case []interface{}:
		for _, n := range vals {
			if s, ok := n.(string); ok {
				out = append(out, s)
			}
		}
	}
	return out
}

func parseAdminLogDate(raw string, endOfDay bool) (pgtype.Timestamptz, bool) {
	if raw == "" {
		return pgtype.Timestamptz{}, true
	}
	parsed, err := time.ParseInLocation(time.DateOnly, raw, time.UTC)
	if err != nil {
		return pgtype.Timestamptz{}, false
	}
	if endOfDay {
		parsed = parsed.AddDate(0, 0, 1)
	}
	return pgtype.Timestamptz{Time: parsed, Valid: true}, true
}

// AdminListLogTenants returns tenant options visible to logs administrators.
func (a *API) AdminListLogTenants(w http.ResponseWriter, r *http.Request) {
	tenants, err := a.Opts.Zed.ListTenants(r.Context())
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	resp := make([]chroniclesdk.AdminLogTenant, len(tenants))
	for i, tenant := range tenants {
		resp[i] = chroniclesdk.AdminLogTenant{ID: tenant.ID, Name: tenant.Name}
	}
	httpapi.Write(r.Context(), w, http.StatusOK, resp)
}

// AdminListInstanceNames returns all distinct instance names for filtering.
// @Summary List all instance names
// @Tags Admin
// @Success 200 {array} string
// @Router /api/v1/admin/instance-names [get]
func (a *API) AdminListInstanceNames(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	names, err := a.Opts.Zed.ListDistinctInstanceNames(ctx)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	// Ensure we return an empty array, not null
	if names == nil {
		names = []string{}
	}

	httpapi.Write(ctx, w, http.StatusOK, names)
}

// AdminListOutdatedInstances returns instances not on the current parser version.
func (a *API) AdminListOutdatedInstances(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	minParserVersion, minParserVersionNum := adminMinParserVersion(r.URL.Query().Get("parser_version"))

	nameFilter := r.URL.Query().Get("instance_name")
	var instanceName pgtype.Text
	if nameFilter != "" {
		instanceName = pgtype.Text{String: nameFilter, Valid: true}
	}

	rows, err := a.Opts.Zed.AdminListOutdatedParserVersionInstances(ctx, database.AdminListOutdatedParserVersionInstancesParams{
		MinParserVersionNum: minParserVersionNum,
		InstanceName:        instanceName,
	})
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	instances := make([]chroniclesdk.AdminOutdatedInstance, len(rows))
	for i, row := range rows {
		inst := chroniclesdk.AdminOutdatedInstance{
			ID:            row.ID,
			LogGroupID:    row.LogGroupID,
			Name:          row.Name,
			Slug:          row.HashedSlug.String,
			ParserVersion: row.ParserVersion,
			RealmName:     row.RealmName,
			UploaderName:  row.UploaderName,
			UploadedAt:    row.UploadedAt.Time,
		}
		if row.StartTime.Valid && row.EndTime.Valid {
			elapsed := row.EndTime.Time.Sub(row.StartTime.Time).Seconds()
			inst.ElapsedSeconds = &elapsed
		}
		instances[i] = inst
	}

	httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.AdminOutdatedInstancesResponse{
		Instances:  instances,
		MinVersion: minParserVersion,
	})
}

func (a *API) AdminInvalidateLogs(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	var req chroniclesdk.AdminInvalidateLogsRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	if req.Reason == "" {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalidation reason is required"})
		return
	}

	resp := chroniclesdk.AdminInvalidateLogsResponse{
		Requested: len(req.LogIDs),
		Failed:    make([]chroniclesdk.AdminBulkLogFailure, 0),
	}
	for _, logID := range req.LogIDs {
		if err := a.Chronicle.InvalidateWoWLogGroup(ctx, logID, req.Reason); err != nil {
			resp.Failed = append(resp.Failed, chroniclesdk.AdminBulkLogFailure{
				LogGroupID: logID,
				Detail:     err.Error(),
			})
			continue
		}
		resp.Invalidated++
	}

	if resp.Invalidated > 0 {
		if _, err := servicerankings.EnqueueRankingsSummaryRefreshAllTenants(ctx, database.New(a.Opts.Pool), a.Queues); err != nil {
			slog.WarnContext(ctx, "failed to enqueue rankings summary refresh after log invalidation", slog.Any("error", err))
		}
	}

	httpapi.Write(ctx, w, http.StatusOK, resp)
}

func (a *API) AdminClearLogInvalidation(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	var req chroniclesdk.AdminBulkLogRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}

	resp := chroniclesdk.AdminClearLogInvalidationResponse{
		Requested: len(req.LogIDs),
		Failed:    make([]chroniclesdk.AdminBulkLogFailure, 0),
	}
	for _, logID := range req.LogIDs {
		if err := a.Chronicle.ClearWoWLogGroupInvalidation(ctx, logID); err != nil {
			resp.Failed = append(resp.Failed, chroniclesdk.AdminBulkLogFailure{
				LogGroupID: logID,
				Detail:     err.Error(),
			})
			continue
		}
		resp.MarkedValid++
	}

	if resp.MarkedValid > 0 {
		if _, err := servicerankings.EnqueueRankingsSummaryRefreshAllTenants(ctx, database.New(a.Opts.Pool), a.Queues); err != nil {
			slog.WarnContext(ctx, "failed to enqueue rankings summary refresh after clearing log invalidation", slog.Any("error", err))
		}
	}

	httpapi.Write(ctx, w, http.StatusOK, resp)
}

func (a *API) AdminInvalidateInstance(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req chroniclesdk.AdminInvalidateInstanceRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	if req.Reason == "" {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalidation reason is required"})
		return
	}
	if err := a.Chronicle.InvalidateWoWLogInstance(ctx, req.LogGroupID, req.InstanceID, req.Reason); err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	a.enqueueRankingsSummaryRefresh(ctx, "instance invalidation")
	httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.Response{Message: "Instance invalidated"})
}

func (a *API) AdminClearInstanceInvalidation(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req chroniclesdk.AdminInstanceRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	if err := a.Chronicle.ClearWoWLogInstanceInvalidation(ctx, req.LogGroupID, req.InstanceID); err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	a.enqueueRankingsSummaryRefresh(ctx, "clearing instance invalidation")
	httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.Response{Message: "Instance marked valid"})
}

func (a *API) AdminInvalidateEncounter(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req chroniclesdk.AdminInvalidateEncounterRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	if req.Reason == "" {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalidation reason is required"})
		return
	}
	if err := a.Chronicle.InvalidateWoWLogEncounter(ctx, req.LogGroupID, req.InstanceID, req.EncounterID, req.Reason); err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	a.enqueueRankingsSummaryRefresh(ctx, "encounter invalidation")
	httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.Response{Message: "Encounter invalidated"})
}

func (a *API) AdminInvalidateEncounterPlayerPerformance(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req chroniclesdk.AdminInvalidateEncounterPlayerPerformanceRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	if req.Reason == "" {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalidation reason is required"})
		return
	}
	if err := a.Chronicle.InvalidateWoWLogEncounterPlayerPerformance(ctx, req.LogGroupID, req.InstanceID, req.RankingID, req.Reason); err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	a.enqueueRankingsSummaryRefresh(ctx, "player performance invalidation")
	httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.Response{Message: "Player performance invalidated"})
}

func (a *API) AdminClearEncounterInvalidation(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req chroniclesdk.AdminEncounterRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	if err := a.Chronicle.ClearWoWLogEncounterInvalidation(ctx, req.LogGroupID, req.InstanceID, req.EncounterID); err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	a.enqueueRankingsSummaryRefresh(ctx, "clearing encounter invalidation")
	httpapi.Write(ctx, w, http.StatusOK, chroniclesdk.Response{Message: "Encounter marked valid"})
}

func (a *API) enqueueRankingsSummaryRefresh(ctx context.Context, action string) {
	if _, err := servicerankings.EnqueueRankingsSummaryRefreshAllTenants(ctx, database.New(a.Opts.Pool), a.Queues); err != nil {
		slog.WarnContext(ctx, "failed to enqueue rankings summary refresh after "+action, slog.Any("error", err))
	}
}

func (a *API) AdminSetLogPin(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req chroniclesdk.AdminLogPinRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}
	if req.Pinned == nil || req.LogID == uuid.Nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Log ID and pinned state are required"})
		return
	}
	_, err := a.Zed.SetAdminLogPin(ctx, database.SetAdminLogPinParams{ID: req.LogID, AdminPinned: *req.Pinned})
	if errors.Is(err, pgx.ErrNoRows) {
		httpapi.Write(ctx, w, http.StatusConflict, chroniclesdk.Response{Message: "Log not found or file deletion has already started"})
		return
	}
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) AdminBulkDeleteLogs(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	var req chroniclesdk.AdminBulkLogRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}

	resp := chroniclesdk.AdminBulkDeleteResponse{
		Requested: len(req.LogIDs),
		Failed:    make([]chroniclesdk.AdminBulkLogFailure, 0),
	}

	for _, logID := range req.LogIDs {
		if err := a.Chronicle.DeleteWoWLogGroup(ctx, logID); err != nil {
			resp.Failed = append(resp.Failed, chroniclesdk.AdminBulkLogFailure{
				LogGroupID: logID,
				Detail:     err.Error(),
			})
			continue
		}
		resp.Deleted++
	}

	httpapi.Write(ctx, w, http.StatusOK, resp)
}

func (a *API) AdminBulkReparseLogs(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	var req chroniclesdk.AdminBulkLogRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}

	httpapi.Write(ctx, w, http.StatusOK, a.bulkReparseLogs(ctx, req.LogIDs))
}

// bulkReparseLogs preserves the admin bulk operation's storage and realm checks.
func (a *API) bulkReparseLogs(ctx context.Context, logIDs []uuid.UUID) chroniclesdk.AdminBulkSelectedReparseResponse {
	resp := chroniclesdk.AdminBulkSelectedReparseResponse{
		Requested: len(logIDs),
		Failed:    make([]chroniclesdk.AdminBulkLogFailure, 0),
	}

	for _, logID := range logIDs {
		files, err := a.Zed.GetWoWLogFilesByGroupID(ctx, logID)
		if err != nil {
			resp.Failed = append(resp.Failed, chroniclesdk.AdminBulkLogFailure{
				LogGroupID: logID,
				Detail:     err.Error(),
			})
			continue
		}

		storageDeleted := false
		for _, f := range files {
			if f.StorageDeletedAt.Valid {
				storageDeleted = true
				resp.Failed = append(resp.Failed, chroniclesdk.AdminBulkLogFailure{
					LogGroupID: logID,
					Detail:     "re-parse requires the log files to be present in storage",
				})
				break
			}
		}
		if storageDeleted {
			continue
		}

		var realmID uuid.UUID
		if meta, metaErr := a.Zed.GetServerUploadMetaRealmID(ctx, logID); metaErr == nil && meta.Valid {
			realmID = meta.UUID
		}

		if _, err := a.Chronicle.EnqueueReParseLog(ctx, logID, false, false, false, realmID); err != nil {
			resp.Failed = append(resp.Failed, chroniclesdk.AdminBulkLogFailure{
				LogGroupID: logID,
				Detail:     err.Error(),
			})
			continue
		}
		resp.Enqueued++
	}

	return resp
}

func (a *API) AdminBulkReparseOutdatedInstances(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	minParserVersion, minParserVersionNum := adminMinParserVersion(r.URL.Query().Get("parser_version"))

	nameFilter := r.URL.Query().Get("instance_name")
	var instanceName pgtype.Text
	if nameFilter != "" {
		instanceName = pgtype.Text{String: nameFilter, Valid: true}
	}

	rows, err := a.Opts.Zed.AdminListOutdatedParserVersionInstances(ctx, database.AdminListOutdatedParserVersionInstancesParams{
		MinParserVersionNum: minParserVersionNum,
		InstanceName:        instanceName,
	})
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	resp := chroniclesdk.AdminBulkReparseResponse{
		Matched:    len(rows),
		Enqueued:   0,
		MinVersion: minParserVersion,
		Failed:     make([]chroniclesdk.AdminBulkReparseFailure, 0),
	}

	for _, row := range rows {
		_, enqueueErr := a.enqueueReparseLogGroup(ctx, row.LogGroupID, false, false, false, reparseOverride{})
		if enqueueErr != nil {
			resp.Failed = append(resp.Failed, chroniclesdk.AdminBulkReparseFailure{
				LogGroupID: row.LogGroupID,
				Name:       row.Name,
				Detail:     enqueueErr.Error(),
			})
			continue
		}
		resp.Enqueued++
	}

	httpapi.Write(ctx, w, http.StatusAccepted, resp)
}

func siteAdsEnabled(deploymentEnabled, rootEnabled bool, tenant *database.Tenant) bool {
	if !deploymentEnabled {
		return false
	}
	if tenant != nil {
		return tenant.AdsEnabled
	}
	return rootEnabled
}

func (a *API) adsDeploymentEnabled() bool {
	return a.Opts.AdsTxtURL != nil && a.Opts.NitroPaySiteID != ""
}

func (a *API) adsEnabledForRequest(r *http.Request) bool {
	// CSP only governs the document that loads NitroPay. Avoid a site-config query
	// for API and asset requests, whose response CSP cannot enable document scripts.
	if !a.adsDeploymentEnabled() || !strings.Contains(r.Header.Get("Accept"), "text/html") {
		return false
	}

	// The access URL may itself be a subdomain of the primary domain. Match the
	// tenant middleware and treat it as the root site, not as a tenant slug.
	if a.Opts.Tenant != nil && !a.isAccessURLHost(r.Host) {
		slug := a.Opts.Tenant.ExtractSlug(r.Host)
		if slug != "" {
			tenant, ok := a.Opts.Tenant.GetTenantBySlug(slug)
			return ok && tenant.AdsEnabled
		}
	}

	config, err := a.Opts.Zed.GetSiteConfig(r.Context())
	return err == nil && config.AdsEnabled
}

func (a *API) AdminGetSiteConfig(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	config, err := a.Opts.Zed.GetSiteConfig(ctx)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	t := servicetenant.TenantFromContext(ctx)
	adsEnabled := siteAdsEnabled(a.adsDeploymentEnabled(), config.AdsEnabled, t)
	resp := chroniclesdk.SiteConfig{
		SignupsEnabled:        config.SignupsEnabled,
		ShortLinkDomain:       a.Opts.ShortLinkDomain,
		ClientUploadsDisabled: a.Opts.ClientUploadsDisabled || siteClientUploadsDisabled(config, t),
		RootUploadsDisabled:   config.RootUploadsDisabled,
		BillingEnabled:        a.Opts.BillingEnabled,
		AdsEnabled:            adsEnabled,
		DisabledAds:           []string{},
	}
	if t != nil {
		resp.DisabledAds = t.DisabledAds
	}
	if adsEnabled {
		resp.NitroPaySiteID = a.Opts.NitroPaySiteID
	}
	if t != nil {
		tenant := chroniclesdk.TenantFromDB(*t)
		resp.Tenant = &tenant
	}
	if a.Opts.Tenant != nil {
		resp.PrimaryDomain = a.Opts.Tenant.PrimaryDomain()
	}
	if a.Opts.AccessURL != nil {
		resp.AccessURL = a.Opts.AccessURL.String()
	}
	resp.ChooseURL = a.Opts.Choose.ChooseURL()
	resp.Branding = unmarshalBranding(config.Branding)
	resp.Discoverable = config.Discoverable
	resp.RootDomainDiscovery = config.RootDomainDiscovery
	resp.ForeverLandingEnabled = config.ForeverLandingEnabled
	if config.DefaultFormat.Valid {
		s := string(config.DefaultFormat.LogFormat)
		resp.DefaultFormat = &s
	}
	if len(config.AvailableFormats) > 0 {
		resp.AvailableFormats = config.AvailableFormats
	}
	if config.LandingFeaturedInstanceID.Valid {
		resp.LandingFeaturedInstanceID = config.LandingFeaturedInstanceID.UUID.String()
	}

	// The zug-zug sync card requires both tenant opt-in and a configured
	// deployment provider. Photo proof uses the tenant config directly.
	if t != nil {
		if el := chroniclesdk.ParseExternalLinking(t.ExternalLinking); el != nil {
			if method := el.Methods["zug-zug"]; method.Enabled {
				if pub := a.Opts.ExternalVerification.Public(); pub != nil && pub.Type == "zug-zug" {
					pub.Callout = method.Callout
					resp.ExternalVerification = pub
				}
			}
		}
	}

	// Resolve the tenant's default dataset flavor so the frontend can
	// derive per-flavor settings (e.g. talent calculator max level,
	// gear-weight presets).
	resp.DatasetFlavor = a.resolvedSiteFlavor(ctx).Strings()

	w.Header().Set("Cache-Control", "private, max-age=300") // 5 min; varies per tenant
	httpapi.Write(ctx, w, http.StatusOK, resp)
}

func (a *API) AdminUpdateSiteConfig(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req chroniclesdk.UpdateSiteConfigRequest
	if !httpapi.Read(ctx, w, r, &req) {
		return
	}

	var params database.UpdateSiteConfigParams
	if req.SignupsEnabled != nil {
		params.SignupsEnabled = pgtype.Bool{Bool: *req.SignupsEnabled, Valid: true}
	}
	if req.AdsEnabled != nil {
		params.AdsEnabled = pgtype.Bool{Bool: *req.AdsEnabled, Valid: true}
	}
	if req.Branding != nil {
		b, _ := json.Marshal(req.Branding)
		params.Branding = b
	}
	if req.Discoverable != nil {
		params.Discoverable = pgtype.Bool{Bool: *req.Discoverable, Valid: true}
	}
	if req.RootDomainDiscovery != nil {
		params.RootDomainDiscovery = pgtype.Bool{Bool: *req.RootDomainDiscovery, Valid: true}
	}
	if req.RootUploadsDisabled != nil {
		params.RootUploadsDisabled = pgtype.Bool{Bool: *req.RootUploadsDisabled, Valid: true}
	}
	if req.DefaultFormat != nil {
		params.DefaultFormat = database.NullLogFormat{LogFormat: database.LogFormat(*req.DefaultFormat), Valid: true}
	}
	if req.AvailableFormats != nil {
		params.AvailableFormats = req.AvailableFormats
	}
	if req.DisableClientUpload != nil {
		params.ClientUploadsDisabled = pgtype.Bool{Bool: *req.DisableClientUpload, Valid: true}
	}
	if req.ForeverLandingEnabled != nil {
		params.ForeverLandingEnabled = pgtype.Bool{Bool: *req.ForeverLandingEnabled, Valid: true}
	}
	var featured uuid.NullUUID
	if req.LandingFeaturedInstanceID != nil && *req.LandingFeaturedInstanceID != "" {
		id, err := uuid.Parse(*req.LandingFeaturedInstanceID)
		if err != nil {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "landing_featured_instance_id must be an instance UUID"})
			return
		}
		inst, err := a.Opts.Zed.InstanceWithUnlisted(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Featured instance not found"})
			return
		}
		if err != nil {
			httpapi.InternalServerError(w, err)
			return
		}
		if inst.Unlisted {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Featured instance must be public, not unlisted"})
			return
		}
		featured = uuid.NullUUID{UUID: id, Valid: true}
	}
	t := servicetenant.TenantFromContext(ctx)

	config, err := a.Opts.Zed.UpdateSiteConfig(ctx, params)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	if req.LandingFeaturedInstanceID != nil {
		config, err = a.Opts.Zed.UpdateSiteConfigLandingFeaturedInstance(ctx, featured)
		if err != nil {
			httpapi.InternalServerError(w, err)
			return
		}
		a.landing.invalidate()
	}
	adsEnabled := siteAdsEnabled(a.adsDeploymentEnabled(), config.AdsEnabled, t)
	resp := chroniclesdk.SiteConfig{
		SignupsEnabled:        config.SignupsEnabled,
		ShortLinkDomain:       a.Opts.ShortLinkDomain,
		ClientUploadsDisabled: a.Opts.ClientUploadsDisabled || siteClientUploadsDisabled(config, t),
		RootUploadsDisabled:   config.RootUploadsDisabled,
		BillingEnabled:        a.Opts.BillingEnabled,
		AdsEnabled:            adsEnabled,
		DisabledAds:           []string{},
		Branding:              unmarshalBranding(config.Branding),
		Discoverable:          config.Discoverable,
		RootDomainDiscovery:   config.RootDomainDiscovery,
		ForeverLandingEnabled: config.ForeverLandingEnabled,
	}
	if config.LandingFeaturedInstanceID.Valid {
		resp.LandingFeaturedInstanceID = config.LandingFeaturedInstanceID.UUID.String()
	}
	if t != nil {
		resp.DisabledAds = t.DisabledAds
	}
	if adsEnabled {
		resp.NitroPaySiteID = a.Opts.NitroPaySiteID
	}
	httpapi.Write(ctx, w, http.StatusOK, resp)
}

// unmarshalBranding converts raw JSONB bytes into a Branding pointer.
func unmarshalBranding(data []byte) *chroniclesdk.Branding {
	if len(data) == 0 {
		return nil
	}
	var b chroniclesdk.Branding
	if err := json.Unmarshal(data, &b); err != nil {
		return nil
	}
	return &b
}
