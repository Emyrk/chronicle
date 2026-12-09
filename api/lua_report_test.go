package api

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Emyrk/chronicle/api/chronauth"
	"github.com/Emyrk/chronicle/api/chronauth/claims"
	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/database/storage"
	"github.com/Emyrk/chronicle/internal/services/serviceauthz"
	"github.com/Emyrk/chronicle/internal/services/testservices"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func TestLuaReportPackage(t *testing.T) {
	t.Parallel()
	manifest := strings.Replace(luaTestManifest, `"kind":"panel"`, `"kind":"report"`, 1)
	for _, tc := range []struct {
		name, extra string
		valid       bool
	}{
		{"SharedManifest", "", true},
		{"NoFilters", `,"filter_mode":"none"`, true},
		{"Prefilter", `,"filter_mode":"prefilter"`, false},
		{"ManualFilter", `,"filter_mode":"manual"`, false},
		{"ReplayFull", `,"replay":"full"`, false},
		{"ReplayIncremental", `,"replay":"incremental"`, false},
		{"ReplayDebounce", `,"replay":"incremental","replay_debounce_ms":10`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			m := strings.TrimSuffix(manifest, "}") + tc.extra + "}"
			_, err := canonicalLuaZIP(bytes.NewReader(luaTestTar(t, luaTestEntry("main.lua", "return {}"), luaTestEntry("project.json", m))), "report", "Example", "example")
			if tc.valid {
				require.NoError(t, err)
			} else {
				require.Error(t, err)
			}
		})
	}
	t.Run("MainEntrypoint", func(t *testing.T) {
		t.Parallel()
		m := strings.Replace(manifest, "main.lua", "other.lua", 1)
		_, err := canonicalLuaZIP(bytes.NewReader(luaTestTar(t, luaTestEntry("other.lua", "return {}"), luaTestEntry("project.json", m))), "report", "Example", "example")
		require.Error(t, err)
	})
}

func TestLuaReportDatabaseLifecycle(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	db, _ := dbtestutil.NewDB(t)
	owner := uuid.New()
	_, err := db.InsertUser(ctx, database.InsertUserParams{ID: owner, Username: owner.String()})
	require.NoError(t, err)
	project, err := db.CreateLuaProject(ctx, database.CreateLuaProjectParams{OwnerID: owner, Kind: "report", Name: "Example", Slug: "example"})
	require.NoError(t, err)
	saved, err := db.SetLuaProjectDraft(ctx, database.SetLuaProjectDraftParams{ID: project.ID, Hash: pgtype.Text{String: strings.Repeat("a", 64), Valid: true}, ExpectedRevision: project.Revision})
	require.NoError(t, err)
	release, err := db.CreateLuaProjectRelease(ctx, database.CreateLuaProjectReleaseParams{ID: project.ID, Tag: "v1", ExpectedRevision: saved.Revision})
	require.NoError(t, err)
	require.Equal(t, saved.DraftHash, release.Hash)
	_, err = db.CreateLuaProjectRelease(ctx, database.CreateLuaProjectReleaseParams{ID: project.ID, Tag: "stale", ExpectedRevision: saved.Revision})
	require.ErrorIs(t, err, pgx.ErrNoRows)
	_, err = db.CreateLuaProject(ctx, database.CreateLuaProjectParams{OwnerID: owner, Kind: "unknown", Name: "Invalid", Slug: "invalid"})
	require.Error(t, err, "NOT VALID still enforces new writes")
}

func TestLuaReportHTTPLifecycle(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	zed := serviceauthz.Authz(testservices.Authz(t))
	owner := uuid.New()
	_, err := zed.InsertUser(ctx, database.InsertUserParams{ID: owner, Username: owner.String()})
	require.NoError(t, err)
	require.NoError(t, zed.SetUserChronicleRoles(ctx, owner, []string{"technical_admin"}))
	objects, err := storage.NewLocalStorageAt(t.TempDir())
	require.NoError(t, err)
	_, err = objects.CreateBucket(ctx, luaProjectBucket, storage.BucketOptions{Public: false})
	require.NoError(t, err)
	api := &API{Opts: &Options{Zed: zed, Storage: objects, Logger: slog.Default()}}
	router := chi.NewRouter()
	router.Put("/author", api.ClaimModuleAuthor)
	router.Post("/projects", api.CreateLuaProject)
	router.Put("/projects/{projectID}/draft", api.PutLuaProjectDraft)
	router.Post("/projects/{projectID}/releases", api.CreateLuaProjectRelease)
	call := func(method, path, body, contentType string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body)).WithContext(authz.AsUser(chronauth.WithClaims(ctx, &claims.Claims{Subject: owner}), owner))
		req.Header.Set("Content-Type", contentType)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	require.Equal(t, http.StatusCreated, call(http.MethodPut, "/author", `{"name":"reporter"}`, "application/json").Code)
	rec := call(http.MethodPost, "/projects", `{"kind":"report","name":"Example","slug":"example"}`, "application/json")
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var project chroniclesdk.LuaProject
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.Equal(t, "report", project.Kind)
	manifest := strings.Replace(luaTestManifest, `"kind":"panel"`, `"kind":"report"`, 1)
	archive := luaTestTar(t, luaTestEntry("main.lua", "return {}"), luaTestEntry("project.json", manifest))
	path := "/projects/" + project.ID.String()
	rec = call(http.MethodPut, path+"/draft?expected_revision=1", string(archive), "application/x-tar")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.NotNil(t, project.Main)
	require.Equal(t, "report", project.Kind)
	draft, err := zed.GetLuaProjectDraftPackage(ctx, project.ID)
	require.NoError(t, err)
	require.Equal(t, "application/zip", draft.MimeType)
	rec = call(http.MethodPost, path+"/releases", `{"tag":"v1","expected_revision":2}`, "application/json")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &project))
	require.Len(t, project.Releases, 1)
	require.Equal(t, project.Main.SHA256, project.Releases[0].SHA256)
	require.True(t, project.Releases[0].Available)
}
