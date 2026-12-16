package api

import (
	"errors"
	"fmt"
	"mime"
	"net/http"
	"path"
	"strconv"
	"time"

	"github.com/Emyrk/chronicle/api/chronauth"
	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/db2sdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/api/httpmw"
	"github.com/Emyrk/chronicle/chronicle"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/authz/policy"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/slice"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

func (api *API) WoWLogGroups(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	uc := chronauth.MustAuthenticatedClaims(ctx)

	var createdAfter, createdBefore pgtype.Timestamptz
	if v := r.URL.Query().Get("start"); v != "" {
		t, err := time.Parse(time.RFC3339, v)
		if err != nil {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
				Message: "Invalid start parameter, expected RFC3339 timestamp",
			})
			return
		}
		createdAfter = pgtype.Timestamptz{Time: t, Valid: true}
	}
	if v := r.URL.Query().Get("end"); v != "" {
		t, err := time.Parse(time.RFC3339, v)
		if err != nil {
			httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
				Message: "Invalid end parameter, expected RFC3339 timestamp",
			})
			return
		}
		createdBefore = pgtype.Timestamptz{Time: t, Valid: true}
	}

	// By default, the realm/server/tenant fields on each parsed instance are
	// scoped by the requesting subdomain's tenant RLS — a log whose realm
	// belongs to a different tenant than the one being browsed comes back
	// with those fields blank. all_tenants=true (used by the account storage
	// page, which always lists every log the user owns regardless of which
	// tenant they're currently on) bypasses that RLS for this lookup only;
	// the query is still scoped to the caller's own logs via Owner below.
	if r.URL.Query().Get("all_tenants") == "true" {
		ctx = servicetenant.AdminBypass(ctx)
	}

	groups, err := api.Opts.Zed.GetWoWLogGroupsByOwner(ctx, database.GetWoWLogGroupsByOwnerParams{
		Owner:         uc.Subject,
		CreatedAfter:  createdAfter,
		CreatedBefore: createdBefore,
	})
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{
				Message: "Internal server error",
				Detail:  err.Error(),
			},
			Status:  http.StatusInternalServerError,
			Wrapped: err,
		})
		return
	}

	httpapi.Write(ctx, w, http.StatusOK, slice.List(groups, db2sdk.WoWLogGroupRow))
}

func (api *API) WoWLogGroupByFile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	fileHash := chi.URLParam(r, "file-hash")

	// Look up the log file by hash to get the log group ID
	file, err := api.Opts.Zed.GetFileByHash(ctx, fileHash)
	if err != nil {
		httpapi.Write(ctx, w, http.StatusNotFound, chroniclesdk.Response{
			Message: "Log file not found",
			Detail:  err.Error(),
		})
		return
	}

	logID := file.WowLogID
	resp, err := api.Chronicle.WoWLogGroup(ctx, logID)
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{
				Message: "Internal server error",
				Detail:  err.Error(),
			},
			Status:  http.StatusInternalServerError,
			Wrapped: err,
		})
		return
	}
	httpapi.Write(ctx, w, http.StatusOK, resp)
}

func (api *API) WoWLogGroup(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	logID := httpmw.LogID(ctx)
	resp, err := api.Chronicle.WoWLogGroup(ctx, logID)
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{
				Message: "Internal server error",
				Detail:  err.Error(),
			},
			Status:  http.StatusInternalServerError,
			Wrapped: err,
		})
		return
	}

	httpapi.Write(ctx, w, http.StatusOK, resp)
}

func (api *API) WoWLogDeleteGroup(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	logID := httpmw.LogID(ctx)
	actor, _ := authz.ActorFromContext(ctx)

	ok, err := api.Zed.CheckOne(ctx, nil, policy.New().Raid_log(logID).CanDelete_User(actor))
	if err != nil || !ok {
		httpapi.Forbidden(w, err)
		return
	}

	err = api.Chronicle.DeleteWoWLogGroup(ctx, logID)
	if errors.Is(err, chronicle.ErrAdminPinned) {
		httpapi.Write(ctx, w, http.StatusConflict, chroniclesdk.Response{Message: chronicle.ErrAdminPinned.Error()})
		return
	}
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{
				Message: "Failed to delete log group",
				Detail:  err.Error(),
			},
			Status: http.StatusInternalServerError,
		})
		return
	}
	httpapi.Write(ctx, w, http.StatusNoContent, nil)
}

func (api *API) WoWLogDeleteInstance(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	logID := httpmw.LogID(ctx)
	instanceID, err := uuid.Parse(chi.URLParam(r, "instance_id"))
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
			Message: "Invalid instance ID",
			Detail:  err.Error(),
		})
		return
	}
	actor, _ := authz.ActorFromContext(ctx)

	ok, err := api.Zed.CheckOne(ctx, nil, policy.New().Raid_log(logID).CanDelete_User(actor))
	if err != nil || !ok {
		httpapi.Forbidden(w, err)
		return
	}

	err = api.Chronicle.DeleteWoWLogInstance(ctx, logID, instanceID)
	if errors.Is(err, chronicle.ErrAdminPinned) {
		httpapi.Write(ctx, w, http.StatusConflict, chroniclesdk.Response{Message: chronicle.ErrAdminPinned.Error()})
		return
	}
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{
				Message: "Failed to delete instance",
				Detail:  err.Error(),
			},
			Status: http.StatusInternalServerError,
		})
		return
	}

	httpapi.Write(ctx, w, http.StatusNoContent, nil)
}

func (api *API) WoWLogArtifactDownload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	logID := httpmw.LogID(ctx)
	artifactID, err := uuid.Parse(chi.URLParam(r, "artifactID"))
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid artifact ID"})
		return
	}

	artifact, err := api.Opts.Zed.GetLogGroupArtifact(ctx, database.GetLogGroupArtifactParams{
		LogGroupID: logID,
		ID:         artifactID,
	})
	if err != nil {
		httpapi.Write(ctx, w, http.StatusNotFound, chroniclesdk.Response{Message: "Artifact not found"})
		return
	}

	actor, _ := authz.ActorFromContext(ctx)
	ok, err := api.Zed.CheckOne(ctx, nil, policy.New().Raid_log(logID).CanView_User(actor))
	if !ok || err != nil {
		httpapi.Forbidden(w, err)
		return
	}
	canDownloadRawLogs, permissionErr := api.Zed.CheckOne(ctx, nil, policy.New().GlobalChronicle().CanDownload_raw_logs_User(actor))
	if permissionErr != nil {
		httpapi.InternalServerError(w, permissionErr)
		return
	}
	if !canDownloadRawLogs {
		httpapi.Write(ctx, w, http.StatusForbidden, chroniclesdk.Response{Message: "Raw log downloads require Chronicle Revered."})
		return
	}
	if artifact.StorageDeletedAt.Valid {
		httpapi.Write(ctx, w, http.StatusGone, chroniclesdk.Response{Message: "Artifact has been deleted from storage"})
		return
	}

	contents, err := api.Opts.Storage.DownloadFile(ctx, chronicle.BucketRaidLogs, artifact.ObjectKey)
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{Message: "Failed to download artifact from storage", Detail: err.Error()},
			Status:   http.StatusInternalServerError,
			Wrapped:  err,
		})
		return
	}

	filename := fmt.Sprintf("%s-%s", artifact.Kind, artifact.ID.String())
	if artifact.OriginalFilename.Valid {
		if base := path.Base(artifact.OriginalFilename.String); base != "." && base != "/" && base != "" {
			filename = base
		}
	}
	contentType := artifact.MimeType
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
	w.Header().Set("Content-Length", strconv.Itoa(len(contents)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(contents)
}

func (api *API) WoWLogGroupDownload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	logID := httpmw.LogID(ctx)
	actor, _ := authz.ActorFromContext(ctx)

	canAdminLogs, err := api.Zed.CheckOne(ctx, nil, policy.New().GlobalChronicle().CanAdmin_logs_User(actor))
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}
	if !canAdminLogs {
		httpapi.Forbidden(w, nil)
		return
	}

	files, err := api.Opts.Zed.GetWoWLogFilesByGroupID(ctx, logID)
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{Message: "Failed to load log files", Detail: err.Error()},
			Status:   http.StatusInternalServerError,
			Wrapped:  err,
		})
		return
	}
	if len(files) == 0 {
		httpapi.Write(ctx, w, http.StatusNotFound, chroniclesdk.Response{Message: "Log has no files to download"})
		return
	}
	if len(files) > 1 {
		httpapi.Write(ctx, w, http.StatusConflict, chroniclesdk.Response{
			Message: "Log has more than one file",
			Detail:  fmt.Sprintf("Found %d files; download them individually from the log detail page.", len(files)),
		})
		return
	}

	http.Redirect(w, r, fmt.Sprintf("/api/v1/raidlogs/logs/%s/files/%s/download", logID, files[0].ID), http.StatusTemporaryRedirect)
}

func (api *API) WoWLogFileDownload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	fileID, err := uuid.Parse(chi.URLParam(r, "fileID"))
	if err != nil {
		httpapi.Write(ctx, w, http.StatusBadRequest, chroniclesdk.Response{
			Message: "Invalid file ID",
		})
		return
	}

	// Get file metadata first to find the log group
	file, err := api.Opts.Zed.GetLogFile(ctx, fileID)
	if err != nil {
		httpapi.Write(ctx, w, http.StatusNotFound, chroniclesdk.Response{
			Message: "File not found",
		})
		return
	}

	actor, _ := authz.ActorFromContext(ctx)
	// Check if user can view the raid log this file belongs to
	ok, err := api.Zed.CheckOne(ctx, nil, policy.New().Raid_log(file.WowLogID).CanView_User(actor))
	if !ok || err != nil {
		httpapi.Forbidden(w, err)
		return
	}

	canDownloadRawLogs, permissionErr := api.Zed.CheckOne(ctx, nil, policy.New().GlobalChronicle().CanDownload_raw_logs_User(actor))
	if permissionErr != nil {
		httpapi.InternalServerError(w, permissionErr)
		return
	}
	if !canDownloadRawLogs {
		httpapi.Write(ctx, w, http.StatusForbidden, chroniclesdk.Response{Message: "Raw log downloads require Chronicle Revered."})
		return
	}

	// Check if file is deleted from storage
	if file.StorageDeletedAt.Valid {
		httpapi.Write(ctx, w, http.StatusGone, chroniclesdk.Response{
			Message: "File has been deleted from storage",
		})
		return
	}

	// Download the base object plus finalized append parts as one logical file.
	contents, isGzip, err := api.Chronicle.DownloadLogicalLogFile(ctx, file)
	if err != nil {
		httpapi.HandleResponseError(ctx, w, err, httpapi.APIError{
			Response: chroniclesdk.Response{
				Message: "Failed to download file from storage",
				Detail:  err.Error(),
			},
			Status:  http.StatusInternalServerError,
			Wrapped: err,
		})
		return
	}

	// Set headers for file download - serve as-is (compressed if stored compressed)
	if isGzip {
		w.Header().Set("Content-Type", "application/gzip")
		w.Header().Set("Content-Disposition",
			fmt.Sprintf("attachment; filename=\"combatlog-%s.txt.gz\"", file.ID.String()))
	} else {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Content-Disposition",
			fmt.Sprintf("attachment; filename=\"combatlog-%s.txt\"", file.ID.String()))
	}
	w.Header().Set("Content-Length", strconv.Itoa(len(contents)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(contents)
}
