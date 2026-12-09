package httpmw

import (
	"bufio"
	"compress/gzip"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/prometheus/client_golang/prometheus"
	dto "github.com/prometheus/client_model/go"
	"github.com/stretchr/testify/require"
)

func TestPrometheusMWLabelsRequestsByTenant(t *testing.T) {
	t.Parallel()

	registry := prometheus.NewRegistry()
	router := chi.NewRouter()
	router.Use(PrometheusMW(registry, func(*http.Request) string { return "epoch" }))
	router.Get("/api/external/v1/raidlogs/recent", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})

	response := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/api/external/v1/raidlogs/recent", nil)
	router.ServeHTTP(response, request)
	require.Equal(t, http.StatusNoContent, response.Code)

	families, err := registry.Gather()
	require.NoError(t, err)
	for _, familyName := range []string{
		"chronicle_api_requests_processed_total",
		"chronicle_api_request_latencies_seconds",
	} {
		family := metricFamily(t, families, familyName)
		require.Len(t, family.Metric, 1)
		labels := make(map[string]string, len(family.Metric[0].Label))
		for _, label := range family.Metric[0].Label {
			labels[label.GetName()] = label.GetValue()
		}
		require.Equal(t, map[string]string{
			"method": http.MethodGet,
			"path":   "/api/external/v1/raidlogs/recent",
			"tenant": "epoch",
		}, labels)
	}
}

func metricFamily(t *testing.T, families []*dto.MetricFamily, name string) *dto.MetricFamily {
	t.Helper()
	for _, family := range families {
		if family.GetName() == name {
			return family
		}
	}
	t.Fatalf("metric family %q not found", name)
	return nil
}

func TestPrometheusMWResponseBytesLabels(t *testing.T) {
	t.Parallel()
	registry := prometheus.NewRegistry()
	router := chi.NewRouter()
	router.Use(PrometheusMW(registry, func(r *http.Request) string { return r.Header.Get("X-Tenant") }))
	router.Route("/items", func(r chi.Router) {
		r.HandleFunc("/{id}", func(w http.ResponseWriter, r *http.Request) {
			if chi.URLParam(r, "id") == "empty" {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			_, err := io.WriteString(w, "abc")
			require.NoError(t, err)
			_, err = w.Write([]byte("de"))
			require.NoError(t, err)
		})
	})
	for _, req := range []struct{ method, id, tenant string }{
		{"GET", "1", "epoch"}, {"GET", "2", "epoch"},
		{"POST", "3", "epoch"}, {"GET", "4", "turtle"}, {"DELETE", "empty", "turtle"},
	} {
		r := httptest.NewRequest(req.method, "/items/"+req.id, nil)
		r.Header.Set("X-Tenant", req.tenant)
		router.ServeHTTP(httptest.NewRecorder(), r)
	}
	families, err := registry.Gather()
	require.NoError(t, err)
	family := metricFamily(t, families, "chronicle_api_response_bytes_total")
	require.Equal(t, dto.MetricType_COUNTER, family.GetType())
	require.Len(t, family.Metric, 4)
	got := map[string]float64{}
	for _, metric := range family.Metric {
		labels := map[string]string{}
		for _, label := range metric.Label {
			labels[label.GetName()] = label.GetValue()
		}
		require.Len(t, labels, 3)
		require.Equal(t, "/items/{id}", labels["path"])
		got[labels["method"]+"/"+labels["tenant"]] = metric.GetCounter().GetValue()
	}
	require.Equal(t, map[string]float64{"GET/epoch": 10, "POST/epoch": 5, "GET/turtle": 5, "DELETE/turtle": 0}, got)
	processed := metricFamily(t, families, "chronicle_api_requests_processed_total")
	var count float64
	for _, metric := range processed.Metric {
		count += metric.GetCounter().GetValue()
	}
	require.Equal(t, float64(5), count)
	require.Zero(t, metricFamily(t, families, "chronicle_api_concurrent_requests").Metric[0].GetGauge().GetValue())
}

func responseBytes(t *testing.T, registry *prometheus.Registry) float64 {
	t.Helper()
	families, err := registry.Gather()
	require.NoError(t, err)
	family := metricFamily(t, families, "chronicle_api_response_bytes_total")
	require.Len(t, family.Metric, 1)
	return family.Metric[0].GetCounter().GetValue()
}

func TestPrometheusMWResponseBytesCompression(t *testing.T) {
	t.Parallel()
	registry := prometheus.NewRegistry()
	router := chi.NewRouter()
	// Match API ordering: measurement must include the compressor's final close.
	router.Use(PrometheusMW(registry, func(*http.Request) string { return "epoch" }))
	router.Use(middleware.Compress(5, "text/plain"))
	body := strings.Repeat("compressible response body\n", 1024)
	router.Get("/compressed", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain")
		_, err := io.WriteString(w, body)
		require.NoError(t, err)
	})
	request := httptest.NewRequest(http.MethodGet, "/compressed", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	require.Equal(t, "gzip", recorder.Header().Get("Content-Encoding"))
	require.Less(t, recorder.Body.Len(), len(body))
	require.Equal(t, float64(recorder.Body.Len()), responseBytes(t, registry))
	reader, err := gzip.NewReader(recorder.Body)
	require.NoError(t, err)
	decoded, err := io.ReadAll(reader)
	require.NoError(t, err)
	require.NoError(t, reader.Close())
	require.Equal(t, body, string(decoded))
}

type partialResponseWriter struct {
	header http.Header
	err    error
}

func (w *partialResponseWriter) Header() http.Header       { return w.header }
func (*partialResponseWriter) WriteHeader(int)             {}
func (w *partialResponseWriter) Write([]byte) (int, error) { return 3, w.err }

func TestPrometheusMWResponseBytesPartialWrite(t *testing.T) {
	t.Parallel()
	registry := prometheus.NewRegistry()
	router := chi.NewRouter()
	router.Use(PrometheusMW(registry, func(*http.Request) string { return "epoch" }))
	writeErr := errors.New("partial write")
	router.Get("/partial", func(w http.ResponseWriter, _ *http.Request) {
		_, flush := w.(http.Flusher)
		require.False(t, flush)
		_, hijack := w.(http.Hijacker)
		require.False(t, hijack)
		n, err := w.Write([]byte("abcdef"))
		require.Equal(t, 3, n)
		require.ErrorIs(t, err, writeErr)
	})
	router.ServeHTTP(&partialResponseWriter{header: http.Header{}, err: writeErr}, httptest.NewRequest("GET", "/partial", nil))
	require.Equal(t, float64(3), responseBytes(t, registry))
}

type fancyResponseWriter struct {
	*httptest.ResponseRecorder
	readFromCalled, hijackCalled bool
	hijackErr                    error
}

func (w *fancyResponseWriter) ReadFrom(r io.Reader) (int64, error) {
	w.readFromCalled = true
	return io.Copy(w.ResponseRecorder, r)
}
func (w *fancyResponseWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	w.hijackCalled = true
	return nil, nil, w.hijackErr
}

func TestPrometheusMWResponseBytesInterfaces(t *testing.T) {
	t.Parallel()
	registry := prometheus.NewRegistry()
	router := chi.NewRouter()
	router.Use(PrometheusMW(registry, func(*http.Request) string { return "epoch" }))
	writer := &fancyResponseWriter{ResponseRecorder: httptest.NewRecorder(), hijackErr: errors.New("hijack sentinel")}
	router.Get("/stream", func(w http.ResponseWriter, _ *http.Request) {
		require.Implements(t, (*http.Flusher)(nil), w)
		require.Implements(t, (*http.Hijacker)(nil), w)
		require.Implements(t, (*io.ReaderFrom)(nil), w)
		// Hide WriterTo so io.Copy exercises the wrapper's ReaderFrom path.
		n, err := io.Copy(w, struct{ io.Reader }{strings.NewReader("stream")})
		require.NoError(t, err)
		require.Equal(t, int64(6), n)
		w.(http.Flusher).Flush()
		require.True(t, writer.Flushed)
		_, err = w.Write([]byte("tail"))
		require.NoError(t, err)
		_, _, err = w.(http.Hijacker).Hijack()
		require.ErrorIs(t, err, writer.hijackErr)
	})
	router.ServeHTTP(writer, httptest.NewRequest("GET", "/stream", nil))
	require.True(t, writer.readFromCalled)
	require.True(t, writer.hijackCalled)
	require.Equal(t, "streamtail", writer.Body.String())
	require.Equal(t, float64(10), responseBytes(t, registry))
}
