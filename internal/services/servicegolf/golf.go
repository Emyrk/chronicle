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

var (
	ErrLimit  = errors.New("all three daily rounds on this course used")
	ErrClosed = errors.New("round unavailable")
	ErrBanned = errors.New("competitive golf access suspended")
)

type Service struct {
	db  database.Store
	now func() time.Time
}

func New(db database.Store) *Service { return &Service{db: db, now: time.Now} }

// dailyRounds is the number of ranked starts per player, course and UTC day.
const dailyRounds = 3

// CourseStatus is a player's day on one course.
type CourseStatus struct {
	Remaining int                        `json:"remaining"`
	Attempts  []database.GolfAttemptsRow `json:"attempts"`
	// Best is the player's lowest valid score of all time.
	Best *int32 `json:"best"`
}

type Status struct {
	Reset   time.Time               `json:"reset_at"`
	Courses map[string]CourseStatus `json:"courses"`

	// Clients that predate course selection read their day on DefaultCourse here.
	Course string `json:"course"`
	CourseStatus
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
	bests, err := s.db.GolfBests(ctx, user)
	if err != nil {
		return Status{}, err
	}
	status := Status{Reset: today.Time.AddDate(0, 0, 1), Course: DefaultCourse, Courses: map[string]CourseStatus{}}
	for _, course := range published() {
		played := onCourse(attempts, course)
		status.Courses[course] = CourseStatus{Remaining: dailyRounds - len(played), Attempts: played}
	}
	for _, best := range bests {
		if course, ok := status.Courses[best.Course]; ok {
			course.Best = &best.Score
			status.Courses[best.Course] = course
		}
	}
	status.CourseStatus = status.Courses[DefaultCourse]
	return status, nil
}

func onCourse(attempts []database.GolfAttemptsRow, course string) []database.GolfAttemptsRow {
	played := []database.GolfAttemptsRow{}
	for _, a := range attempts {
		if a.Course == course {
			played = append(played, a)
		}
	}
	return played
}

// Start spends one of the day's attempts on this course, or returns the round
// already active on it. Other courses have their own attempts and active round.
func (s *Service) Start(ctx context.Context, user uuid.UUID, course string) (database.GolfAttemptsRow, error) {
	var round database.GolfAttemptsRow
	if err := checkCourse(course); err != nil {
		return round, err
	}
	err := s.play(ctx, user, func(tx database.Store, today pgtype.Date) error {
		rows, err := tx.GolfAttempts(ctx, database.GolfAttemptsParams{UserID: user, PlayDay: today})
		if err != nil {
			return err
		}
		rows = onCourse(rows, course)
		for _, r := range rows {
			if r.State == "active" {
				round = r
				return nil
			}
		}
		if len(rows) >= dailyRounds {
			return ErrLimit
		}
		round = database.GolfAttemptsRow{Course: course, State: "active", Attempt: int32(len(rows) + 1)}
		round.ID, err = tx.StartGolfRound(ctx, database.StartGolfRoundParams{UserID: user, PlayDay: today, Attempt: round.Attempt, Course: course})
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
	score, err := r.score()
	if err != nil {
		return 0, err
	}
	data, err := json.Marshal(r)
	if err != nil {
		return 0, ErrReplay
	}
	err = s.play(ctx, user, func(tx database.Store, today pgtype.Date) error {
		return changed(tx.FinishGolfRound(ctx, database.FinishGolfRoundParams{
			ID: id, UserID: user, PlayDay: today, Course: r.Course,
			Score: pgtype.Int4{Int32: score, Valid: true}, Replay: data,
		}))
	})
	return score, err
}

func (s *Service) Leaderboard(ctx context.Context, viewer uuid.UUID, course string) ([]database.GolfLeaderboardRow, error) {
	if err := checkCourse(course); err != nil {
		return nil, err
	}
	return s.db.GolfLeaderboard(ctx, database.GolfLeaderboardParams{Viewer: viewer, Course: course})
}

// Total is a player's best score on every published course, added together.
type Total struct {
	Rank     int32           `json:"rank"`
	Username string          `json:"username"`
	Score    int32           `json:"score"`
	Scores   json.RawMessage `json:"scores"`
	Mine     bool            `json:"mine"`
}

func (s *Service) TotalLeaderboard(ctx context.Context, viewer uuid.UUID) ([]Total, error) {
	return s.totals(ctx, viewer, 100)
}

func (s *Service) totals(ctx context.Context, viewer uuid.UUID, limit int32) ([]Total, error) {
	rows, err := s.db.GolfTotalLeaderboard(ctx, database.GolfTotalLeaderboardParams{Viewer: viewer, Courses: published(), MaxRows: limit})
	totals := make([]Total, 0, len(rows))
	for _, row := range rows {
		totals = append(totals, Total{Rank: row.Rank, Username: row.Username, Score: row.Score, Scores: row.Scores, Mine: row.Mine})
	}
	return totals, err
}

// Leader is a place near the top of one course. It carries no round ID, since
// guests can read the previews but not the recordings.
type Leader struct {
	Rank     int32  `json:"rank"`
	Username string `json:"username"`
	Score    int32  `json:"score"`
	Mine     bool   `json:"mine"`
}

// Leaders previews every leaderboard with its first three places.
type Leaders struct {
	Overall []Total             `json:"overall"`
	Courses map[string][]Leader `json:"courses"`
}

func (s *Service) Leaders(ctx context.Context, viewer uuid.UUID) (Leaders, error) {
	overall, err := s.totals(ctx, viewer, 3)
	if err != nil {
		return Leaders{}, err
	}
	rows, err := s.db.GolfCourseLeaders(ctx, database.GolfCourseLeadersParams{Viewer: viewer, Courses: published()})
	if err != nil {
		return Leaders{}, err
	}
	leaders := Leaders{Overall: overall, Courses: map[string][]Leader{}}
	for _, course := range published() {
		leaders.Courses[course] = []Leader{}
	}
	for _, row := range rows {
		leaders.Courses[row.Course] = append(leaders.Courses[row.Course], Leader{Rank: row.Rank, Username: row.Username, Score: row.Score, Mine: row.Mine})
	}
	return leaders, nil
}

type Results struct {
	Rounds []database.GolfResultsRow `json:"rounds"`
	More   bool                      `json:"more"`
}

func (s *Service) Results(ctx context.Context, user uuid.UUID, course string, page int32) (Results, error) {
	if err := checkCourse(course); err != nil {
		return Results{}, err
	}
	// Read one extra row to avoid counting the player's entire history.
	const size = 25
	rows, err := s.db.GolfResults(ctx, database.GolfResultsParams{UserID: user, Course: course, SkipRows: (page - 1) * size})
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
