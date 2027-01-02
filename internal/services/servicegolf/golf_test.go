package servicegolf

import (
	"encoding/json"
	"sync"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func complete() Replay {
	r := Replay{Course: Course}
	for _, h := range layout() {
		aim, height, loft := 0.0, 2.0, 13
		shot := Shot{Club: "Driver", Power: 90, Aim: &aim, Loft: &loft, Result: "sunk", End: []*float64{&h.Cup.X, &height, &h.Cup.Y}}
		r.Holes = append(r.Holes, []Shot{shot})
	}
	return r
}

func TestReplay(t *testing.T) {
	t.Parallel()
	for name, edit := range map[string]func(*Replay){
		"unknown ball":  func(r *Replay) { r.Ball = "magic" },
		"wrong version": func(r *Replay) { r.Course = "custom" },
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
			_, err := r.score(layout())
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
	for _, ball := range []string{"magic", slipperyBall} {
		_, err := s.Start(ctx, user, ball)
		require.ErrorIs(t, err, ErrBall)
	}
	// Requests racing for the first slot must all see the same round.
	var wg sync.WaitGroup
	type result struct {
		round database.GolfAttemptsRow
		err   error
	}
	var results [8]result
	start := make(chan struct{})
	for i := range results {
		wg.Go(func() { <-start; results[i].round, results[i].err = s.Start(ctx, user, "") })
	}
	close(start)
	wg.Wait()
	id := results[0].round.ID
	for _, r := range results {
		require.NoError(t, r.err)
		require.Equal(t, id, r.round.ID)
		require.Equal(t, standardBall, r.round.Ball)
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
	locked, err := s.Status(ctx, user)
	require.NoError(t, err)
	require.False(t, locked.SlipperyUnlocked)
	second, err := s.Start(ctx, user, "")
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
	unlocked, err := s.Status(ctx, user)
	require.NoError(t, err)
	require.True(t, unlocked.SlipperyUnlocked)
	third, err := s.Start(ctx, user, slipperyBall)
	require.NoError(t, err)
	require.Equal(t, slipperyBall, third.Ball)
	resumed, err := s.Start(ctx, user, standardBall)
	require.NoError(t, err)
	require.Equal(t, third, resumed)
	_, err = s.Finish(ctx, user, third.ID, complete())
	require.ErrorIs(t, err, ErrClosed)
	slick := complete()
	slick.Ball = slipperyBall
	_, err = s.Finish(ctx, user, third.ID, slick)
	require.NoError(t, err)
	recording, err = s.Recording(ctx, third.ID)
	require.NoError(t, err)
	require.NoError(t, json.Unmarshal(recording.Replay, &replay))
	require.Equal(t, slipperyBall, replay.Ball)
	_, err = s.Start(ctx, user, "")
	require.ErrorIs(t, err, ErrLimit)
	rows, err := s.Leaderboard(ctx, user)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.True(t, rows[0].Mine)
	history, err := s.Results(ctx, user, 1)
	require.NoError(t, err)
	require.Len(t, history.Rounds, 2)
	require.Equal(t, third.ID, history.Rounds[0].ID)
	require.Equal(t, second.ID, history.Rounds[1].ID)
	empty, err := s.Results(ctx, other, 1)
	require.NoError(t, err)
	require.Empty(t, empty.Rounds)
	require.Equal(t, third.ID, rows[0].ID)
	require.NoError(t, s.Report(ctx, other, third.ID))
	require.ErrorIs(t, s.Report(ctx, other, third.ID), ErrClosed)
	reports, err := s.Reports(ctx)
	require.NoError(t, err)
	require.Len(t, reports, 1)
	require.NoError(t, s.Invalidate(ctx, third.ID))
	_, err = s.Start(ctx, user, "")
	require.ErrorIs(t, err, ErrLimit)
	require.NoError(t, s.SetBan(ctx, other, user, true))
	rows, err = s.Leaderboard(ctx, user)
	require.NoError(t, err)
	require.Empty(t, rows)
	_, err = s.Recording(ctx, second.ID)
	require.ErrorIs(t, err, pgx.ErrNoRows)
	_, err = s.Start(ctx, user, "")
	require.ErrorIs(t, err, ErrBanned)
	require.NoError(t, s.SetBan(ctx, other, user, false))
	rows, err = s.Leaderboard(ctx, user)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	stale, err := s.Start(ctx, other, "")
	require.NoError(t, err)
	now = now.Add(time.Second)
	_, err = s.Finish(ctx, other, stale.ID, complete())
	require.ErrorIs(t, err, ErrClosed)
	status, err := s.Status(ctx, user)
	require.NoError(t, err)
	require.True(t, status.SlipperyUnlocked)
	require.Equal(t, 3, status.Remaining)
	require.Equal(t, now.Add(24*time.Hour), status.Reset)
	rows, err = s.Leaderboard(ctx, user)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, second.ID, rows[0].ID)
	for _, id := range []uuid.UUID{user, other} {
		round, err := s.Start(ctx, id, "")
		require.NoError(t, err)
		_, err = s.Finish(ctx, id, round.ID, complete())
		require.NoError(t, err)
	}
	rows, err = s.Leaderboard(ctx, other)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.NotEqual(t, rows[0].Mine, rows[1].Mine)
	history, err = s.Results(ctx, user, 1)
	require.NoError(t, err)
	require.Len(t, history.Rounds, 2)
	require.Equal(t, second.ID, history.Rounds[1].ID)
}
