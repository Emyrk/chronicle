package httpmw

import "net/http"

// SecurityHeaders sets standard security headers on all responses. Embed
// pages skip X-Frame-Options; their CSP frame-ancestors names who may frame them.
func SecurityHeaders() func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			if !IsEmbedPath(r.URL.Path) {
				w.Header().Set("X-Frame-Options", "DENY")
			}
			w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
			next.ServeHTTP(w, r)
		})
	}
}
