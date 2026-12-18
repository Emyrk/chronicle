package modern

import (
	"log/slog"
	"strconv"
	"strings"

	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/registry"
)

// Only infer a zone when one raid owns the map and declares exactly one
// numeric difficulty. A shared map or multiple raid modes need native records.
func foreverRaidZones(reg *registry.Registry) map[string][]string {
	zones := make(map[string][]string)
	for _, entry := range reg.Entries() {
		for _, id := range entry.MapIDs {
			key := strconv.FormatUint(uint64(id), 10)
			_, shared := zones[key]
			zones[key] = nil
			if shared || id == 0 || entry.MultiZone || entry.Category != instances.InstanceCategoryRaid {
				continue
			}
			for _, kind := range entry.InstanceTypes {
				if n, err := strconv.ParseUint(kind, 10, 32); err != nil || n == 0 {
					continue
				}
				if zones[key] != nil {
					zones[key] = nil
					break
				}
				zones[key] = []string{key, strconv.Quote(entry.Name), kind}
			}
		}
	}
	return zones
}

// A native instance always wins. Only a matching encounter can supersede
// an inferred map. Creature GUIDs can fill missing or outdoor zones only.
type zoneSource string

const (
	outdoor           zoneSource = ""
	creatureEvidence  zoneSource = "hostile_creature"
	mapEvidence       zoneSource = "raid_map"
	encounterEvidence zoneSource = "encounter_start"
	nativeEvidence    zoneSource = "native"
)

type foreverZoneDetector struct {
	logger *slog.Logger
	raids  map[string][]string
}

func (r *zoneTracker) encounter(prefix string, args []string) string {
	if r.forever == nil || len(args) < 5 || r.source == nativeEvidence || r.source == encounterEvidence {
		return ""
	}
	raid := r.forever.raids[args[4]]
	if raid == nil || raid[2] != args[2] {
		return ""
	}
	if len(r.zoneArgs) > 0 && r.zoneArgs[0] == raid[0] {
		r.source = encounterEvidence
		return ""
	}
	r.recoverZone(prefix, r.zoneArgs, raid, encounterEvidence)
	return r.zoneChangeLine(prefix)
}

func (r *zoneTracker) recoverZone(prefix string, previous, raid []string, reason zoneSource) {
	r.forever.logger.Debug("recovered Forever raid zone", "reason", reason, "event_time", strings.TrimSpace(prefix), "previous_zone", previous, "map_id", raid[0], "zone", strings.Trim(raid[1], `"`), "difficulty", raid[2])
	r.set(raid, reason)
}
