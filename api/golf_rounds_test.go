package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/api/chronauth"
	"github.com/Emyrk/chronicle/api/chronauth/claims"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz/policy"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/services/serviceauthz"
	"github.com/Emyrk/chronicle/internal/services/testservices"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func TestGolfRoutes(t *testing.T) {
	t.Parallel()
	pool, _ := dbtestutil.NewPGXPool(t)
	zed := serviceauthz.Authz(testservices.Authz(t))
	api := &API{Opts: &Options{Pool: pool}, Auth: &chronauth.Service{}, Zed: zed}
	r := chi.NewRouter()
	r.Route("/golf", api.golfRoutes)
	ctx := testutil.Context(t, testutil.WaitLong)
	id := uuid.New()
	ts := pgtype.Timestamptz{Time: time.Now(), Valid: true}
	_, err := database.New(pool).InsertUser(ctx, database.InsertUserParams{ID: id, Username: "player", Email: "player@example.com", CreatedAt: ts, UpdatedAt: ts})
	require.NoError(t, err)
	request := func(method, path, body string, code int) string {
		t.Helper()
		req := httptest.NewRequestWithContext(ctx, method, "/golf"+path, strings.NewReader(body))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, code, rec.Code, rec.Body.String())
		return rec.Body.String()
	}
	request("POST", "/rounds", "", 401)
	guest := ctx
	require.JSONEq(t, "[]", request("GET", "/leaderboard", "", 200))
	for _, private := range []string{"/status", "/results", "/admin/reports"} {
		request("GET", private, "", 401)
	}
	ctx = chronauth.WithClaims(ctx, &claims.Claims{Subject: id})
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/golf/rounds", nil)
	req.Header.Set("Sec-Fetch-Site", "same-site")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, 403, rec.Code)
	request("POST", "/rounds?ball=slippery", "", 400)
	request("POST", "/rounds?ball=unknown", "", 400)
	require.Contains(t, request("GET", "/status", "", 200), `"remaining": 3`)
	var round database.GolfAttemptsRow
	require.NoError(t, json.Unmarshal([]byte(request("POST", "/rounds", "", 200)), &round))
	require.NotEqual(t, uuid.Nil, round.ID)
	require.Equal(t, "standard", round.Ball)
	path := "/rounds/" + round.ID.String()
	for _, body := range []string{`{"score":8}`, `{} {}`, `{"holes":[]}`, strings.Repeat(" ", 32768) + "{}"} {
		request("POST", path+"/finish", body, 400)
	}
	request("POST", path+"/abort", "", 204)
	require.Contains(t, request("GET", "/status", "", 200), `"remaining": 2`)
	require.JSONEq(t, "[]", request("GET", "/leaderboard", "", 200))
	request("GET", "/results?page=0", "", 400)
	require.JSONEq(t, `{"rounds":[],"more":false}`, request("GET", "/results", "", 200))
	request("PUT", "/admin/bans/"+id.String(), "", 403)
	request("GET", "/admin/reports", "", 403)
	moderator := policy.New()
	moderator.GlobalChronicle().Moderate_logs(moderator.User(id))
	_, err = zed.Write(ctx, *moderator.Txn())
	require.NoError(t, err)
	request("PUT", "/admin/bans/"+id.String(), "", 403)
	request("GET", "/admin/reports", "", 403)

	p := policy.New()
	p.GlobalChronicle().Admin(p.User(id))
	_, err = zed.Write(ctx, *p.Txn())
	require.NoError(t, err)
	request("GET", "/admin/reports", "", 200)
	request("PUT", "/admin/bans/"+id.String(), "", 204)
	request("POST", "/rounds", "", 403)
	request("DELETE", "/admin/bans/"+id.String(), "", 204)
	require.NoError(t, json.Unmarshal([]byte(request("POST", "/rounds", "", 200)), &round))
	// Five lost balls reach the ten-stroke cap on each of the eight holes.
	const lost = `{"club":"7-iron","aim":0,"loft":27,"power":100,"result":"lost","end":[1,0,2]}`
	hole := "[" + strings.Repeat(lost+",", 4) + lost + "]"
	replay := `{"course":"rfc-v1","holes":[` + strings.Repeat(hole+",", 7) + hole + "]}"
	path = "/rounds/" + round.ID.String()
	request("POST", path+"/finish", replay+strings.Repeat(" ", 32768), 400)
	request("POST", path+"/finish", replay+"{}", 400)
	request("POST", path+"/finish", strings.Replace(replay, `"course"`, `"score":8,"course"`, 1), 400)
	require.JSONEq(t, `{"score":80}`, request("POST", path+"/finish", replay, 200))
	require.Contains(t, request("GET", "/results", "", 200), round.ID.String())
	require.Contains(t, request("GET", "/leaderboard", "", 200), `"mine": true`)
	signedIn := ctx
	ctx = guest
	require.JSONEq(t, `[{"username":"player","score":80}]`, request("GET", "/leaderboard", "", 200))
	request("GET", path, "", 401)
	ctx = signedIn
	var recording struct {
		Replay json.RawMessage `json:"replay"`
	}
	require.NoError(t, json.Unmarshal([]byte(request("GET", path, "", 200)), &recording))
	require.JSONEq(t, replay, string(recording.Replay))
	require.Contains(t, request("GET", "/status", "", 200), `"slippery_unlocked": true`)
	require.NoError(t, json.Unmarshal([]byte(request("POST", "/rounds?ball=slippery", "", 200)), &round))
	require.Equal(t, "slippery", round.Ball)
	request("POST", "/admin"+path+"/invalidate", "", 204)
	require.Contains(t, request("GET", "/status", "", 200), `"slippery_unlocked": false`)
	request("GET", path, "", 404)
	request("POST", "/rounds/"+round.ID.String()+"/abort", "", 204)
	require.NotContains(t, request("POST", "/rounds", "", 429), "transaction")
}
