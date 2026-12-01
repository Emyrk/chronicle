package httpmw

import (
	"net/http"
	"strings"
)

// ContentSecurityPolicy sets the Content-Security-Policy header on all responses.
// Ad-enabled site responses permit HTTPS advertising resources because NitroPay
// can select demand partners dynamically. Other responses retain the strict policy.
// Embed pages never load ads, and only Chronicle's landing site may frame them.
func ContentSecurityPolicy(adsEnabled func(*http.Request) bool, additionalConnectSources ...string) func(next http.Handler) http.Handler {
	connectSources := ""
	for _, source := range additionalConnectSources {
		if source != "" {
			connectSources += " " + source
		}
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defaultSources := "default-src 'self'"
			httpsSource := ""
			scriptAdSources := ""
			styleAdSources := ""
			fontAdSources := ""
			mediaSources := "media-src 'self'"
			embed := IsEmbedPath(r.URL.Path)
			frameAncestors := "frame-ancestors 'none'"
			if embed {
				frameAncestors = "frame-ancestors " + embedFrameAncestors
			}
			if !embed && adsEnabled != nil && adsEnabled(r) {
				// NitroPay and its demand partners use resource hints whose requests
				// fall back to default-src instead of the type-specific directives.
				defaultSources += " https:"
				httpsSource = " https:"
				scriptAdSources = " 'unsafe-eval' https:"
				styleAdSources = " https:"
				fontAdSources = " https:"
				mediaSources = "media-src 'self' data: blob: https:"
			}

			// The local MCP connection follows client-side navigation, so its fixed
			// loopback origin must be allowed regardless of the initial document path.
			// Permit data connections only, not local scripts or arbitrary local ports.
			policy := strings.Join([]string{
				defaultSources,
				"script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://www.googletagmanager.com https://www.google-analytics.com https://www.youtube.com https://static.cloudflareinsights.com" + scriptAdSources,
				"style-src 'self' 'unsafe-inline'" + styleAdSources,
				"font-src 'self'" + fontAdSources,
				"img-src 'self' data: blob: https://www.googletagmanager.com https://cdn.brandfetch.io https://icons.chronicleclassic.com https://cdn.discordapp.com https://i.imgur.com https://avatars.githubusercontent.com" + httpsSource,
				mediaSources,
				"connect-src 'self' blob: http://127.0.0.1:17643 https://raw.githubusercontent.com https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com https://stats.g.doubleclick.net https://www.google.com https://icons.chronicleclassic.com https://models.chronicleclassic.com" + connectSources + httpsSource,
				"worker-src 'self' blob:",
				"frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com" + httpsSource,
				frameAncestors,
			}, "; ")

			w.Header().Set("Content-Security-Policy", policy)
			next.ServeHTTP(w, r)
		})
	}
}
