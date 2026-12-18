package modern

import (
	"strconv"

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
