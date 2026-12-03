package httpmw

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestSlowResponseLogging(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name                                          string
		duration                                      time.Duration
		status                                        int
		stream, flush, canceled, empty, informational bool
		wantLog                                       bool
	}{
		{name: "fast", duration: time.Second, status: 200},
		{name: "exact threshold", duration: 15 * time.Second, status: 200},
		{name: "above threshold", duration: 15*time.Second + time.Nanosecond, status: 200, wantLog: true},
		{name: "slow client error", duration: 16 * time.Second, status: 404, wantLog: true},
		{name: "empty implicit success", duration: 16 * time.Second, empty: true, wantLog: true},
		{name: "canceled success", duration: 16 * time.Second, status: 200, canceled: true, wantLog: true},
		{name: "canceled 500", duration: 16 * time.Second, status: 500, canceled: true},
		{name: "fast 500", duration: time.Second, status: 500, wantLog: true},
		{name: "slow 500 logged once", duration: 16 * time.Second, status: 500, wantLog: true},
		{name: "event stream", duration: time.Minute, status: 200, stream: true, flush: true},
		{name: "upgrade", duration: time.Minute, status: 101},
		{name: "flushed response", duration: 16 * time.Second, status: 200, flush: true, wantLog: true},
		{name: "early hints", duration: 16 * time.Second, status: 200, informational: true, wantLog: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var buf bytes.Buffer
			logger := slog.New(slog.NewJSONHandler(&buf, nil))
			now := time.Unix(0, 0)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			h := logResponses(logger, func() time.Time { return now })(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				if tc.canceled {
					cancel()
				}
				if tc.stream {
					w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
				}
				if tc.informational {
					w.WriteHeader(http.StatusEarlyHints)
				}
				now = now.Add(time.Second)
				if !tc.empty {
					if !tc.flush {
						w.WriteHeader(tc.status)
					} else {
						require.NoError(t, http.NewResponseController(w).Flush())
					}
					_, err := w.Write([]byte("ok"))
					require.NoError(t, err)
				}
				now = time.Unix(0, 0).Add(tc.duration)
			}))
			req := httptest.NewRequest(http.MethodGet, "/assets/fixture.js?token=secret", nil).WithContext(ctx)
			req.Header.Set("CF-Ray", "test-ray")
			req.Header.Set("X-Railway-Request-Id", "test-request")
			h.ServeHTTP(httptest.NewRecorder(), req)
			if !tc.wantLog {
				require.Empty(t, buf.String())
				return
			}
			require.Equal(t, 1, bytes.Count(buf.Bytes(), []byte("\n")))
			var entry map[string]any
			require.NoError(t, json.Unmarshal(buf.Bytes(), &entry))
			status := tc.status
			if tc.empty {
				status = 200
			}
			require.Equal(t, float64(status), entry["status"])
			require.Equal(t, float64(tc.duration), entry["duration"])
			require.Equal(t, tc.canceled, entry["canceled"])
			require.Equal(t, "test-ray", entry["cf_ray"])
			require.Equal(t, "test-request", entry["railway_request_id"])
			require.Equal(t, "/assets/fixture.js", entry["path"])
			require.NotContains(t, buf.String(), "secret")
			if tc.empty {
				require.Equal(t, float64(0), entry["bytes_written"])
				require.Equal(t, float64(tc.duration), entry["time_to_headers"])
			} else {
				require.Equal(t, float64(2), entry["bytes_written"])
				require.Equal(t, float64(time.Second), entry["time_to_headers"])
			}
			if status == 500 {
				require.Equal(t, "ERROR", entry["level"])
			} else {
				require.Equal(t, "WARN", entry["level"])
				require.NotContains(t, entry, "body")
			}
		})
	}
}

// successfulHijacker exercises upgraded connections without opening a socket.
type successfulHijacker struct{ *httptest.ResponseRecorder }

func (successfulHijacker) Hijack() (net.Conn, *bufio.ReadWriter, error) { return nil, nil, nil }

func TestSlowResponseHijacked(t *testing.T) {
	t.Parallel()
	var buf bytes.Buffer
	now := time.Unix(0, 0)
	handler := logResponses(slog.New(slog.NewJSONHandler(&buf, nil)), func() time.Time { return now })(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _, err := http.NewResponseController(w).Hijack()
		require.NoError(t, err)
		now = now.Add(time.Minute)
	}))
	handler.ServeHTTP(successfulHijacker{httptest.NewRecorder()}, httptest.NewRequest(http.MethodGet, "/ws", nil))
	require.Empty(t, buf.String())
}

func TestLogResponseImplicitHeaders(t *testing.T) {
	t.Parallel()
	var buf bytes.Buffer
	handler := Log500(slog.New(slog.NewJSONHandler(&buf, nil)))(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, err := w.Write([]byte("hello"))
		require.NoError(t, err)
	}))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/text", nil))
	require.Equal(t, "text/plain; charset=utf-8", rec.Header().Get("Content-Type"))
	require.Equal(t, "hello", rec.Body.String())
}
