package api

import (
	"context"
	"errors"
	"github.com/Emyrk/chronicle/api/chronauth"
	"github.com/Emyrk/chronicle/api/chronauth/claims"
	"github.com/Emyrk/chronicle/database/authz/policy"
	"github.com/Emyrk/chronicle/internal/services/serviceauthz"
	"github.com/Emyrk/chronicle/internal/services/servicedbstore"
	"github.com/Emyrk/chronicle/internal/services/testservices"
	"github.com/prometheus/client_golang/prometheus"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/internal/services/serviceinstancesearch"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestCollectSearchLogIDs(t *testing.T) {
	t.Parallel()
	for _, failure := range []string{"", "search", "lookup"} {
		t.Run("failure="+failure, func(t *testing.T) {
			t.Parallel()
			ctx := testutil.Context(t, testutil.WaitShort)
			first, second, third := uuid.New(), uuid.New(), uuid.New()
			uploadA, uploadB := uuid.New(), uuid.New()
			cursor := &chroniclesdk.InstanceSearchCursor{ID: second}
			where := &chroniclesdk.InstanceSearchNode{Field: "instance.name", Op: "=", Value: "Molten Core"}
			q := chroniclesdk.InstanceSearchQuery{Where: where, Limit: 1, Cursor: cursor}
			calls := 0
			expectedErr := errors.New("collection failed")
			ids, result := collectSearchLogIDs(ctx, q,
				func(gotCtx context.Context, got chroniclesdk.InstanceSearchQuery) (chroniclesdk.InstanceSearchResponse, serviceinstancesearch.Result) {
					require.Equal(t, ctx, gotCtx)
					require.Equal(t, where, got.Where)
					require.Equal(t, 100, got.Limit)
					calls++
					if calls == 1 {
						require.Nil(t, got.Cursor)
						return chroniclesdk.InstanceSearchResponse{Results: []chroniclesdk.InstanceSearchResult{{ID: first}, {ID: second}}, Next: cursor}, serviceinstancesearch.Result{}
					}
					require.Equal(t, 2, calls)
					require.Equal(t, cursor, got.Cursor)
					if failure == "search" {
						return chroniclesdk.InstanceSearchResponse{}, serviceinstancesearch.Result{Err: expectedErr}
					}
					return chroniclesdk.InstanceSearchResponse{Results: []chroniclesdk.InstanceSearchResult{{ID: third}}}, serviceinstancesearch.Result{}
				},
				func(_ context.Context, id uuid.UUID) (uuid.UUID, error) {
					if id == third {
						if failure == "lookup" {
							return uuid.Nil, expectedErr
						}
						return uploadB, nil
					}
					return uploadA, nil
				})
			require.Equal(t, 2, calls)
			if failure != "" {
				require.ErrorIs(t, result.Err, expectedErr)
				require.Nil(t, ids, "partial collections must never be enqueued")
			} else {
				require.NoError(t, result.Err)
				require.Equal(t, []uuid.UUID{uploadA, uploadB}, ids)
			}
		})
	}
}

func TestCollectSearchLogIDsEmpty(t *testing.T) {
	t.Parallel()
	ids, result := collectSearchLogIDs(testutil.Context(t, testutil.WaitShort), chroniclesdk.InstanceSearchQuery{},
		func(context.Context, chroniclesdk.InstanceSearchQuery) (chroniclesdk.InstanceSearchResponse, serviceinstancesearch.Result) {
			return chroniclesdk.InstanceSearchResponse{}, serviceinstancesearch.Result{}
		},
		func(context.Context, uuid.UUID) (uuid.UUID, error) {
			t.Fatal("no matches to resolve")
			return uuid.Nil, nil
		})
	require.NoError(t, result.Err)
	require.Empty(t, ids)
}

// Exercise the actual middleware chain mounted by Routes, not the bare handler.
func TestInstanceSearchReparsePermission(t *testing.T) {
	t.Parallel()
	broker := testservices.Authz(t)
	zed := serviceauthz.Authz(broker)
	db := servicedbstore.DatabaseStore(broker)
	api := &API{
		Auth: &chronauth.Service{}, Zed: zed,
		instanceSearch: serviceinstancesearch.New(testutil.Logger(t), db, prometheus.NewRegistry(), nil),
	}
	for _, role := range []string{"anonymous", "user", "admin"} {
		t.Run(role, func(t *testing.T) {
			t.Parallel()
			ctx := testutil.Context(t, testutil.WaitLong)
			if role != "anonymous" {
				id := uuid.New()
				ctx = chronauth.WithClaims(ctx, &claims.Claims{Subject: id})
				if role == "admin" {
					p := policy.New()
					p.GlobalChronicle().Admin(p.User(id))
					_, err := zed.Write(ctx, *p.Txn())
					require.NoError(t, err)
				}
			}
			// A valid query guaranteed to match no runs, so authorized calls enqueue nothing.
			body := `{"where":{"field":"instance.name","op":"=","value":"` + uuid.NewString() + `"}}`
			req := httptest.NewRequest(http.MethodPost, "/api/v1/raidlogs/search/reparse", strings.NewReader(body)).WithContext(ctx)
			rec := httptest.NewRecorder()
			api.instanceSearchReparseRoute().ServeHTTP(rec, req)
			switch role {
			case "anonymous":
				require.Equal(t, http.StatusUnauthorized, rec.Code)
			case "user":
				require.Equal(t, http.StatusForbidden, rec.Code)
			case "admin":
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.JSONEq(t, `{"requested":0,"enqueued":0,"failed":[]}`, rec.Body.String())
			}
		})
	}
}
