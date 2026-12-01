package httpmw

import "strings"

// EmbedPathPrefix marks the read-only pages that Chronicle's own sites may
// frame, such as the 3D replay behind the chronicleclassic.com hero. Every
// other page keeps refusing to be framed.
const EmbedPathPrefix = "/embed/"

// embedFrameAncestors lists who may frame an embed page: the landing site,
// and localhost so the landing's dev server can preview it.
const embedFrameAncestors = "https://chronicleclassic.com http://localhost:*"

// IsEmbedPath reports whether a request path is an embed page.
func IsEmbedPath(path string) bool {
	return strings.HasPrefix(path, EmbedPathPrefix)
}
