package httpmw

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"time"
)

const maxBodyCapture = 512

// statusWriter wraps http.ResponseWriter to capture the status code and
// the first maxBodyCapture bytes of the response body.
type statusWriter struct {
	http.ResponseWriter
	status        int
	wrote         bool
	body          []byte
	now           func() time.Time
	startedAt     time.Time
	timeToHeaders time.Duration
	bytesWritten  int64
	hijacked      bool
}

func (w *statusWriter) WriteHeader(code int) {
	if code >= 100 && code < 200 && code != http.StatusSwitchingProtocols {
		w.ResponseWriter.WriteHeader(code)
		return
	}
	if !w.wrote {
		w.timeToHeaders = w.now().Sub(w.startedAt)
		w.status = code
		w.wrote = true
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	if !w.wrote {
		w.timeToHeaders = w.now().Sub(w.startedAt)
		w.status = http.StatusOK
		w.wrote = true
	}
	if remaining := maxBodyCapture - len(w.body); remaining > 0 {
		capture := b
		if len(capture) > remaining {
			capture = capture[:remaining]
		}
		w.body = append(w.body, capture...)
	}
	n, err := w.ResponseWriter.Write(b)
	w.bytesWritten += int64(n)
	return n, err
}

// Hijack preserves WebSocket and other HTTP upgrade support through the logging wrapper.
func (w *statusWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	conn, rw, err := http.NewResponseController(w.ResponseWriter).Hijack()
	if err == nil {
		w.hijacked = true
	}
	return conn, rw, err
}

// FlushError preserves streaming support and records implicit response headers.
func (w *statusWriter) FlushError() error {
	if !w.wrote {
		w.WriteHeader(http.StatusOK)
	}
	return http.NewResponseController(w.ResponseWriter).Flush()
}

// Flush preserves http.Flusher for handlers that use it directly.
func (w *statusWriter) Flush() { _ = w.FlushError() }

// Unwrap supports http.ResponseController and middleware that check the inner writer.
func (w *statusWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

// Log500 logs uncanceled 500 responses and non-500 responses taking more than
// 15 seconds. Upgraded connections and event streams are excluded from slow logs.
func Log500(logger *slog.Logger) func(http.Handler) http.Handler {
	return logResponses(logger, time.Now)
}

func logResponses(logger *slog.Logger, now func() time.Time) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
			startedAt := now()
			sw := &statusWriter{ResponseWriter: rw, now: now, startedAt: startedAt}
			next.ServeHTTP(sw, r)
			duration := now().Sub(startedAt)
			if !sw.wrote && !sw.hijacked {
				sw.status = http.StatusOK
				sw.timeToHeaders = duration
			}
			logError := sw.status == http.StatusInternalServerError && r.Context().Err() == nil
			logSlow := sw.status != http.StatusInternalServerError && duration > 15*time.Second &&
				!sw.hijacked && sw.status != http.StatusSwitchingProtocols &&
				!strings.HasPrefix(strings.ToLower(sw.Header().Get("Content-Type")), "text/event-stream")
			if !logError && !logSlow {
				return
			}
			attrs := []slog.Attr{
				slog.String("method", r.Method),
				slog.String("path", r.URL.Path),
				slog.Int("status", sw.status),
				slog.Duration("duration", duration),
				slog.Duration("time_to_headers", sw.timeToHeaders),
				slog.Int64("bytes_written", sw.bytesWritten),
				slog.Bool("canceled", r.Context().Err() != nil),
				slog.String("cf_ray", r.Header.Get("CF-Ray")),
				slog.String("railway_request_id", r.Header.Get("X-Railway-Request-Id")),
			}
			if logSlow {
				logger.LogAttrs(r.Context(), slog.LevelWarn, "slow http response", attrs...)
			}
			// Client disconnects cancel the request context and can surface as database
			// "conn closed" errors. There is no server failure to report in that case.
			if logError {
				body := sw.body
				// Decompress gzip body so error messages are readable in logs.
				if len(body) >= 2 && body[0] == 0x1f && body[1] == 0x8b {
					if gr, err := gzip.NewReader(bytes.NewReader(body)); err == nil {
						if decompressed, err := io.ReadAll(gr); err == nil {
							body = decompressed
						}
						_ = gr.Close()
					}
				}
				bodyText := strings.TrimSpace(string(body))
				logger.LogAttrs(r.Context(), slog.LevelError, fmt.Sprintf(
					"returned 500: %s %s after %s: %s",
					r.Method, r.URL.Path, duration.Round(time.Millisecond), bodyText,
				),
					append(attrs, slog.String("body", bodyText))...,
				)
			}
		})
	}
}
