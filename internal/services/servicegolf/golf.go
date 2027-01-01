// Package servicegolf owns competitive golf. Practice is entirely local.
package servicegolf

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/Emyrk/chronicle/database"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	standardBall = "standard"
	slipperyBall = "slippery"
)

var (
	ErrBall   = errors.New("selected golf ball is unavailable")
	ErrLimit  = errors.New("all three daily rounds used")
	ErrClosed = errors.New("round unavailable")
	ErrBanned = errors.New("competitive golf access suspended")
)

type Service struct {
	db    database.Store
	now   func() time.Time
	holes []hole
}

func New(db database.Store) *Service { return &Service{db: db, now: time.Now, holes: layout()} }

type Status struct {
	SlipperyUnlocked bool                       `json:"slippery_unlocked"`
	Course           string                     `json:"course"`
	Reset            time.Time                  `json:"reset_at"`
	Remaining        int                        `json:"remaining"`
	Attempts         []database.GolfAttemptsRow `json:"attempts"`
}

func day(t time.Time) pgtype.Date {
	return pgtype.Date{Time: t.UTC().Truncate(24 * time.Hour), Valid: true}
}

// Serialize mutations for one player, including bans. Under READ COMMITTED
// the next query sees any attempt committed while we waited for the lock.
func (s *Service) play(ctx context.Context, user uuid.UUID, fn func(database.Store, pgtype.Date) error) error {
	return s.db.InTx(ctx, func(tx database.Store) error {
		if _, err := tx.LockGolfPlayer(ctx, user); err != nil {
			return err
		}
		banned, err := tx.GolfBanned(ctx, user)
		if err != nil {
			return err
		}
		if banned {
			return ErrBanned
		}
		return fn(tx, day(s.now()))
	}, nil)
}

func (s *Service) Status(ctx context.Context, user uuid.UUID) (Status, error) {
	today := day(s.now())
	banned, err := s.db.GolfBanned(ctx, user)
	if err != nil {
		return Status{}, err
	}
	if banned {
		return Status{}, ErrBanned
	}
	attempts, err := s.db.GolfAttempts(ctx, database.GolfAttemptsParams{UserID: user, PlayDay: today})
	if err != nil {
		return Status{}, err
	}
	unlocked, err := s.db.GolfSlipperyUnlocked(ctx, user)
	if attempts == nil {
		attempts = []database.GolfAttemptsRow{}
	}
	return Status{SlipperyUnlocked: unlocked, Course: Course, Reset: today.Time.AddDate(0, 0, 1), Remaining: 3 - len(attempts), Attempts: attempts}, err
}

func (s *Service) Start(ctx context.Context, user uuid.UUID, ball string) (database.GolfAttemptsRow, error) {
	if ball == "" {
		ball = standardBall
	}
	if ball != standardBall && ball != slipperyBall {
		return database.GolfAttemptsRow{}, ErrBall
	}
	var round database.GolfAttemptsRow
	err := s.play(ctx, user, func(tx database.Store, today pgtype.Date) error {
		rows, err := tx.GolfAttempts(ctx, database.GolfAttemptsParams{UserID: user, PlayDay: today})
		if err != nil {
			return err
		}
		for _, r := range rows {
			if r.State == "active" {
				round = r
				return nil
			}
		}
		if len(rows) >= 3 {
			return ErrLimit
		}
		if ball == slipperyBall {
			unlocked, err := tx.GolfSlipperyUnlocked(ctx, user)
			if err != nil {
				return err
			}
			if !unlocked {
				return ErrBall
			}
		}
		round = database.GolfAttemptsRow{Ball: ball, Course: Course, State: "active", Attempt: int32(len(rows) + 1)}
		round.ID, err = tx.StartGolfRound(ctx, database.StartGolfRoundParams{Ball: ball, UserID: user, PlayDay: today, Attempt: round.Attempt, Course: Course})
		return err
	})
	return round, err
}

func changed(n int64, err error) error {
	if err == nil && n == 0 {
		return ErrClosed
	}
	return err
}

func (s *Service) Abort(ctx context.Context, user, id uuid.UUID) error {
	return s.play(ctx, user, func(tx database.Store, today pgtype.Date) error {
		return changed(tx.AbortGolfRound(ctx, database.AbortGolfRoundParams{ID: id, UserID: user, PlayDay: today}))
	})
}

func (s *Service) Finish(ctx context.Context, user, id uuid.UUID, r Replay) (int32, error) {
	ball := r.Ball
	if ball == "" {
		ball = standardBall // Replays recorded before ball selection.
	}
	score, err := r.score(s.holes)
	if err != nil {
		return 0, err
	}
	data, err := json.Marshal(r)
	if err != nil {
		return 0, ErrReplay
	}
	err = s.play(ctx, user, func(tx database.Store, today pgtype.Date) error {
		return changed(tx.FinishGolfRound(ctx, database.FinishGolfRoundParams{
			ID: id, UserID: user, PlayDay: today, Course: Course, Ball: ball,
			Score: pgtype.Int4{Int32: score, Valid: true}, Replay: data,
		}))
	})
	return score, err
}

func (s *Service) Leaderboard(ctx context.Context, viewer uuid.UUID) ([]database.GolfLeaderboardRow, error) {
	return s.db.GolfLeaderboard(ctx, database.GolfLeaderboardParams{Viewer: viewer, Course: Course})
}

type Results struct {
	Rounds []database.GolfResultsRow `json:"rounds"`
	More   bool                      `json:"more"`
}

func (s *Service) Results(ctx context.Context, user uuid.UUID, page int32) (Results, error) {
	// Read one extra row to avoid counting the player's entire history.
	const size = 25
	rows, err := s.db.GolfResults(ctx, database.GolfResultsParams{UserID: user, Course: Course, SkipRows: (page - 1) * size})
	if err != nil {
		return Results{}, err
	}
	if rows == nil {
		rows = []database.GolfResultsRow{}
	}
	return Results{Rounds: rows[:min(size, len(rows))], More: len(rows) > size}, nil
}

type Recording struct {
	ID       uuid.UUID       `json:"id"`
	Username string          `json:"username"`
	Day      string          `json:"day"`
	Score    int32           `json:"score"`
	Replay   json.RawMessage `json:"replay"`
}

func (s *Service) Recording(ctx context.Context, id uuid.UUID) (Recording, error) {
	row, err := s.db.GolfReplay(ctx, id)
	if err != nil {
		return Recording{}, err
	}
	return Recording{ID: id, Username: row.Username, Day: row.PlayDay.Time.Format(time.DateOnly), Score: row.Score.Int32, Replay: row.Replay}, nil
}

func (s *Service) Report(ctx context.Context, user, id uuid.UUID) error {
	return changed(s.db.ReportGolfRound(ctx, database.ReportGolfRoundParams{ID: id, Reporter: user}))
}

func (s *Service) Reports(ctx context.Context) ([]database.GolfReportsRow, error) {
	return s.db.GolfReports(ctx)
}

func (s *Service) Invalidate(ctx context.Context, id uuid.UUID) error {
	return changed(s.db.InvalidateGolfRound(ctx, id))
}

func (s *Service) SetBan(ctx context.Context, admin, user uuid.UUID, ban bool) error {
	return s.db.InTx(ctx, func(tx database.Store) error {
		if _, err := tx.LockGolfPlayer(ctx, user); err != nil {
			return err
		}
		if !ban {
			return tx.UnbanGolfPlayer(ctx, user)
		}
		return tx.BanGolfPlayer(ctx, database.BanGolfPlayerParams{UserID: user, BannedBy: uuid.NullUUID{UUID: admin, Valid: true}})
	}, nil)
}
