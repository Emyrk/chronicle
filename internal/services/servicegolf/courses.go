package servicegolf

import (
	"encoding/json"
	"errors"
	"maps"
	"slices"

	golfcourse "github.com/Emyrk/chronicle/frontend/chronicle/src/pages/Golf"
)

// Published course versions. Change the version when a layout or the
// simulation rules change, so old scores and replays keep their own course.
const (
	RagefireChasm = "rfc-v1"
	Deadmines     = "deadmines-v1"

	// DefaultCourse answers clients that predate course selection.
	DefaultCourse = RagefireChasm
)

var ErrCourse = errors.New("unknown golf course")

// courses holds every course open to ranked play. The total leaderboard needs
// a score on each of them. Editor experiments must stay out of this list.
var courses = map[string][]hole{
	RagefireChasm: layout(golfcourse.RagefireChasm),
	Deadmines:     layout(golfcourse.Deadmines),
}

func layout(data string) []hole {
	var course struct{ Holes []hole }
	if err := json.Unmarshal([]byte(data), &course); err != nil || len(course.Holes) == 0 {
		panic("invalid embedded golf course")
	}
	return course.Holes
}

func published() []string {
	return slices.Sorted(maps.Keys(courses))
}

func checkCourse(course string) error {
	if _, ok := courses[course]; !ok {
		return ErrCourse
	}
	return nil
}
