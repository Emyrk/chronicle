package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/stretchr/testify/require"
)

// The top raids list holds nothing per-user, so a CDN may share it.
func TestTopRaidsIsCDNCacheable(t *testing.T) {
	t.Parallel()

	store, _ := dbtestutil.NewDB(t)
	ctx := testutil.Context(t, testutil.WaitShort)
	handlerAPI := &API{AppContext: ctx, Opts: &Options{Zed: authz.NewDatabaseOnly(testutil.Logger(t), store), Logger: testutil.Logger(t)}}

	recorder := httptest.NewRecorder()
	request := httptest.NewRequestWithContext(ctx, http.MethodGet, "/api/v1/raidlogs/top?days=30", nil)
	handlerAPI.TopRaids(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	require.JSONEq(t, `{"instances": [], "has_more": false}`, recorder.Body.String())
	require.Equal(t, "public, max-age=60", recorder.Header().Get("Cache-Control"))
	require.Contains(t, recorder.Header().Get("Cloudflare-CDN-Cache-Control"), "public, max-age=")
	require.Equal(t, "leaderboards", recorder.Header().Get("Cache-Tag"))
}
