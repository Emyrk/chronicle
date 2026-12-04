package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Emyrk/chronicle/api/chronauth"
	"github.com/Emyrk/chronicle/api/chronauth/claims"
	"github.com/Emyrk/chronicle/database/authz/policy"
	"github.com/Emyrk/chronicle/internal/services/serviceauthz"
	"github.com/Emyrk/chronicle/internal/services/testservices"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestArmoryLootHistoryAnonymous(t *testing.T) {
	t.Parallel()
	// Anonymous requests must be rejected before any database or permission lookup.
	api := &API{}
	rec := httptest.NewRecorder()
	api.GetArmoryPlayerLootHistory(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	require.Equal(t, http.StatusForbidden, rec.Code)
}

func TestArmoryLootHistoryPermissions(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	broker := testservices.Authz(t)
	t.Cleanup(func() { require.NoError(t, broker.Close(context.Background())) })
	zed := serviceauthz.Authz(broker)
	api := &API{Zed: zed, Opts: &Options{Zed: zed}}
	free, honored, revered, exalted := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	p := policy.New()
	p.GlobalChronicle().Honored(p.User(honored)).Revered(p.User(revered)).Exalted(p.User(exalted))
	_, err := zed.Write(ctx, *p.Txn())
	require.NoError(t, err)
	router := chi.NewRouter()
	router.Get("/armory/{realm}/{player}/loot/history", api.GetArmoryPlayerLootHistory)
	for _, tc := range []struct {
		name   string
		user   uuid.UUID
		status int
	}{
		{"free", free, http.StatusForbidden}, {"honored", honored, http.StatusForbidden},
		{"revered", revered, http.StatusNotFound}, {"exalted", exalted, http.StatusNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			// Start the request timeout after the parallel subtest resumes, not during setup.
			ctx := testutil.Context(t, testutil.WaitLong)
			// An eligible viewer reaches character lookup; the character deliberately does not exist.
			req := httptest.NewRequest(http.MethodGet, "/armory/"+uuid.NewString()+"/42/loot/history", nil)
			req = req.WithContext(chronauth.WithClaims(ctx, &claims.Claims{Subject: tc.user}))
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			if tc.status == http.StatusForbidden {
				require.Contains(t, rec.Body.String(), "Revered")
			}
		})
	}
}
