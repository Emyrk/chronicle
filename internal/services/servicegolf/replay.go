package servicegolf

import (
	"encoding/json"
	"errors"
	"math"

	golfcourse "github.com/Emyrk/chronicle/frontend/chronicle/src/pages/Golf"
)

// Bump when changing the published layout or simulation rules.
const Course = "rfc-v1"
const strokeLimit = 10

var ErrReplay = errors.New("invalid or incomplete golf replay")

type point struct{ X, Y float64 }
type hole struct{ Tee, Cup point }

func layout() []hole {
	var course struct{ Holes []hole }
	if err := json.Unmarshal([]byte(golfcourse.RagefireChasm), &course); err != nil || len(course.Holes) != 8 {
		panic("invalid embedded Ragefire Chasm course")
	}
	return course.Holes
}

type Replay struct {
	Ball   string   `json:"ball,omitempty"`
	Course string   `json:"course"`
	Holes  [][]Shot `json:"holes"`
}

type Shot struct {
	Club   string   `json:"club"`
	Power  int      `json:"power"`
	Aim    *float64 `json:"aim"`
	Loft   *int     `json:"loft"`
	Result string   `json:"result"`
	// World x, height, z. The next lie follows from this result or the last
	// safe lie on a penalty. Clients cannot independently set shot origins.
	End []*float64 `json:"end"`
}

func (s Shot) valid() bool {
	if s.Power < 5 || s.Power > 100 || s.Aim == nil || math.Abs(*s.Aim) > 2*math.Pi || s.Loft == nil || len(s.End) != 3 {
		return false
	}
	for _, v := range s.End {
		if v == nil || math.Abs(*v) > 2048 {
			return false
		}
	}
	switch s.Club {
	case "Putter":
		return *s.Loft == 0
	case "7-iron", "Wedge", "Driver":
		return *s.Loft >= 5 && *s.Loft <= 75
	}
	return false
}

// score checks the shape and rules of a round. It deliberately does not
// reproduce terrain physics. A plausible fabricated shot can pass these checks.
func (r Replay) score(holes []hole) (int32, error) {
	if r.Ball != "" && r.Ball != standardBall && r.Ball != slipperyBall {
		return 0, ErrReplay
	}
	if r.Course != Course || len(r.Holes) != len(holes) {
		return 0, ErrReplay
	}
	var total int32
	for i, shots := range r.Holes {
		h := holes[i]
		radius := math.Max(125, math.Hypot(h.Tee.X-h.Cup.X, h.Tee.Y-h.Cup.Y)+35)
		done := false
		var strokes int32
		for _, shot := range shots {
			if done || !shot.valid() {
				return 0, ErrReplay
			}
			distance := math.Hypot(*shot.End[0]-h.Cup.X, *shot.End[2]-h.Cup.Y)
			strokes++
			switch shot.Result {
			case "lava", "lost":
				strokes = min(strokes+1, strokeLimit)
			case "sunk":
				if distance > 0.38 {
					return 0, ErrReplay
				}
				done = true
			case "ready":
				if distance > radius {
					return 0, ErrReplay
				}
			default:
				return 0, ErrReplay
			}
			done = done || strokes == strokeLimit
		}
		if !done {
			return 0, ErrReplay
		}
		total += strokes
	}
	return total, nil
}
