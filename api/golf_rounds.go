package api

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"github.com/Emyrk/chronicle/api/chronauth"
	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/api/httpmw"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz/policy"
	"github.com/Emyrk/chronicle/internal/services/servicegolf"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (api *API) golfRoutes(r chi.Router) {
	golf := servicegolf.New(database.New(api.Opts.Pool))
	r.Use(http.NewCrossOriginProtection().Handler)
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "private, no-store")
			next.ServeHTTP(w, r)
		})
	})
	r.With(api.Auth.Authenticated(true)).Get("/leaderboard", func(w http.ResponseWriter, r *http.Request) {
		state := chronauth.AuthenticationState(r)
		if state == nil || state.Error != nil || state.Claims == nil {
			rows, err := golf.Leaderboard(r.Context(), uuid.Nil, golfCourse(r))
			type standing struct {
				Username string `json:"username"`
				Score    int32  `json:"score"`
			}
			public := make([]standing, 0, len(rows))
			for _, row := range rows {
				public = append(public, standing{Username: row.Username, Score: row.Score.Int32})
			}
			golfResponse(w, r, public, err)
			return
		}
		rows, err := golf.Leaderboard(r.Context(), golfUser(r), golfCourse(r))
		if rows == nil {
			rows = []database.GolfLeaderboardRow{}
		}
		golfResponse(w, r, rows, err)
	})

	r.With(api.Auth.Authenticated(true)).Get("/leaderboard/total", func(w http.ResponseWriter, r *http.Request) {
		rows, err := golf.TotalLeaderboard(r.Context(), golfViewer(r))
		golfResponse(w, r, rows, err)
	})
	r.With(api.Auth.Authenticated(true)).Get("/leaderboard/top", func(w http.ResponseWriter, r *http.Request) {
		leaders, err := golf.Leaders(r.Context(), golfViewer(r))
		golfResponse(w, r, leaders, err)
	})

	r = r.With(api.Auth.Authenticated(false))
	r.Get("/status", func(w http.ResponseWriter, r *http.Request) {
		status, err := golf.Status(r.Context(), golfUser(r))
		golfResponse(w, r, status, err)
	})
	r.Post("/rounds", func(w http.ResponseWriter, r *http.Request) {
		round, err := golf.Start(r.Context(), golfUser(r), golfCourse(r))
		golfResponse(w, r, round, err)
	})
	r.Get("/results", func(w http.ResponseWriter, r *http.Request) {
		page := 1
		if value := r.URL.Query().Get("page"); value != "" {
			var err error
			page, err = strconv.Atoi(value)
			if err != nil || page < 1 || page > 1000000 {
				httpapi.Write(r.Context(), w, http.StatusBadRequest, chroniclesdk.Response{Message: "Invalid results page."})
				return
			}
		}
		results, err := golf.Results(r.Context(), golfUser(r), golfCourse(r), int32(page))
		golfResponse(w, r, results, err)
	})
	r.Get("/rounds/{id}", golfID(func(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
		recording, err := golf.Recording(r.Context(), id)
		golfResponse(w, r, recording, err)
	}))
	r.Post("/rounds/{id}/abort", golfAction(golf.Abort))
	r.Post("/rounds/{id}/report", golfAction(golf.Report))
	r.Post("/rounds/{id}/finish", golfID(func(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
		r.Body = http.MaxBytesReader(w, r.Body, 32<<10)
		var replay servicegolf.Replay
		if !httpapi.ReadStrict(r.Context(), w, r, &replay) {
			return
		}
		score, err := golf.Finish(r.Context(), golfUser(r), id, replay)
		golfResponse(w, r, map[string]int32{"score": score}, err)
	}))
	r.Route("/admin", func(r chi.Router) {
		r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User))
		r.Get("/reports", func(w http.ResponseWriter, r *http.Request) {
			rows, err := golf.Reports(r.Context())
			if rows == nil {
				rows = []database.GolfReportsRow{}
			}
			golfResponse(w, r, rows, err)
		})
		r.Post("/rounds/{id}/invalidate", golfAction(func(ctx context.Context, _, id uuid.UUID) error { return golf.Invalidate(ctx, id) }))
		ban := golfID(func(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
			golfResponse(w, r, nil, golf.SetBan(r.Context(), golfUser(r), id, r.Method == http.MethodPut))
		})
		r.Put("/bans/{id}", ban)
		r.Delete("/bans/{id}", ban)
	})
}

func golfUser(r *http.Request) uuid.UUID {
	return chronauth.MustAuthenticatedClaims(r.Context()).Subject
}

// golfViewer is the signed-in player, or nil for a guest.
func golfViewer(r *http.Request) uuid.UUID {
	if state := chronauth.AuthenticationState(r); state != nil && state.Error == nil && state.Claims != nil {
		return golfUser(r)
	}
	return uuid.Nil
}

// Clients that predate course selection omit the course and get the original.
func golfCourse(r *http.Request) string {
	if course := r.URL.Query().Get("course"); course != "" {
		return course
	}
	return servicegolf.DefaultCourse
}

func golfID(next func(http.ResponseWriter, *http.Request, uuid.UUID)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			httpapi.Write(r.Context(), w, 400, chroniclesdk.Response{Message: "Invalid ID."})
			return
		}
		next(w, r, id)
	}
}

func golfAction(fn func(context.Context, uuid.UUID, uuid.UUID) error) http.HandlerFunc {
	return golfID(func(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
		golfResponse(w, r, nil, fn(r.Context(), golfUser(r), id))
	})
}

func golfResponse(w http.ResponseWriter, r *http.Request, value any, err error) {
	var status int
	switch {
	case err == nil:
		if value == nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		httpapi.Write(r.Context(), w, http.StatusOK, value)
		return
	case errors.Is(err, servicegolf.ErrReplay):
		status = http.StatusBadRequest
		err = servicegolf.ErrReplay
	case errors.Is(err, servicegolf.ErrCourse):
		status = http.StatusBadRequest
		err = servicegolf.ErrCourse
	case errors.Is(err, servicegolf.ErrBanned):
		status = http.StatusForbidden
		err = servicegolf.ErrBanned
	case errors.Is(err, servicegolf.ErrLimit):
		status = http.StatusTooManyRequests
		err = servicegolf.ErrLimit
	case errors.Is(err, servicegolf.ErrClosed), errors.Is(err, pgx.ErrNoRows):
		status = http.StatusNotFound
		err = servicegolf.ErrClosed
	default:
		httpapi.InternalServerError(w, nil)
		return
	}
	httpapi.Write(r.Context(), w, status, chroniclesdk.Response{Message: err.Error()})
}
