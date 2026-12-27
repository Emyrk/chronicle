package instances

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/database"
)

// Map IDs and names come from wowf 1.60.1.71346 Map.db2. Boss identities
// combine provisional Forever database/criteria matches and log observations.
// Hyjal's Council membership and Battalion controller are approved trial guesses.
// See docs/forever-level-60-raids.md for sources and unresolved completion rules.
var (
	BarrowDeepsFactory = &CommonFactory{
		Name:      "The Barrow Deeps",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"the barrow deeps", "barrow deeps"},
		// Forever's raw ZONE_CHANGE uses difficulty 243 for this raid.
		InstanceTypes: []string{"raid", "243"},
		MapIDs:        []uint32{3052},
		Hostiles:      FromMapFunc(BarrowDeepsHostiles),
		FlavoredRankings: func(flavor database.WoWFlavor) *rankings.Rankings {
			if !flavor.Has(database.FlavorWoWForever) {
				return nil
			}
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{Requirements: BarrowDeepsSpeedrunRequirements()},
			}
		},
		BossCount: func(database.WoWFlavor) *int {
			count := 8
			return &count
		},
	}

	HyjalSummitFactory = &CommonFactory{
		Name:      "Hyjal Summit",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"hyjal summit"},
		// Forever's raw ZONE_CHANGE uses difficulty 242 for this raid.
		InstanceTypes: []string{"raid", "242"},
		MapIDs:        []uint32{2981},
		Hostiles:      FromMapFunc(HyjalSummitHostiles),
		FlavoredRankings: func(flavor database.WoWFlavor) *rankings.Rankings {
			if !flavor.Has(database.FlavorWoWForever) {
				return nil
			}
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{Requirements: HyjalSummitSpeedrunRequirements()},
			}
		},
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
	hostile := map[uint32]Identity{
		259867: {Name: "Chillhowl", EncounterName: "Chillhowl", Affiliation: types.AffiliationHostile, Boss: true},
		259913: {Name: "Umbrinoth", EncounterName: "Umbrinoth", Affiliation: types.AffiliationHostile, Boss: true},
		// Khalith can die while Arrax survives and the group wipes. Neither death
		// alone completes this encounter. The second death does.
		259902: {Name: "Khalith the Dreadspinner", EncounterName: "Khalith the Dreadspinner", Affiliation: types.AffiliationHostile, Boss: true},
		271308: {Name: "Broodweaver Arrax", EncounterName: "Khalith the Dreadspinner", Affiliation: types.AffiliationHostile, Boss: true},
		259907: {Name: "Amethrax", EncounterName: "Amethrax", Affiliation: types.AffiliationHostile, Boss: true},
		// Paired completion is unresolved; neither actor's death alone should end the encounter.
		259905: {Name: "Ravus", EncounterName: "Ravus and Darlissa", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		259906: {Name: "Darlissa", EncounterName: "Ravus and Darlissa", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		259904: {Name: "Elder Tangleclaw", EncounterName: "Elder Tangleclaw", Affiliation: types.AffiliationHostile, Boss: true},
		259866: {Name: "Well of Sorrow", EncounterName: "Well of Sorrow", Affiliation: types.AffiliationHostile, Boss: true},
		259911: {Name: "Del'lynar Songwood", EncounterName: "Del'lynar Songwood", Affiliation: types.AffiliationHostile, Boss: true},
		259912: {Name: "Sonya Darkhallow", EncounterName: "Sonya Darkhallow", Affiliation: types.AffiliationHostile, Boss: true},
	}
	// Recorded hostile NPCs in combatlog-0a695ba8-2775-404c-a00d-c7396fc7bfd2.txt.
	// The fungal three have hostile flags and self-aura/cast evidence only;
	// this assigns affiliation, not special activity or encounter behavior.
	LoadAdds(hostile, map[uint32]string{
		260151: "Hoarfrost Revenant",
		260152: "Frost Elemental",
		260154: "Frost Giant",
		260433: "Fungal Abomination",
		260451: "Forlorn Sentinel",
		260452: "Phantom Druid",
		260455: "Doomed Naturalist",
		260456: "Spectral Wildkin",
		264891: "Corrupted Tear",
		265648: "Blistering Carbuncle",
		265713: "Fungal Brute",
		266590: "Deepscar Yeti",
		266592: "Deepscar Wendigo",
		266595: "Deepscar Seer",
		266598: "Deepscar Brute",
		266749: "Ice Elemental",
		271356: "Stone Giant",
		271381: "Rime Elemental",
		271408: "Fel Pollutant",
	})
	// Additional identities observed in combatlog-8757fa8b-609e-415a-aaf5-0f6aa72546d4.txt.
	// Coiled Gallows has hostile flags and takes damage. Recorded player
	// ownership does not make it a friendly guardian.
	LoadAdds(hostile, map[uint32]string{
		260575: "Deathvenom Spider",
		264341: "Coiled Gallows",
		265694: "Deathvenom Crawler",
		266586: "Deepfrost Weaver",
		266605: "Deepfrost Matriarch",
		266607: "Deepfrost Spiderling",
		267834: "Crystal Revenant",
	})
	// Summon-only utility objects, with no observed combat behavior.
	hostile[257480] = Identity{Name: "Traveler's Sign", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown}
	// Only self-casts/auras at 42 max health, no combat or deaths.
	hostile[273463] = Identity{Name: "Amethyst Wall", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown}
	// Neutral, level 1, max health 8; do not inherit Naxxramas's hostile Larva role.
	hostile[16068] = Identity{Name: "Larva", Category: unitdb.CategoryCritter, Affiliation: types.AffiliationUnknown}
	// Only cosmetic SPELL_SUMMON events were observed for these two creatures.
	// Do not turn them into combatants or infer guardian behavior from ownership.
	hostile[271410] = Identity{Name: "Cosmetic Pure Tear", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown}
	hostile[271414] = Identity{Name: "Cosmetic Tear", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown}
	// Level 1, max health 8, killed by a player; keep this critter scoped to this raid.
	hostile[266345] = Identity{Name: "Spider", Category: unitdb.CategoryCritter, Affiliation: types.AffiliationUnknown}
	return hostile
}

func (h *Hookable) isBattalion(marker *messages.EncounterBoundary) bool {
	return marker != nil && marker.EncounterID == 3339 && h.name == HyjalSummitFactory.Name && h.units.Flavor().Has(database.FlavorWoWForever)
}

// An opening heal or damage event can precede every recognized hostile.
// Wait for combat evidence so empty marker pairs do not create fights.
func (h *Hookable) startsBattalion(m messages.Message) bool {
	if h.FightActive() || !h.isBattalion(h.explicitEncounter) {
		return false
	}
	switch m.(type) {
	case *messages.Damage, *messages.Heal:
		return true
	}
	return false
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
		// Provisional Council membership approved for trial speedruns. One actor's
		// death must not end the shared encounter; validate against a full-clear log.
		250082: {Name: "Elder Sendariel", EncounterName: "Council of Thorns", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		250083: {Name: "Lady Starsong", EncounterName: "Council of Thorns", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		250084: {Name: "Baelin Ashleaf", EncounterName: "Council of Thorns", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		250085: {Name: "Mave Whisperwind", EncounterName: "Council of Thorns", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		// Encounter 3339 in UC76-EKPZ3hLPk7z ends after all three deaths.
		// The controller appears as an owner in advanced combat data.
		250081: {Name: "Vaelorian", EncounterName: "Time-Lost Battalion", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		250080: {Name: "Basaltus", EncounterName: "Time-Lost Battalion", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		261790: {Name: "Astraea", EncounterName: "Time-Lost Battalion", Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: true},
		264133: {Name: "Huntress", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		264134: {Name: "Dryad", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		264135: {Name: "Druid of the Claw", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		264137: {Name: "Archer", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		264138: {Name: "Treant Sapling", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		// This controller is a provisional completion proxy, not a confirmed
		// killable boss. If it never dies, speedruns intentionally stay incomplete.
		263564: {Name: "Time-Lost Battalion Controller", EncounterName: "Time-Lost Battalion", Affiliation: types.AffiliationHostile, Boss: true},
		250079: {Name: "Valdrus Blackthorne", EncounterName: "The Wild King", Affiliation: types.AffiliationHostile, Boss: true},
		250076: {Name: "Ancient of Decay", EncounterName: "Ancient of Decay", Affiliation: types.AffiliationHostile, Boss: true},
		257638: {Name: "Sylvestris Dusksong", EncounterName: "Sylvestris Dusksong", Affiliation: types.AffiliationHostile, Boss: true},
		250075: {Name: "Gharalis the Abyssal", EncounterName: "Gharalis the Abyssal", Affiliation: types.AffiliationHostile, Boss: true},
		249787: {Name: "Anara Chillwind", EncounterName: "Anara Chillwind", Affiliation: types.AffiliationHostile, Boss: true},
		250074: {Name: "Tracker Stillwind", EncounterName: "Tracker Stillwind", Affiliation: types.AffiliationHostile, Boss: true},
		250078: {Name: "Nythus the Dreambound", EncounterName: "Nythus the Dreambound", Affiliation: types.AffiliationHostile, Boss: true},
		// Observed creature templates in combatlog-2a68f70d-db5a-4063-947d-04c2d31739d8 (1).txt.
		// Hostile flags support affiliation, including self-aura-only Abominations.
		// Keep the remaining observed units ordinary. Council trial identities are
		// above; the relationship between Kathris 254472 and boss 250077 is unresolved.
		249823: {Name: "Treant", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile}, // Bandalar's Force of Nature (1250350)
		253745: {Name: "Steelbark Ancient", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		254472: {Name: "Kathris", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		256478: {Name: "Druid of the Claw", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		257495: {Name: "Mist-Forgotten Horror", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile}, // Old Gloomlurker's Beseech the Mists (1271853)
		262443: {Name: "Underdusk Frenzy", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		262445: {Name: "Ancient Crocolisk", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		263338: {Name: "Rotting Keeper", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		263407: {Name: "Spectral Mauler", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		263450: {Name: "Mistborn Ravager", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		265016: {Name: "Seeping Wretch", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		265018: {Name: "Sunless Atrocity", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		265113: {Name: "Foglurker", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		274411: {Name: "Fungus", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile}, // Ancient of Decay's Putrefaction (1315449); Spore Explosion (1315458)
		276781: {Name: "Abomination", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},

		// Both dealt and received damage in UC76-EKPZ3hLPk7z.
		265271: {Name: "Blackthorne Sentinel", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},
		265272: {Name: "Blackthorne Ranger", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile},

		// Category only. Do not start encounters from these observations.
		250073: {Name: "Ala'ro", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		254160: {Name: "Huntress Aelandra", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		254161: {Name: "Huntress Sylandris", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256470: {Name: "Ancient Protector", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256477: {Name: "Druid of the Talon", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256479: {Name: "Snow Giant", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256481: {Name: "Blackthorne Sentinel", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256490: {Name: "Blackthorne Huntress", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256500: {Name: "Elder Shardtooth", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256502: {Name: "Frostsaber", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256506: {Name: "Blackthorne Ranger", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		256819: {Name: "Fragmented Soul", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		260786: {Name: "Stone Giant", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		260787: {Name: "Elder Frostsaber", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		263294: {Name: "Priestess of the Moon", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		263298: {Name: "Dryad", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		270731: {Name: "Blackthorne Sentinel", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		270764: {Name: "Druid of the Talon", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
		270765: {Name: "Druid of the Claw", Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationUnknown},
	}
}
