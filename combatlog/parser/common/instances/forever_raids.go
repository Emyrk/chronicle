package instances

import "github.com/Emyrk/chronicle/database"

// Map IDs and names come from wowf 1.60.1.71346 Map.db2. These factories
// recognize zones only: boss creature entries and completion conditions still
// need release-log evidence. See docs/forever-level-60-raids.md for the rosters
// and sources. Do not use the TBC Hyjal map or speculative NPC entries here.
var (
	BarrowDeepsFactory = &CommonFactory{
		Name:          "The Barrow Deeps",
		Category:      InstanceCategoryRaid,
		ZoneNames:     []string{"the barrow deeps", "barrow deeps"},
		InstanceTypes: []string{"raid"},
		MapIDs:        []uint32{3052},
		Hostiles:      FromMap(map[uint32]Identity{}),
		BossCount: func(database.WoWFlavor) *int {
			count := 8
			return &count
		},
	}

	HyjalSummitFactory = &CommonFactory{
		Name:          "Hyjal Summit",
		Category:      InstanceCategoryRaid,
		ZoneNames:     []string{"hyjal summit"},
		InstanceTypes: []string{"raid"},
		MapIDs:        []uint32{2981},
		Hostiles:      FromMap(map[uint32]Identity{}),
		BossCount: func(database.WoWFlavor) *int {
			count := 13
			return &count
		},
	}
)
