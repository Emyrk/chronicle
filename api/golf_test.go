package api

import (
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
	"github.com/gorilla/sessions"
	"github.com/stretchr/testify/require"
)

func TestGolfExperimentAccess(t *testing.T) {
	t.Parallel()
	zed := serviceauthz.Authz(testservices.Authz(t))
	api := &API{Auth: &chronauth.Service{Store: sessions.NewCookieStore(nil)}, Zed: zed}
	r := chi.NewRouter()
	api.mountGolfExperiment(r, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})

	for _, tc := range []struct {
		role   string
		status int
	}{
		{"anonymous", http.StatusUnauthorized},
		{"player", http.StatusForbidden},
		{"admin", http.StatusNoContent},
	} {
		t.Run(tc.role, func(t *testing.T) {
			t.Parallel()
			ctx := testutil.Context(t, testutil.WaitLong)
			if tc.role != "anonymous" {
				id := uuid.New()
				ctx = chronauth.WithClaims(ctx, &claims.Claims{Subject: id})
				if tc.role == "admin" {
					p := policy.New()
					p.GlobalChronicle().Admin(p.User(id))
					_, err := zed.Write(ctx, *p.Txn())
					require.NoError(t, err)
				}
			}
			for _, path := range []string{"/golf-experiment", "/golf-experiment/?edit=1", "/golf-experiment?practice=1"} {
				rec := httptest.NewRecorder()
				r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil).WithContext(ctx))
				require.Equal(t, tc.status, rec.Code, path)
				require.Contains(t, rec.Header().Get("Cache-Control"), "no-store")
			}
		})
	}
}
