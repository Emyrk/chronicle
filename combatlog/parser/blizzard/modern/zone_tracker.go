package modern

import (
	"strconv"
	"strings"
)

// zoneTracker keeps the current CLEU zone arguments and copy together. Only
// Forever readers enable raid inference. Other readers only track dungeon resets.
type zoneTracker struct {
	zoneArgs []string
	copyID   string
	forever  *foreverZoneDetector
	source   zoneSource
}

func (r *zoneTracker) set(args []string, source zoneSource) {
	if len(args) == 0 || len(r.zoneArgs) == 0 || args[0] != r.zoneArgs[0] {
		r.copyID = ""
	}
	r.zoneArgs = args
	r.source = source
}

func (r *zoneTracker) native(prefix string, args []string) string {
	r.set(args, nativeEvidence)
	if r.forever != nil && len(args) == 3 && args[2] == "0" {
		r.source = outdoor
		if raid := r.forever.raids[args[0]]; raid != nil {
			r.recoverZone(prefix, args, raid, mapEvidence)
		}
	}
	return r.zoneChangeLine(prefix)
}

func (r *zoneTracker) isRaid() bool { return r.forever != nil && r.forever.raids[r.zoneArgs[0]] != nil }

// zoneChangeLine renders the current zone, appending the observed copy ID.
func (r *zoneTracker) zoneChangeLine(prefix string) string {
	args := r.zoneArgs
	if r.copyID != "" {
		args = append(append([]string{}, args...), r.copyID)
	}
	return prefix + "BLIZZARD_ZONE_CHANGE," + strings.Join(args, ",")
}

// observeCopy returns a synthetic zone change when a creature GUID reveals a
// new copy of the current zone's map. Creature GUIDs are
// Creature-0-server-map-copy-entry-spawn; pets are ignored because they keep
// the copy they were summoned in. Open-world maps also have copy IDs that
// change with sharding, so only instanced zones are considered.
func (r *zoneTracker) observeCopy(prefix string, args []string) string {
	missing := r.forever != nil && r.source == outdoor
	if !missing && (len(r.zoneArgs) < 3 || (r.zoneArgs[2] != "1" && !r.isRaid())) {
		return ""
	}
	for _, i := range []int{0, 4} {
		raw := args[i]
		if !strings.HasPrefix(raw, "Creature-") {
			continue
		}
		parts := strings.Split(raw, "-")
		if len(parts) != 7 || parts[4] == "" {
			continue
		}
		if missing {
			raid := r.forever.raids[parts[3]]
			const hostileReaction = 0x40
			flags, err := strconv.ParseUint(args[i+2], 0, 32)
			if raid == nil || err != nil || flags&hostileReaction == 0 {
				continue
			}
			r.recoverZone(prefix, r.zoneArgs, raid, creatureEvidence)
		}
		if parts[3] != r.zoneArgs[0] || parts[4] == r.copyID {
			continue
		}
		r.copyID = parts[4]
		return r.zoneChangeLine(prefix)
	}
	return ""
}
