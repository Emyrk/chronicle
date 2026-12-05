package servicewowdb

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/services/servicedataset"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/wowspec"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestSpecInferenceTriggersHTTP(t *testing.T) {
	t.Parallel()
	id := uuid.MustParse("88888888-1111-2222-3333-444444444444")
	data := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{2: {Tabs: []talents.TalentTabData{
		{Name: "Holy", OrderIndex: 0, Talents: []talents.TalentEntry{{Name: "Beacon", TierID: 10, TabIndex: 7, SpellRanks: []int32{53564, 53563}}}},
		{Name: "Protection", OrderIndex: 1}, {Name: "Retribution", OrderIndex: 2},
	}}}}
	data.SpellRankChains = []talents.SpellRankChain{
		{SpellID: 53563, FirstSpell: 53563, Rank: 1},
		{SpellID: 99999, FirstSpell: 53563, PrevSpell: 53563, Rank: 2},
	}
	require.Len(t, wowspec.CapstoneCatalog(data), 3)
	for _, tc := range []struct {
		name, query string
		data        *talents.TalentTreeData
		err         error
		status      int
	}{
		{"catalog", "?dataset_id=" + id.String(), data, nil, http.StatusOK},
		{"default dataset", "", data, nil, http.StatusOK},
		{"empty", "?dataset_id=" + id.String(), nil, nil, http.StatusOK},
		{"missing", "?dataset_id=" + id.String(), nil, talents.ErrNoTalentData, http.StatusNotFound},
		{"failed", "?dataset_id=" + id.String(), nil, errors.New("fetch failed"), http.StatusInternalServerError},
		{"invalid", "?dataset_id=invalid", nil, nil, http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			called := false
			expectedID := id
			if tc.query == "" {
				expectedID = servicedataset.DefaultDatasetID
			}
			handler := specInferenceTriggersHandler(func(_ context.Context, gotID uuid.UUID) (*talents.TalentTreeData, error) {
				called = true
				require.Equal(t, expectedID, gotID)
				return tc.data, tc.err
			})
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/spec-inference-triggers"+tc.query, nil))
			require.Equal(t, tc.status, res.Code)
			require.Equal(t, tc.status != http.StatusBadRequest, called)
			if called {
				require.Equal(t, expectedID.String(), res.Header().Get(httpapi.DatasetHeader))
			}
			if tc.status == http.StatusOK {
				var body chroniclesdk.SpecInferenceTriggersResponse
				require.NoError(t, json.Unmarshal(res.Body.Bytes(), &body))
				require.Equal(t, expectedID, body.DatasetID)
				require.NotNil(t, body.Triggers)
				catalog := wowspec.CapstoneCatalog(tc.data)
				require.Len(t, body.Triggers, len(catalog))
				for i, cap := range catalog {
					require.Equal(t, cap.SpellID, body.Triggers[i].SpellID)
					require.Equal(t, cap.Spec, body.Triggers[i].Spec)
					require.Equal(t, cap.TalentName, body.Triggers[i].TalentName)
				}
				require.Equal(t, talentTreesCacheControl, res.Header().Get("Cache-Control"))
			} else {
				require.Empty(t, res.Header().Get("Cache-Control"))
			}
		})
	}
}

func TestSpecInferenceTriggersRouteAndTenantScope(t *testing.T) {
	t.Parallel()
	s := &Service{router: chi.NewRouter()}
	s.setupRoutes()
	invalid := httptest.NewRecorder()
	s.ServeHTTP(invalid, httptest.NewRequest(http.MethodGet, "/spec-inference-triggers?dataset_id=bad", nil))
	require.Equal(t, http.StatusBadRequest, invalid.Code, "route is public and validates before loading data")
	tenantID := uuid.MustParse("88888888-1111-2222-3333-444444444444")
	explicitID := uuid.MustParse("99999999-1111-2222-3333-444444444444")
	for _, query := range []string{"", "?dataset_id=" + explicitID.String()} {
		expected := tenantID
		if query != "" {
			expected = explicitID
		}
		handler := specInferenceTriggersHandler(func(_ context.Context, id uuid.UUID) (*talents.TalentTreeData, error) {
			require.Equal(t, expected, id)
			return nil, nil
		})
		req := httptest.NewRequest(http.MethodGet, "/spec-inference-triggers"+query, nil)
		req = req.WithContext(servicetenant.WithTenant(req.Context(), database.Tenant{DefaultDatasetID: uuid.NullUUID{UUID: tenantID, Valid: true}}))
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		require.Equal(t, http.StatusOK, res.Code)
		require.Equal(t, expected.String(), res.Header().Get(httpapi.DatasetHeader))
	}
}
