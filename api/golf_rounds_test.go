package api

import (
	"context"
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
	require.Contains(t, request("GET", "/status", "", 200), `"remaining": 3`)
	var round database.GolfAttemptsRow
	require.NoError(t, json.Unmarshal([]byte(request("POST", "/rounds", "", 200)), &round))
	require.NotEqual(t, uuid.Nil, round.ID)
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
	request("POST", "/admin"+path+"/invalidate", "", 204)
	request("GET", path, "", 404)
	require.NoError(t, json.Unmarshal([]byte(request("POST", "/rounds", "", 200)), &round))
	request("POST", "/rounds/"+round.ID.String()+"/abort", "", 204)
	require.NotContains(t, request("POST", "/rounds", "", 429), "transaction")
}

func TestGolfCourses(t *testing.T) {
	t.Parallel()
	pool, _ := dbtestutil.NewPGXPool(t)
	api := &API{Opts: &Options{Pool: pool}, Auth: &chronauth.Service{}, Zed: serviceauthz.Authz(testservices.Authz(t))}
	r := chi.NewRouter()
	r.Route("/golf", api.golfRoutes)
	guest := testutil.Context(t, testutil.WaitLong)
	id := uuid.New()
	ts := pgtype.Timestamptz{Time: time.Now(), Valid: true}
	_, err := database.New(pool).InsertUser(guest, database.InsertUserParams{ID: id, Username: "player", Email: "player@example.com", CreatedAt: ts, UpdatedAt: ts})
	require.NoError(t, err)
	ctx := chronauth.WithClaims(guest, &claims.Claims{Subject: id})
	request := func(ctx context.Context, method, path, body string, code int) string {
		t.Helper()
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequestWithContext(ctx, method, "/golf"+path, strings.NewReader(body)))
		require.Equal(t, code, rec.Code, rec.Body.String())
		return rec.Body.String()
	}
	// Experimental layouts stay private, and a rejected start is not spent.
	for _, private := range []string{"molten-core", "original", "deadmines"} {
		request(ctx, "POST", "/rounds?course="+private, "", 400)
		request(ctx, "GET", "/leaderboard?course="+private, "", 400)
		request(ctx, "GET", "/results?course="+private, "", 400)
	}
	const lost = `{"club":"7-iron","aim":0,"loft":27,"power":100,"result":"lost","end":[1,0,2]}`
	hole := "[" + strings.Repeat(lost+",", 4) + lost + "]"
	replay := func(course string, holes int) string {
		return `{"course":"` + course + `","holes":[` + strings.Repeat(hole+",", holes-1) + hole + "]}"
	}
	start := func(path, course string) string {
		t.Helper()
		var round database.GolfAttemptsRow
		require.NoError(t, json.Unmarshal([]byte(request(ctx, "POST", path, "", 200)), &round))
		require.Equal(t, course, round.Course)
		return "/rounds/" + round.ID.String()
	}
	round := start("/rounds?course=deadmines-v1", "deadmines-v1")
	require.Equal(t, round, start("/rounds?course=deadmines-v1", "deadmines-v1"))
	// Each course has its own active round. Clients that predate course
	// selection still get one on Ragefire Chasm.
	original := start("/rounds", "rfc-v1")
	require.NotEqual(t, round, original)
	require.Equal(t, original, start("/rounds?course=rfc-v1", "rfc-v1"))
	request(ctx, "POST", round+"/finish", replay("rfc-v1", 8), 404)
	request(ctx, "POST", round+"/finish", replay("deadmines-v1", 8), 400)
	require.JSONEq(t, `{"score":90}`, request(ctx, "POST", round+"/finish", replay("deadmines-v1", 9), 200))

	// Requests without a course keep the original Ragefire Chasm contract.
	require.JSONEq(t, "[]", request(ctx, "GET", "/leaderboard", "", 200))
	require.JSONEq(t, `{"rounds":[],"more":false}`, request(ctx, "GET", "/results", "", 200))
	require.Contains(t, request(ctx, "GET", "/leaderboard?course=deadmines-v1", "", 200), `"mine": true`)
	require.Contains(t, request(ctx, "GET", "/results?course=deadmines-v1", "", 200), `"score": 90`)
	require.JSONEq(t, "[]", request(guest, "GET", "/leaderboard/total", "", 200))
	require.JSONEq(t, `{"overall":[],"courses":{"rfc-v1":[],"deadmines-v1":[{"rank":1,"username":"player","score":90,"mine":false}]}}`,
		request(guest, "GET", "/leaderboard/top", "", 200))

	request(ctx, "POST", original+"/finish", replay("rfc-v1", 8), 200)
	for range 2 {
		request(ctx, "POST", start("/rounds?course=deadmines-v1", "deadmines-v1")+"/abort", "", 204)
	}
	request(ctx, "POST", "/rounds?course=deadmines-v1", "", 429)
	type course struct {
		Remaining int                        `json:"remaining"`
		Attempts  []database.GolfAttemptsRow `json:"attempts"`
		Best      *int32                     `json:"best"`
	}
	var status struct {
		course
		Course  string            `json:"course"`
		Courses map[string]course `json:"courses"`
	}
	require.NoError(t, json.Unmarshal([]byte(request(ctx, "GET", "/status", "", 200)), &status))
	// The top level describes Ragefire Chasm alone, for older clients.
	require.Equal(t, "rfc-v1", status.Course)
	require.Equal(t, 2, status.Remaining)
	require.Len(t, status.Attempts, 1)
	require.Equal(t, "rfc-v1", status.Attempts[0].Course)
	require.Len(t, status.Courses, 2)
	require.Equal(t, status.Attempts, status.Courses["rfc-v1"].Attempts)
	require.Equal(t, 2, status.Courses["rfc-v1"].Remaining)
	require.EqualValues(t, 80, *status.Courses["rfc-v1"].Best)
	require.Equal(t, 0, status.Courses["deadmines-v1"].Remaining)
	require.Len(t, status.Courses["deadmines-v1"].Attempts, 3)
	require.EqualValues(t, 90, *status.Courses["deadmines-v1"].Best)

	const total = `[{"rank":1,"username":"player","score":170,"scores":{"rfc-v1":80,"deadmines-v1":90},"mine":`
	require.JSONEq(t, total+"true}]", request(ctx, "GET", "/leaderboard/total", "", 200))
	require.JSONEq(t, total+"false}]", request(guest, "GET", "/leaderboard/total", "", 200))
	require.JSONEq(t, `{"overall":`+total+`true}],"courses":{
		"rfc-v1":[{"rank":1,"username":"player","score":80,"mine":true}],
		"deadmines-v1":[{"rank":1,"username":"player","score":90,"mine":true}]}}`, request(ctx, "GET", "/leaderboard/top", "", 200))
	require.JSONEq(t, `[{"username":"player","score":90}]`, request(guest, "GET", "/leaderboard?course=deadmines-v1", "", 200))
}
