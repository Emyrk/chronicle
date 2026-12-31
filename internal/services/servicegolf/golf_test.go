package servicegolf

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sync"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	golfcourse "github.com/Emyrk/chronicle/frontend/chronicle/src/pages/Golf"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

// complete holes out every tee shot on the original course.
func complete() Replay { return aces(RagefireChasm) }

func aces(course string) Replay {
	r := Replay{Course: course}
	for _, h := range courses[course] {
		aim, height, loft := 0.0, 2.0, 13
		shot := Shot{Club: "Driver", Power: 90, Aim: &aim, Loft: &loft, Result: "sunk", End: []*float64{&h.Cup.X, &height, &h.Cup.Y}}
		r.Holes = append(r.Holes, []Shot{shot})
	}
	return r
}

func TestReplay(t *testing.T) {
	t.Parallel()
	for name, edit := range map[string]func(*Replay){
		"wrong version": func(r *Replay) { r.Course = "custom" },
		"wrong course":  func(r *Replay) { r.Course = Deadmines },
		"extra hole":    func(r *Replay) { r.Holes = append(r.Holes, r.Holes[7]) },
		"partial":       func(r *Replay) { r.Holes = r.Holes[:7] },
		"empty":         func(r *Replay) { r.Holes[3] = nil },
		"unfinished":    func(r *Replay) { r.Holes[0][0].Result = "ready" },
		"extra shot":    func(r *Replay) { r.Holes[0] = append(r.Holes[0], r.Holes[0][0]) },
		"incorrect cup": func(r *Replay) { r.Holes[0] = r.Holes[1] },
		"power":         func(r *Replay) { r.Holes[0][0].Power = 101 },
		"club":          func(r *Replay) { r.Holes[0][0].Club = "magic" },
		"loft":          func(r *Replay) { r.Holes[0][0].Club = "Putter" },
		"missing aim":   func(r *Replay) { r.Holes[0][0].Aim = nil },
		"missing end":   func(r *Replay) { r.Holes[0][0].End = nil },
		"fake mercy":    func(r *Replay) { r.Holes[0][0].Result = "limit" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			r := complete()
			edit(&r)
			_, err := r.score()
			require.ErrorIs(t, err, ErrReplay)
		})
	}
}

func TestCompetition(t *testing.T) {
	t.Parallel()
	db, _ := dbtestutil.NewDB(t)
	ctx := testutil.Context(t, testutil.WaitLong)
	now := time.Date(2026, 12, 31, 23, 59, 59, 0, time.UTC)
	s := New(db)
	s.now = func() time.Time { return now }
	player := func(name string) uuid.UUID {
		ts := pgtype.Timestamptz{Time: now, Valid: true}
		u, err := db.InsertUser(ctx, database.InsertUserParams{ID: uuid.New(), Username: name, Email: name + "@example.com", CreatedAt: ts, UpdatedAt: ts})
		require.NoError(t, err)
		return u.ID
	}
	user, other := player("golfer"), player("observer")
	// Requests racing for the first slot must all see the same round.
	var wg sync.WaitGroup
	type result struct {
		round database.GolfAttemptsRow
		err   error
	}
	var results [8]result
	start := make(chan struct{})
	for i := range results {
		wg.Go(func() { <-start; results[i].round, results[i].err = s.Start(ctx, user, RagefireChasm) })
	}
	close(start)
	wg.Wait()
	id := results[0].round.ID
	for _, r := range results {
		require.NoError(t, r.err)
		require.Equal(t, id, r.round.ID)
		require.EqualValues(t, 1, r.round.Attempt)
	}
	require.ErrorIs(t, s.Abort(ctx, other, id), ErrClosed)
	_, err := s.Finish(ctx, other, id, complete())
	require.ErrorIs(t, err, ErrClosed)
	require.NoError(t, s.Abort(ctx, user, id))
	_, err = s.Finish(ctx, user, id, complete())
	require.ErrorIs(t, err, ErrClosed)
	_, err = s.Recording(ctx, id)
	require.ErrorIs(t, err, pgx.ErrNoRows)
	second, err := s.Start(ctx, user, RagefireChasm)
	require.NoError(t, err)
	_, err = s.Finish(ctx, user, second.ID, Replay{})
	require.ErrorIs(t, err, ErrReplay)
	replay := complete()
	penalty := replay.Holes[0][0]
	penalty.Result = "lava"
	replay.Holes[0] = append([]Shot{penalty}, replay.Holes[0]...)
	penalty.Result = "lost"
	replay.Holes[1] = []Shot{penalty, penalty, penalty, penalty, penalty}
	score, err := s.Finish(ctx, user, second.ID, replay)
	require.NoError(t, err)
	require.EqualValues(t, 19, score)
	_, err = s.Finish(ctx, user, second.ID, complete())
	require.ErrorIs(t, err, ErrClosed)
	require.ErrorIs(t, s.Abort(ctx, user, second.ID), ErrClosed)
	recording, err := s.Recording(ctx, second.ID)
	require.NoError(t, err)
	data, err := json.Marshal(replay)
	require.NoError(t, err)
	require.JSONEq(t, string(data), string(recording.Replay))
	third, err := s.Start(ctx, user, RagefireChasm)
	require.NoError(t, err)
	_, err = s.Finish(ctx, user, third.ID, complete())
	require.NoError(t, err)
	_, err = s.Start(ctx, user, RagefireChasm)
	require.ErrorIs(t, err, ErrLimit)
	rows, err := s.Leaderboard(ctx, user, RagefireChasm)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.True(t, rows[0].Mine)
	history, err := s.Results(ctx, user, RagefireChasm, 1)
	require.NoError(t, err)
	require.Len(t, history.Rounds, 2)
	require.Equal(t, third.ID, history.Rounds[0].ID)
	require.Equal(t, second.ID, history.Rounds[1].ID)
	empty, err := s.Results(ctx, other, RagefireChasm, 1)
	require.NoError(t, err)
	require.Empty(t, empty.Rounds)
	require.Equal(t, third.ID, rows[0].ID)
	require.NoError(t, s.Report(ctx, other, third.ID))
	require.ErrorIs(t, s.Report(ctx, other, third.ID), ErrClosed)
	reports, err := s.Reports(ctx)
	require.NoError(t, err)
	require.Len(t, reports, 1)
	require.NoError(t, s.Invalidate(ctx, third.ID))
	_, err = s.Start(ctx, user, RagefireChasm)
	require.ErrorIs(t, err, ErrLimit)
	require.NoError(t, s.SetBan(ctx, other, user, true))
	rows, err = s.Leaderboard(ctx, user, RagefireChasm)
	require.NoError(t, err)
	require.Empty(t, rows)
	_, err = s.Recording(ctx, second.ID)
	require.ErrorIs(t, err, pgx.ErrNoRows)
	_, err = s.Start(ctx, user, RagefireChasm)
	require.ErrorIs(t, err, ErrBanned)
	require.NoError(t, s.SetBan(ctx, other, user, false))
	rows, err = s.Leaderboard(ctx, user, RagefireChasm)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	stale, err := s.Start(ctx, other, RagefireChasm)
	require.NoError(t, err)
	now = now.Add(time.Second)
	_, err = s.Finish(ctx, other, stale.ID, complete())
	require.ErrorIs(t, err, ErrClosed)
	status, err := s.Status(ctx, user)
	require.NoError(t, err)
	require.Equal(t, 3, status.Remaining)
	require.Equal(t, now.Add(24*time.Hour), status.Reset)
	rows, err = s.Leaderboard(ctx, user, RagefireChasm)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, second.ID, rows[0].ID)
	for _, id := range []uuid.UUID{user, other} {
		round, err := s.Start(ctx, id, RagefireChasm)
		require.NoError(t, err)
		_, err = s.Finish(ctx, id, round.ID, complete())
		require.NoError(t, err)
	}
	rows, err = s.Leaderboard(ctx, other, RagefireChasm)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.NotEqual(t, rows[0].Mine, rows[1].Mine)
	history, err = s.Results(ctx, user, RagefireChasm, 1)
	require.NoError(t, err)
	require.Len(t, history.Rounds, 2)
	require.Equal(t, second.ID, history.Rounds[1].ID)
}

// Players compete on these exact files. If this fails, publish the change under
// a new course version instead of updating the hash of a released course.
func TestPublishedLayouts(t *testing.T) {
	t.Parallel()
	for course, want := range map[string]struct {
		data, hash string
		holes      int
	}{
		RagefireChasm: {golfcourse.RagefireChasm, "fb762ef18e70ec6add7423e67e6fc7f7aabef8c9b5c7a7b4d0921c7958fcb667", 8},
		Deadmines:     {golfcourse.Deadmines, "bb3d005c7f578446a77d85fe0fd329c62eb7bbdac2f57d5f025835684bcf989c", 9},
	} {
		sum := sha256.Sum256([]byte(want.data))
		require.Equal(t, want.hash, hex.EncodeToString(sum[:]), course)
		require.Len(t, courses[course], want.holes)
		score, err := aces(course).score()
		require.NoError(t, err)
		require.EqualValues(t, want.holes, score)
	}
	require.Len(t, courses, 2)
}

func TestScoreConstraint(t *testing.T) {
	t.Parallel()
	pool, _ := dbtestutil.NewPGXPool(t)
	ctx := testutil.Context(t, testutil.WaitLong)
	user := uuid.New()
	_, err := pool.Exec(ctx, `INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, 'golfer', 'golfer@example.com', now(), now())`, user)
	require.NoError(t, err)
	insert := func(attempt, score int) error {
		_, err := pool.Exec(ctx, `INSERT INTO golf_rounds (user_id, play_day, attempt, course, state, score, replay)
			VALUES ($1, '2026-12-31', $2, 'deadmines-v1', 'finished', $3, '{}')`, user, attempt, score)
		return err
	}
	require.NoError(t, insert(1, 90))
	require.ErrorContains(t, insert(2, 91), "golf_rounds_check")
	require.ErrorContains(t, insert(2, 7), "golf_rounds_check")
}

// The database must hold the per-course limits even without the service lock.
func TestRoundKeys(t *testing.T) {
	t.Parallel()
	pool, _ := dbtestutil.NewPGXPool(t)
	ctx := testutil.Context(t, testutil.WaitLong)
	user := uuid.New()
	_, err := pool.Exec(ctx, `INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, 'golfer', 'golfer@example.com', now(), now())`, user)
	require.NoError(t, err)
	insert := func(course string, attempt int, state string) error {
		_, err := pool.Exec(ctx, `INSERT INTO golf_rounds (user_id, play_day, attempt, course, state)
			VALUES ($1, '2026-12-31', $2, $3, $4)`, user, attempt, course, state)
		return err
	}
	for _, course := range []string{RagefireChasm, Deadmines} {
		require.NoError(t, insert(course, 1, "active"))
		require.ErrorContains(t, insert(course, 2, "active"), "golf_active_course")
		require.ErrorContains(t, insert(course, 1, "aborted"), "golf_rounds_course_attempt")
		require.NoError(t, insert(course, 2, "aborted"))
		require.ErrorContains(t, insert(course, 4, "aborted"), "golf_rounds_attempt_check")
	}
}

func TestCoursesAreIndependent(t *testing.T) {
	t.Parallel()
	pool, _ := dbtestutil.NewPGXPool(t)
	ctx := testutil.Context(t, testutil.WaitLong)
	now := time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)
	s := New(database.New(pool))
	s.now = func() time.Time { return now }
	user := uuid.New()
	_, err := pool.Exec(ctx, `INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, 'golfer', 'golfer@example.com', now(), now())`, user)
	require.NoError(t, err)

	// Starts racing on both courses open exactly one round on each.
	names := []string{RagefireChasm, Deadmines}
	var wg sync.WaitGroup
	var rounds [8]database.GolfAttemptsRow
	var errs [8]error
	for i := range rounds {
		wg.Go(func() { rounds[i], errs[i] = s.Start(ctx, user, names[i%2]) })
	}
	wg.Wait()
	for i, round := range rounds {
		require.NoError(t, errs[i])
		require.Equal(t, rounds[i%2].ID, round.ID)
		require.Equal(t, names[i%2], round.Course)
		require.EqualValues(t, 1, round.Attempt)
	}
	rfc, mines := rounds[0], rounds[1]

	// Spending every attempt on one course leaves the other round playable.
	require.NoError(t, s.Abort(ctx, user, rfc.ID))
	for attempt := int32(2); attempt <= 3; attempt++ {
		round, err := s.Start(ctx, user, RagefireChasm)
		require.NoError(t, err)
		require.Equal(t, attempt, round.Attempt)
		require.NoError(t, s.Abort(ctx, user, round.ID))
	}
	_, err = s.Start(ctx, user, RagefireChasm)
	require.ErrorIs(t, err, ErrLimit)
	resumed, err := s.Start(ctx, user, Deadmines)
	require.NoError(t, err)
	require.Equal(t, mines.ID, resumed.ID)
	score, err := s.Finish(ctx, user, mines.ID, aces(Deadmines))
	require.NoError(t, err)
	require.EqualValues(t, 9, score)

	status, err := s.Status(ctx, user)
	require.NoError(t, err)
	require.Equal(t, 0, status.Remaining)
	require.Nil(t, status.Best)
	require.Equal(t, status.CourseStatus, status.Courses[RagefireChasm])
	require.Equal(t, 2, status.Courses[Deadmines].Remaining)
	require.EqualValues(t, 9, *status.Courses[Deadmines].Best)
	now = now.Add(24 * time.Hour)
	status, err = s.Status(ctx, user)
	require.NoError(t, err)
	for _, course := range names {
		require.Equal(t, 3, status.Courses[course].Remaining)
		require.Empty(t, status.Courses[course].Attempts)
	}
}

func TestTotalLeaderboard(t *testing.T) {
	t.Parallel()
	pool, _ := dbtestutil.NewPGXPool(t)
	ctx := testutil.Context(t, testutil.WaitLong)
	s := New(database.New(pool))
	attempts := map[uuid.UUID]int{}
	player := func(name string) uuid.UUID {
		id := uuid.New()
		_, err := pool.Exec(ctx, `INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, $2, $2, now(), now())`, id, name)
		require.NoError(t, err)
		return id
	}
	finish := func(user uuid.UUID, course string, score int, state string) {
		attempts[user]++
		_, err := pool.Exec(ctx, `INSERT INTO golf_rounds (user_id, play_day, attempt, course, state, score, replay)
			VALUES ($1, '2026-12-31'::date - $2::int, 1, $3, $4, $5, '{}')`, user, attempts[user], course, state, score)
		require.NoError(t, err)
	}
	board := func(viewer uuid.UUID) []Total {
		rows, err := s.TotalLeaderboard(ctx, viewer)
		require.NoError(t, err)
		return rows
	}
	require.Empty(t, board(uuid.Nil))
	leaders, err := s.Leaders(ctx, uuid.Nil)
	require.NoError(t, err)
	require.JSONEq(t, `{"overall":[],"courses":{"rfc-v1":[],"deadmines-v1":[]}}`, marshal(t, leaders))

	star := player("star")
	finish(star, RagefireChasm, 40, "finished")
	finish(star, RagefireChasm, 30, "finished")
	finish(star, Deadmines, 10, "finished")
	finish(star, Deadmines, 9, "invalid")
	partial := player("partial")
	finish(partial, RagefireChasm, 8, "finished")
	finish(partial, "retired-v0", 9, "finished")
	invalid := player("invalid")
	finish(invalid, RagefireChasm, 8, "finished")
	finish(invalid, Deadmines, 9, "invalid")
	cheat := player("cheat")
	finish(cheat, RagefireChasm, 8, "finished")
	finish(cheat, Deadmines, 9, "finished")
	require.NoError(t, s.SetBan(ctx, star, cheat, true))

	rows := board(star)
	require.Len(t, rows, 1)
	const star40 = `{"rank":1,"username":"star","score":40,"scores":{"rfc-v1":30,"deadmines-v1":10},"mine":true}`
	require.JSONEq(t, star40, marshal(t, rows[0]))
	// Course places skip bans and invalid rounds and use each player's best.
	leaders, err = s.Leaders(ctx, star)
	require.NoError(t, err)
	require.JSONEq(t, `{"overall":[`+star40+`],"courses":{
		"rfc-v1":[{"rank":1,"username":"partial","score":8,"mine":false},{"rank":1,"username":"invalid","score":8,"mine":false},{"rank":3,"username":"star","score":30,"mine":true}],
		"deadmines-v1":[{"rank":1,"username":"star","score":10,"mine":true}]}}`, marshal(t, leaders))

	// The star sits outside the top 100 on Ragefire Chasm but has the best
	// total. Everyone else ties for second, past the end of the board.
	_, err = pool.Exec(ctx, `
		WITH field AS (
			INSERT INTO users (id, username, email, created_at, updated_at)
			SELECT gen_random_uuid(), 'field' || i, 'field' || i, now(), now() FROM generate_series(1, 120) i RETURNING id
		)
		INSERT INTO golf_rounds (user_id, play_day, attempt, course, state, score, replay)
		SELECT field.id, '2026-12-31', c.attempt, c.course, 'finished', c.score, '{}'
		FROM field, (VALUES (1, 'rfc-v1', 20), (2, 'deadmines-v1', 25)) c(attempt, course, score)`)
	require.NoError(t, err)
	rows = board(uuid.Nil)
	require.Len(t, rows, 100)
	require.Equal(t, "star", rows[0].Username)
	require.False(t, rows[0].Mine)
	for _, row := range rows[1:] {
		require.EqualValues(t, 2, row.Rank)
		require.EqualValues(t, 45, row.Score)
	}
	leaders, err = s.Leaders(ctx, uuid.Nil)
	require.NoError(t, err)
	require.Equal(t, rows[:3], leaders.Overall)
	for course, want := range map[string][]int32{RagefireChasm: {1, 1, 3}, Deadmines: {1, 2, 2}} {
		require.Len(t, leaders.Courses[course], 3)
		for i, leader := range leaders.Courses[course] {
			require.Equal(t, want[i], leader.Rank, course)
		}
	}
	// Lifting the ban restores the player's rounds, and ranks follow the gap.
	require.NoError(t, s.SetBan(ctx, star, cheat, false))
	rows = board(uuid.Nil)
	require.Equal(t, "cheat", rows[0].Username)
	require.EqualValues(t, 3, rows[2].Rank)
}

func marshal(t *testing.T, value any) string {
	t.Helper()
	data, err := json.Marshal(value)
	require.NoError(t, err)
	return string(data)
}
