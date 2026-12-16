package instances

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestMoltenCoreDamageTargets(t *testing.T) {
	t.Parallel()
	bossOnly := rankings.DamageTargets{Mode: rankings.DamageTargetsBossOnly}
	entries := func(ids ...uint32) rankings.DamageTargets {
		return rankings.DamageTargets{Mode: rankings.DamageTargetsEntries, EntryIDs: ids}
	}
	common := map[string]rankings.DamageTargets{
		"Lucifron":                 entries(12118, 12119),
		"Magmadar":                 entries(11982),
		"Garr":                     entries(12057, 12099),
		"Shazzrah":                 bossOnly,
		"Baron Geddon":             bossOnly,
		"Sulfuron Harbinger":       entries(12098, 11662, 12143),
		"Golemagg the Incinerator": entries(11988, 11672),
		"Majordomo Executus":       entries(12018, 11663, 11664),
		"Ragnaros":                 entries(11502, 12143),
	}
	for _, tc := range []struct {
		name   string
		flavor database.WoWFlavor
		extra  map[string]rankings.DamageTargets
	}{
		{name: "vanilla", flavor: database.WoWFlavor{database.FlavorVanilla}, extra: map[string]rankings.DamageTargets{
			"Gehennas": entries(12259, 11661),
		}},
		{name: "turtle", flavor: database.WoWFlavor{database.FlavorTurtle}, extra: map[string]rankings.DamageTargets{
			"Incindis":                  entries(52145, 52146, 52148, 52149),
			"Basalthar & Smoldaris":     bossOnly,
			"Sorcerer-Thane Thaurissan": entries(57642, 57643),
		}},
		{name: "nightmare", flavor: database.WoWFlavor{database.FlavorNightmareOfUrsol}, extra: map[string]rankings.DamageTargets{
			"Incindis":                  entries(52145, 52146, 52148, 52149),
			"Basalthar & Smoldaris":     bossOnly,
			"Sorcerer-Thane Thaurissan": entries(57642, 57643),
		}},
		{name: "octowow", flavor: database.WoWFlavor{database.FlavorOctoWoW}, extra: map[string]rankings.DamageTargets{
			"Incindis":                  entries(52145, 52146, 52148, 52149),
			"Basalthar & Smoldaris":     bossOnly,
			"Sorcerer-Thane Thaurissan": entries(57642, 57643),
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			want := make(map[string]rankings.DamageTargets, len(common)+len(tc.extra))
			for name, rule := range common {
				want[name] = rule
			}
			for name, rule := range tc.extra {
				want[name] = rule
			}
			require.Equal(t, want, MoltenCoreFactory.FlavoredRankings(tc.flavor).DamageByEncounter)
		})
	}
}

func TestLowerTowerOfKarazhanDamageTargets(t *testing.T) {
	t.Parallel()

	for _, flavor := range []database.FlavorTag{
		database.FlavorNightmareOfUrsol,
		database.FlavorTurtle,
		database.FlavorOctoWoW,
		database.FlavorVanilla,
	} {
		t.Run(string(flavor), func(t *testing.T) {
			t.Parallel()

			rules := TowerOfKarazhanFactory.DerivedRankings["Lower Tower of Karazhan"](database.WoWFlavor{database.FlavorVanilla, flavor})
			if flavor != database.FlavorNightmareOfUrsol {
				require.Empty(t, rules.DamageByEncounter)
				return
			}

			bossOnly := rankings.DamageTargets{Mode: rankings.DamageTargetsBossOnly}
			require.Equal(t, map[string]rankings.DamageTargets{
				"Clawlord Howlfang": bossOnly,
				"Grizikil":          bossOnly,
				"Moroes":            bossOnly,
			}, rules.DamageByEncounter)
			for name := range rules.DamageByEncounter {
				require.Equal(t, bossOnly, rules.DurationTargets(name))
			}
			require.Equal(t, rankings.DamageTargets{}, rules.DurationTargets("Lord Blackwald II"))
			require.Equal(t, rankings.DamageTargets{}, rules.DurationTargets("Brood Queen Araxxna"))
			require.Empty(t, TowerOfKarazhanFactory.DerivedRankings["Upper Tower of Karazhan"](database.WoWFlavor{flavor}).DamageByEncounter)
		})
	}
}

func TestUpperTowerOfKarazhanRankedTimingExcludesEarlyTrash(t *testing.T) {
	t.Parallel()

	for _, flavor := range []database.FlavorTag{
		database.FlavorVanilla,
		database.FlavorTurtle,
		database.FlavorOctoWoW,
		database.FlavorNightmareOfUrsol,
	} {
		t.Run(string(flavor), func(t *testing.T) {
			t.Parallel()
			rules := TowerOfKarazhanFactory.DerivedRankings["Upper Tower of Karazhan"](database.WoWFlavor{flavor})
			require.Equal(t, map[string]rankings.DamageTargets{
				"King": {Mode: rankings.DamageTargetsEntries, EntryIDs: []uint32{
					59967, 59972, 49015, 59971, 49013, 59970, 49012, 59968, 49014, 59969, 59953,
				}},
				"Kruul": {Mode: rankings.DamageTargetsEntries, EntryIDs: []uint32{59991, 59990}},
			}, rules.DurationByEncounter)
			require.Empty(t, rules.DamageByEncounter, "damage targets remain unchanged")
			require.Equal(t, rankings.DamageTargets{}, rules.DurationTargets("Mephistroth"))

			for _, boss := range []struct {
				name  string
				entry uint32
			}{
				{name: "King", entry: 59967},
				{name: "Kruul", entry: 59991},
			} {
				t.Run(boss.name, func(t *testing.T) {
					t.Parallel()
					base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
					bossID := guid.GUID(0xF130000000000000 | uint64(boss.entry)<<24 | 1)
					trashID := guid.GUID(0xF130000000000000 | uint64(1)<<24 | 2)
					activity := func(start, end int, state period.EndState) []period.Period {
						return []period.Period{{
							Start:    &period.Moment{Timestamp: &messages.Damage{MessageBase: messages.Base(base.Add(time.Duration(start) * time.Second))}},
							End:      &period.Moment{Timestamp: &messages.Slain{MessageBase: messages.Base(base.Add(time.Duration(end) * time.Second))}},
							EndState: state,
						}}
					}
					// A pet or kiter engages trash first and keeps it active past the boss kill.
					fight := encounter.Fight{
						Start: base, End: base.Add(120 * time.Second),
						Hostiles: map[guid.GUID]encounter.CharacterFight{
							bossID:  {Activity: activity(30, 90, period.EndStateSlain)},
							trashID: {Activity: activity(0, 120, period.EndStateReset)},
						},
					}
					if boss.name == "Kruul" {
						// Nether Infernals count, unlike unrelated trash pulled by a kiter.
						infernalID := guid.GUID(0xF130000000000000 | uint64(59990)<<24 | 3)
						fight.Hostiles[infernalID] = encounter.CharacterFight{Activity: activity(20, 100, period.EndStateSlain)}
						window := rankings.RankingWindow(fight, rules.DurationTargets(boss.name), func(id guid.GUID) bool { return id == bossID })
						require.Equal(t, &encounter.RankingWindow{Start: base.Add(20 * time.Second), End: base.Add(100 * time.Second)}, window, "Nether Infernal activity counts toward ranked timing")
						delete(fight.Hostiles, infernalID)
					}
					if boss.name == "King" {
						// Chess pieces are fought before direct King combat.
						fight.Hostiles[bossID] = encounter.CharacterFight{Activity: activity(60, 90, period.EndStateSlain)}
						for _, entry := range []uint32{59972, 49015, 59971, 49013, 59970, 49012, 59968, 49014, 59969, 59953} {
							pieceID := guid.GUID(0xF130000000000000 | uint64(entry)<<24 | 3)
							fight.Hostiles[pieceID] = encounter.CharacterFight{Activity: activity(30, 60, period.EndStateSlain)}
							window := rankings.RankingWindow(fight, rules.DurationTargets(boss.name), func(id guid.GUID) bool { return id == bossID })
							require.Equal(t, &encounter.RankingWindow{Start: base.Add(30 * time.Second), End: base.Add(90 * time.Second)}, window, "chess piece %d must start ranked timing", entry)
							delete(fight.Hostiles, pieceID)
						}
						fight.Hostiles[bossID] = encounter.CharacterFight{Activity: activity(30, 90, period.EndStateSlain)}
					}
					window := rankings.RankingWindow(fight, rules.DurationTargets(boss.name), func(id guid.GUID) bool { return id == bossID })
					require.Equal(t, &encounter.RankingWindow{Start: base.Add(30 * time.Second), End: base.Add(90 * time.Second)}, window)
					require.Equal(t, base, fight.Start, "the full encounter is preserved")
					require.Equal(t, base.Add(120*time.Second), fight.End)
				})
			}
		})
	}
}

func TestBlackwingLairDamageTargets(t *testing.T) {
	t.Parallel()

	rules := BlackwingLairFactory.FlavoredRankings(database.WoWFlavor{database.FlavorVanilla})
	require.Equal(t, map[string]rankings.DamageTargets{
		"Broodlord Lashlayer":   {Mode: rankings.DamageTargetsBossOnly},
		"Chromaggus":            {Mode: rankings.DamageTargetsBossOnly},
		"Firemaw":               {Mode: rankings.DamageTargetsBossOnly},
		"Razorgore the Untamed": {Mode: rankings.DamageTargetsEntries, EntryIDs: []uint32{12435}},
	}, rules.DamageByEncounter)
}

func TestBlackwingLairRazorgoreDurationRule(t *testing.T) {
	t.Parallel()
	for _, flavor := range []database.FlavorTag{database.FlavorVanilla, database.FlavorNightmareOfUrsol, database.FlavorVanillaPlus} {
		t.Run(string(flavor), func(t *testing.T) {
			t.Parallel()
			rules := BlackwingLairFactory.FlavoredRankings(database.WoWFlavor{database.FlavorVanilla, flavor})
			want := rankings.DamageTargets{PhaseKey: "razorgore_p2"}
			if flavor == database.FlavorVanilla {
				want = rankings.DamageTargets{}
			}
			require.Equal(t, want, rules.DurationTargets("Razorgore the Untamed"))
			require.Equal(t, rankings.DamageTargets{Mode: rankings.DamageTargetsBossOnly}, rules.DurationTargets("Broodlord Lashlayer"))
			require.Equal(t, rankings.DamageTargets{Mode: rankings.DamageTargetsBossOnly}, rules.DurationTargets("Chromaggus"))
		})
	}
}

func TestLevel60Cap(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name   string
		flavor database.WoWFlavor
		capped bool
	}{
		{name: "vanilla", flavor: database.WoWFlavor{database.FlavorVanilla}},
		{name: "tbc", flavor: database.WoWFlavor{database.FlavorTBC}, capped: true},
		{name: "wrath", flavor: database.WoWFlavor{database.FlavorWrath}, capped: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			requirement := Level60Cap(tc.flavor)
			if !tc.capped {
				require.Nil(t, requirement)
				return
			}

			require.NotNil(t, requirement)
			require.Equal(t, int32(0), requirement.MinLevel)
			require.Equal(t, int32(60), requirement.MaxLevel)
		})
	}
}

func TestDeadminesNightmareSpeedrunRequirements(t *testing.T) {
	t.Parallel()

	vanilla := DeadminesFactory.FlavoredRankings(database.WoWFlavor{database.FlavorVanilla})
	require.NotNil(t, vanilla)
	require.NotNil(t, vanilla.Speedrun)
	require.NotContains(t, vanilla.Speedrun.Requirements, rankings.SpeedrunRequirement{
		Name: "Masterpiece Harvester", EntryIDs: []uint32{61963}, Count: 1, Category: rankings.SpeedrunCategoryBosses,
	})

	nightmare := DeadminesFactory.FlavoredRankings(database.WoWFlavor{
		database.FlavorVanilla,
		database.FlavorNightmareOfUrsol,
	})
	require.NotNil(t, nightmare)
	require.NotNil(t, nightmare.Speedrun)
	require.Contains(t, nightmare.Speedrun.Requirements, rankings.SpeedrunRequirement{
		Name: "Masterpiece Harvester", EntryIDs: []uint32{61963}, Count: 1, Category: rankings.SpeedrunCategoryBosses,
	})
}

func TestVanillaPlusScarletMonasterySpeedrunRequirements(t *testing.T) {
	t.Parallel()

	rules := ScarletMonasteryArmoryVPRaid.FlavoredRankings(database.WoWFlavor{database.FlavorVanillaPlus})
	require.NotNil(t, rules)
	require.NotNil(t, rules.Speedrun)
	require.Nil(t, rules.Speedrun.LevelRange)
	require.Equal(t, []rankings.SpeedrunRequirement{
		{Name: "Loksey", EntryIDs: []uint32{25225}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Brother Michael", EntryIDs: []uint32{25221}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Brigitte Abbendis", EntryIDs: []uint32{25229}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Fairbanks", EntryIDs: []uint32{25222}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Doan", EntryIDs: []uint32{25223}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Vishas", EntryIDs: []uint32{25224}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Herod", EntryIDs: []uint32{25226}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Sally Whitemane", EntryIDs: []uint32{25228}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Renault Mograine", EntryIDs: []uint32{25227}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
	}, rules.Speedrun.Requirements)
}

func TestZulGurubRankedDurationTargets(t *testing.T) {
	t.Parallel()

	for _, flavor := range []database.FlavorTag{
		database.FlavorVanilla,
		database.FlavorTurtle,
		database.FlavorOctoWoW,
		database.FlavorNightmareOfUrsol,
		database.FlavorVanillaPlus,
	} {
		t.Run(string(flavor), func(t *testing.T) {
			t.Parallel()

			rules := ZulGurubFactory.FlavoredRankings(database.WoWFlavor{flavor})
			require.Equal(t, rankings.DamageTargets{Mode: rankings.DamageTargetsBossOnly}, rules.DurationTargets("Gahz'ranka"))
			// Ranked timing includes both Mandokir and Ohgan (14988).
			require.Equal(t, rankings.DamageTargets{Mode: rankings.DamageTargetsEntries, EntryIDs: []uint32{11382, 14988}}, rules.DurationTargets("Bloodlord Mandokir"))
			require.Equal(t, rankings.DamageTargets{}, rules.DurationTargets("Hakkar"))
			require.Empty(t, rules.DamageByEncounter)
		})
	}
}

func TestZulGurubSpeedrunDoesNotRequireHighPriests(t *testing.T) {
	t.Parallel()

	base := []rankings.SpeedrunRequirement{
		{Name: "Bloodlord Mandokir", EntryIDs: []uint32{11382}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Jin'do the Hexxer", EntryIDs: []uint32{11380}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		{Name: "Hakkar", EntryIDs: []uint32{14834}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
	}
	vanillaPlus := append(append([]rankings.SpeedrunRequirement{}, base...),
		rankings.SpeedrunRequirement{Name: "Azus the Bloodseeker", EntryIDs: []uint32{25031}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
		rankings.SpeedrunRequirement{Name: "The Nameless Hermit", EntryIDs: []uint32{25030}, Count: 1, Category: rankings.SpeedrunCategoryBosses},
	)
	for _, tc := range []struct {
		name     string
		flavor   database.WoWFlavor
		expected []rankings.SpeedrunRequirement
	}{
		{name: "vanilla", flavor: database.WoWFlavor{database.FlavorVanilla}, expected: base},
		{name: "vanilla plus", flavor: database.WoWFlavor{database.FlavorVanillaPlus}, expected: vanillaPlus},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			rules := ZulGurubFactory.FlavoredRankings(tc.flavor)
			require.NotNil(t, rules)
			require.NotNil(t, rules.Speedrun)
			require.Equal(t, tc.expected, rules.Speedrun.Requirements)
		})
	}
}

func TestEmeraldSanctumRankingsWithoutSpeedrun(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla}
	rules := EmeraldSanctumFactory.FlavoredRankings(flavor)
	require.NotNil(t, rules)
	require.Nil(t, rules.Speedrun)
	require.Equal(t, []string{
		"Erennius",
		"Solnius",
		"Solnius (Hard Mode)",
	}, EmeraldSanctumFactory.ProgressionBosses(flavor))
}

func TestVanillaRaidLevel60Caps(t *testing.T) {
	t.Parallel()

	factories := []*CommonFactory{
		MoltenCoreFactory,
		OnyxiaFactory,
		ZulGurubFactory,
		TempleOfAhnQirajFactory,
		RuinsOfAhnQirajFactory,
		BlackwingLairFactory,
		NaxxramasFactory,
	}

	for _, factory := range factories {
		factory := factory
		t.Run(factory.Name, func(t *testing.T) {
			t.Parallel()

			for _, flavor := range []database.FlavorTag{database.FlavorTBC, database.FlavorWrath} {
				rules := factory.FlavoredRankings(database.WoWFlavor{flavor})
				require.NotNil(t, rules)
				require.NotNil(t, rules.Speedrun)
				require.NotNil(t, rules.Speedrun.LevelRange, "flavor %q", flavor)
				require.Equal(t, int32(60), rules.Speedrun.LevelRange.MaxLevel, "flavor %q", flavor)
			}

			vanillaRules := factory.FlavoredRankings(database.WoWFlavor{database.FlavorVanilla})
			require.Nil(t, vanillaRules.Speedrun.LevelRange)
		})
	}
}
