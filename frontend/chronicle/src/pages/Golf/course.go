// Package golfcourse shares the published layouts with the scoring service.
package golfcourse

import _ "embed"

//go:embed ragefire-chasm-course.json
var RagefireChasm string

//go:embed deadmines-course.json
var Deadmines string
