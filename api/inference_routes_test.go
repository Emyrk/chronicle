package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Emyrk/chronicle/internal/services/serviceinference"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"
)

func TestLocalMCPRoutesWithoutInferencePermission(t *testing.T) {
	t.Parallel()
	for _, signedIn := range []bool{false, true} {
		t.Run(map[bool]string{false: "anonymous", true: "signed in"}[signedIn], func(t *testing.T) {
			t.Parallel()
			authenticate := func(next http.Handler) http.Handler {
				return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					if !signedIn {
						w.WriteHeader(http.StatusUnauthorized)
						return
					}
					next.ServeHTTP(w, r)
				})
			}
			denyInference := func(http.Handler) http.Handler {
				return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusForbidden) })
			}
			r := chi.NewRouter()
			mountInferenceRoutes(r, &serviceinference.Service{}, authenticate, denyInference)
			for _, path := range []string{"/client-tools", "/client-tools/context", "/client-tools/skills", "/client-tools/skills/chronicle-concepts", "/runs", "/runs/run-1/client-tools/call-1", "/connections", "/client-tools-other"} {
				rec := httptest.NewRecorder()
				r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/inference"+path, nil))
				expected := http.StatusUnauthorized
				if signedIn {
					expected = http.StatusForbidden
					if path == "/client-tools" || path == "/client-tools/context" || path == "/client-tools/skills" || path == "/client-tools/skills/chronicle-concepts" {
						expected = http.StatusOK
					}
				}
				require.Equal(t, expected, rec.Code, path)
			}
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/inference/client-tools/validate", nil))
			expected := http.StatusUnauthorized
			if signedIn {
				expected = http.StatusBadRequest
			}
			require.Equal(t, expected, rec.Code)
		})
	}
}
