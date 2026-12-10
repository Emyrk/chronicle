package instances

import (
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/database"
)

// Map IDs and names come from wowf 1.60.1.71346 Map.db2. Boss identities
// are provisional Forever database/criteria matches, not release-log validation.
// See docs/forever-level-60-raids.md for sources and unresolved completion rules.
var (
	BarrowDeepsFactory = &CommonFactory{
		Name:          "The Barrow Deeps",
		Category:      InstanceCategoryRaid,
		ZoneNames:     []string{"the barrow deeps", "barrow deeps"},
		InstanceTypes: []string{"raid"},
		MapIDs:        []uint32{3052},
		Hostiles:      FromMapFunc(BarrowDeepsHostiles),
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
		Hostiles:      FromMapFunc(HyjalSummitHostiles),
		BossCount: func(database.WoWFlavor) *int {
			count := 13
			return &count
		},
	}
)

func BarrowDeepsHostiles(flavor database.WoWFlavor) map[uint32]Identity {
	if !flavor.Has(database.FlavorWoWForever) {
		return map[uint32]Identity{}
	}
	return map[uint32]Identity{
		259867: {Name: "Chillhowl", EncounterName: "Chillhowl", Affiliation: types.AffiliationHostile, Boss: true},
		259902: {Name: "Khalith the Dreadspinner", EncounterName: "Khalith the Dreadspinner", Affiliation: types.AffiliationHostile, Boss: true},
		259907: {Name: "Amethrax", EncounterName: "Amethrax", Affiliation: types.AffiliationHostile, Boss: true},
		// Paired completion is unresolved; neither actor's death alone should end the encounter.
		259905: {Name: "Ravus", EncounterName: "Ravus and Darlissa", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		259906: {Name: "Darlissa", EncounterName: "Ravus and Darlissa", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		259904: {Name: "Elder Tangleclaw", EncounterName: "Elder Tangleclaw", Affiliation: types.AffiliationHostile, Boss: true},
		259866: {Name: "Well of Sorrow", EncounterName: "Well of Sorrow", Affiliation: types.AffiliationHostile, Boss: true},
		259911: {Name: "Del'lynar Songwood", EncounterName: "Del'lynar Songwood", Affiliation: types.AffiliationHostile, Boss: true},
		259912: {Name: "Sonya Darkhallow", EncounterName: "Sonya Darkhallow", Affiliation: types.AffiliationHostile, Boss: true},
	}
}

func HyjalSummitHostiles(flavor database.WoWFlavor) map[uint32]Identity {
	if !flavor.Has(database.FlavorWoWForever) {
		return map[uint32]Identity{}
	}
	return map[uint32]Identity{
		249790: {Name: "Bandalar, Summit Guardian", EncounterName: "Bandalar", Affiliation: types.AffiliationHostile, Boss: true},
		250070: {Name: "Old Gloomlurker", EncounterName: "Old Gloomlurker", Affiliation: types.AffiliationHostile, Boss: true},
		250077: {Name: "Kathris", EncounterName: "Kathris the Haunted", Affiliation: types.AffiliationHostile, Boss: true},
		253861: {Name: "Elder Minderel", EncounterName: "Elder Minderel", Affiliation: types.AffiliationHostile, Boss: true},
		// Membership/completion is unresolved; one actor dying must not end the encounter.
		250082: {Name: "Elder Sendariel", EncounterName: "Council of Thorns", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		250079: {Name: "Valdrus Blackthorne", EncounterName: "The Wild King", Affiliation: types.AffiliationHostile, Boss: true},
		250076: {Name: "Ancient of Decay", EncounterName: "Ancient of Decay", Affiliation: types.AffiliationHostile, Boss: true},
		257638: {Name: "Sylvestris Dusksong", EncounterName: "Sylvestris Dusksong", Affiliation: types.AffiliationHostile, Boss: true},
		250075: {Name: "Gharalis the Abyssal", EncounterName: "Gharalis the Abyssal", Affiliation: types.AffiliationHostile, Boss: true},
		249787: {Name: "Anara Chillwind", EncounterName: "Anara Chillwind", Affiliation: types.AffiliationHostile, Boss: true},
		250074: {Name: "Tracker Stillwind", EncounterName: "Tracker Stillwind", Affiliation: types.AffiliationHostile, Boss: true},
		250078: {Name: "Nythus the Dreambound", EncounterName: "Nythus the Dreambound", Affiliation: types.AffiliationHostile, Boss: true},
	}
}
