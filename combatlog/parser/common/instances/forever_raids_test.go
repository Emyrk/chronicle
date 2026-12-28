package instances

import (
	"github.com/google/uuid"
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestForeverRaidProvisionalIdentities(t *testing.T) {
	t.Parallel()
	for _, raid := range []struct {
		factory *CommonFactory
		entries []struct {
			entry           uint32
			name, encounter string
			deferDeath      bool
		}
	}{
		{factory: BarrowDeepsFactory, entries: []struct {
			entry           uint32
			name, encounter string
			deferDeath      bool
		}{
			{259867, "Chillhowl", "Chillhowl", false},
			{259913, "Umbrinoth", "Umbrinoth", false},
			{259902, "Khalith the Dreadspinner", "Khalith the Dreadspinner", false},
			{271308, "Broodweaver Arrax", "Khalith the Dreadspinner", false},
			{259907, "Amethrax", "Amethrax", false},
			{259905, "Ravus", "Ravus and Darlissa", true},
			{259906, "Darlissa", "Ravus and Darlissa", true},
			{259904, "Elder Tangleclaw", "Elder Tangleclaw", false},
			{259866, "Well of Sorrow", "Well of Sorrow", false},
			{259911, "Del'lynar Songwood", "Del'lynar Songwood", false},
			{259912, "Sonya Darkhallow", "Sonya Darkhallow", false},
		}},
		{factory: HyjalSummitFactory, entries: []struct {
			entry           uint32
			name, encounter string
			deferDeath      bool
		}{
			{249790, "Bandalar, Summit Guardian", "Bandalar", false},
			{250081, "Vaelorian", "Time-Lost Battalion", true},
			{250080, "Basaltus", "Time-Lost Battalion", true},
			{261790, "Astraea", "Time-Lost Battalion", true},
			{263564, "Time-Lost Battalion Controller", "Time-Lost Battalion", false},
			{250070, "Old Gloomlurker", "Old Gloomlurker", false},
			{250077, "Kathris", "Kathris the Haunted", false},
			{253861, "Elder Minderel", "Elder Minderel", false},
			{250082, "Elder Sendariel", "Council of Thorns", true},
			{250083, "Lady Starsong", "Council of Thorns", true},
			{250084, "Baelin Ashleaf", "Council of Thorns", true},
			{250085, "Mave Whisperwind", "Council of Thorns", true},
			{250079, "Valdrus Blackthorne", "The Wild King", false},
			{250076, "Ancient of Decay", "Ancient of Decay", false},
			{257638, "Sylvestris Dusksong", "Sylvestris Dusksong", false},
			{250075, "Gharalis the Abyssal", "Gharalis the Abyssal", false},
			{249787, "Anara Chillwind", "Anara Chillwind", false},
			{250074, "Tracker Stillwind", "Tracker Stillwind", false},
			{250078, "Nythus the Dreambound", "Nythus the Dreambound", false},
		}},
	} {
		require.Nil(t, raid.factory.ProgressionBosses)
		for _, flavor := range []database.WoWFlavor{{database.FlavorWoWForever}, {database.FlavorVanilla, database.FlavorWoWForever}, {database.FlavorVanilla}, {database.FlavorTurtle}, {database.FlavorWrath}} {
			idf := raid.factory.Hostiles(flavor)
			units := unitdb.New(flavor)
			h := &Hookable{units: units, Identifier: idf}
			if flavor.Has(database.FlavorWoWForever) {
				bosses := 0
				for _, identity := range idf.HostileEntries() {
					if identity.Boss {
						bosses++
					}
				}
				require.Equal(t, len(raid.entries), bosses)
			} else {
				require.Empty(t, idf.HostileEntries())
			}
			for _, tc := range raid.entries {
				for _, high := range []uint64{0xF130000000000000, 0xF150000000000000, 0xF110000000000000, 0xF140000000000000} {
					id := guid.GUID(high | uint64(tc.entry)<<24 | 1)
					want := unitdb.CategoryUnknown
					identity := Identity{Affiliation: types.AffiliationUnknown}
					if flavor.Has(database.FlavorWoWForever) && (id.IsCreature() || id.IsVehicle()) {
						want = unitdb.CategoryOrdinary
						identity = Identity{Name: tc.name, EncounterName: tc.encounter, Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: tc.deferDeath}
					}
					require.Equal(t, identity, idf.IdentifyUnit(id), "%d %s", tc.entry, flavor)
					require.Equal(t, want, idf.UnitCategory(id))
					require.Equal(t, want == unitdb.CategoryOrdinary, idf.IdentifyUnit(id).CanBattle())
					outside := unitdb.CategoryUnknown
					if id.IsPet() {
						outside = unitdb.CategoryPet
					}
					require.Equal(t, outside, units.Category(id))
					for _, other := range []*CommonFactory{BarrowDeepsFactory, HyjalSummitFactory, MoltenCoreFactory} {
						if other != raid.factory {
							require.Equal(t, outside, units.Category(id, other.Hostiles(flavor)))
						}
					}
					// Passive creature observations must survive finalization with the scoped category.
					if id.IsCreature() {
						info := unitinfo.Info{Guid: id}
						units.Update(info)
						h.ObserveUnits(&messages.Unit{Info: info})
						h.ObserveUnits(&messages.Unit{Info: info})
					}
				}
			}
			result, err := h.Finalize(t.Context())
			require.NoError(t, err)
			for _, tc := range raid.entries {
				id := creatureGUID(tc.entry, 1)
				require.Contains(t, result.PersistedUnits, id)
				if flavor.Has(database.FlavorWoWForever) {
					require.Equal(t, unitdb.CategoryOrdinary, result.UnitCategories[id])
					require.NotContains(t, result.UnknownUnits, tc.entry)
				} else {
					require.Equal(t, unitdb.CategoryUnknown, result.UnitCategories[id])
					require.Equal(t, 1, result.UnknownUnits[tc.entry].Count)
				}
			}
		}
	}
}

func TestBarrowDeepsRankings(t *testing.T) {
	t.Parallel()
	for _, flavor := range []database.WoWFlavor{{database.FlavorWoWForever}, {database.FlavorVanilla, database.FlavorWoWForever}, {database.FlavorVanilla}, {database.FlavorTurtle}, {database.FlavorWrath}} {
		instance := BarrowDeepsFactory.NewHookable(t.Context(), slog.Default(), unitdb.New(flavor), zone.Zone{}, flavor)
		if flavor.Has(database.FlavorWoWForever) {
			require.NotNil(t, instance.rankingRules)
			require.NotNil(t, instance.dpsTracker)
			require.NotNil(t, instance.rankingRules.Speedrun)
			require.NotNil(t, instance.speedrunTracker)
		} else {
			require.Nil(t, instance.rankingRules)
			require.Nil(t, instance.dpsTracker)
			require.Nil(t, instance.speedrunTracker)
		}
	}
}

func TestHyjalSummitRankings(t *testing.T) {
	t.Parallel()
	for _, flavor := range []database.WoWFlavor{{database.FlavorWoWForever}, {database.FlavorVanilla, database.FlavorWoWForever}, {database.FlavorVanilla}, {database.FlavorTurtle}, {database.FlavorTBC}, {database.FlavorWrath}} {
		instance := HyjalSummitFactory.NewHookable(t.Context(), slog.Default(), unitdb.New(flavor), zone.Zone{}, flavor)
		if flavor.Has(database.FlavorWoWForever) {
			require.NotNil(t, instance.rankingRules)
			require.NotNil(t, instance.dpsTracker)
			require.NotNil(t, instance.rankingRules.Speedrun)
			require.NotNil(t, instance.speedrunTracker)
		} else {
			require.Nil(t, instance.rankingRules)
			require.Nil(t, instance.dpsTracker)
			require.Nil(t, instance.speedrunTracker)
		}
	}
}

func TestBarrowDeepsSpeedrunRequirements(t *testing.T) {
	t.Parallel()
	rules := BarrowDeepsFactory.FlavoredRankings(database.WoWFlavor{database.FlavorWoWForever})
	require.NotNil(t, rules.Speedrun)
	// Separate requirements ensure two Ravus kills cannot substitute for Darlissa.
	want := map[uint32]string{259867: "Chillhowl", 259902: "Khalith the Dreadspinner", 259907: "Amethrax", 259905: "Ravus", 259906: "Darlissa", 259904: "Elder Tangleclaw", 259866: "Well of Sorrow", 259911: "Del'lynar Songwood", 259912: "Sonya Darkhallow"}
	require.Len(t, rules.Speedrun.Requirements, len(want))
	for _, requirement := range rules.Speedrun.Requirements {
		require.Len(t, requirement.EntryIDs, 1)
		entry := requirement.EntryIDs[0]
		require.Equal(t, want[entry], requirement.Name)
		require.Equal(t, 1, requirement.Count)
		require.Equal(t, rankings.SpeedrunCategoryBosses, requirement.Category)
		delete(want, entry)
	}
	require.Empty(t, want)
}

func TestBarrowDeepsSpeedrunRequiresEveryMandatoryActor(t *testing.T) {
	t.Parallel()
	rules := BarrowDeepsFactory.FlavoredRankings(database.WoWFlavor{database.FlavorWoWForever})
	require.NotNil(t, rules.Speedrun)
	for _, missing := range rules.Speedrun.Requirements {
		t.Run(missing.Name, func(t *testing.T) {
			t.Parallel()
			tracker := rankings.NewSpeedrunTracker(*rules.Speedrun, nil, nil)
			start := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
			fight := uuid.New()
			tracker.FightStarted(fight, messages.TimedOut(start))
			kill := func(entry uint32, spawn uint32, at time.Time) {
				tracker.ActivityChange(messages.TimedOut(at), &slainReentryCharacter{
					id: guid.GUID(0xF130000000000000 | uint64(entry)<<24 | uint64(spawn)),
				})
			}
			for _, requirement := range rules.Speedrun.Requirements {
				if requirement.Name != missing.Name {
					kill(requirement.EntryIDs[0], 1, start.Add(time.Minute))
					// Repeated kills of other bosses cannot satisfy the missing actor.
					kill(requirement.EntryIDs[0], 2, start.Add(time.Minute))
				}
			}
			tracker.FightEnded(fight, messages.TimedOut(start.Add(time.Minute)))
			require.False(t, tracker.Result().Qualified)
			tracker.FightStarted(fight, messages.TimedOut(start.Add(2*time.Minute)))
			kill(missing.EntryIDs[0], 1, start.Add(3*time.Minute))
			tracker.FightEnded(fight, messages.TimedOut(start.Add(3*time.Minute)))
			require.True(t, tracker.Result().Qualified)
			require.Equal(t, 3*time.Minute, tracker.Result().Duration)
		})
	}
}

func TestHyjalSummitSpeedrunRequirements(t *testing.T) {
	t.Parallel()
	rules := HyjalSummitFactory.FlavoredRankings(database.WoWFlavor{database.FlavorWoWForever})
	require.NotNil(t, rules.Speedrun)
	// Each suspected Council actor and the Battalion controller is required separately.
	want := map[uint32]string{
		249790: "Bandalar", 263564: "Time-Lost Battalion Controller (provisional)",
		250070: "Old Gloomlurker", 250077: "Kathris the Haunted", 253861: "Elder Minderel",
		250082: "Council of Thorns: Elder Sendariel (provisional)",
		250083: "Council of Thorns: Lady Starsong (provisional)",
		250084: "Council of Thorns: Baelin Ashleaf (provisional)",
		250085: "Council of Thorns: Mave Whisperwind (provisional)",
		250079: "The Wild King", 250076: "Ancient of Decay", 257638: "Sylvestris Dusksong",
		250075: "Gharalis the Abyssal", 249787: "Anara Chillwind", 250074: "Tracker Stillwind", 250078: "Nythus the Dreambound",
	}
	require.Len(t, rules.Speedrun.Requirements, len(want))
	for _, requirement := range rules.Speedrun.Requirements {
		require.Len(t, requirement.EntryIDs, 1)
		entry := requirement.EntryIDs[0]
		require.Equal(t, want[entry], requirement.Name)
		require.Equal(t, 1, requirement.Count)
		require.True(t, HyjalSummitHostiles(database.WoWFlavor{database.FlavorWoWForever})[entry].Boss)
		require.Equal(t, rankings.SpeedrunCategoryBosses, requirement.Category)
		delete(want, entry)
	}
	require.Empty(t, want)
}

func TestHyjalSummitSpeedrunRequiresEveryBoss(t *testing.T) {
	t.Parallel()
	rules := HyjalSummitFactory.FlavoredRankings(database.WoWFlavor{database.FlavorWoWForever})
	require.NotNil(t, rules.Speedrun)
	for _, missing := range rules.Speedrun.Requirements {
		t.Run(missing.Name, func(t *testing.T) {
			t.Parallel()
			tracker := rankings.NewSpeedrunTracker(*rules.Speedrun, nil, nil)
			start := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
			fight := uuid.New()
			tracker.FightStarted(fight, messages.TimedOut(start))
			kill := func(entry uint32, spawn uint32, at time.Time) {
				tracker.ActivityChange(messages.TimedOut(at), &slainReentryCharacter{
					id: guid.GUID(0xF130000000000000 | uint64(entry)<<24 | uint64(spawn)),
				})
			}
			for _, requirement := range rules.Speedrun.Requirements {
				if requirement.Name != missing.Name {
					kill(requirement.EntryIDs[0], 1, start.Add(time.Minute))
					// Repeated kills of other bosses cannot satisfy the missing actor.
					kill(requirement.EntryIDs[0], 2, start.Add(time.Minute))
				}
			}
			tracker.FightEnded(fight, messages.TimedOut(start.Add(time.Minute)))
			require.False(t, tracker.Result().Qualified)
			tracker.FightStarted(fight, messages.TimedOut(start.Add(2*time.Minute)))
			kill(missing.EntryIDs[0], 1, start.Add(3*time.Minute))
			tracker.FightEnded(fight, messages.TimedOut(start.Add(3*time.Minute)))
			require.True(t, tracker.Result().Qualified)
			require.Equal(t, 3*time.Minute, tracker.Result().Duration)
		})
	}
}

func TestForeverReportedUnitCategories(t *testing.T) {
	t.Parallel()
	forever := database.WoWFlavor{database.FlavorWoWForever}
	vanilla := database.WoWFlavor{database.FlavorVanilla}
	for _, tc := range []struct {
		factory  *CommonFactory
		category unitdb.Category
		entries  []uint32
		scoped   bool
	}{
		{BlackrockSpireFactory, unitdb.CategoryOrdinary, []uint32{10162, 10799}, true},
		{HyjalSummitFactory, unitdb.CategoryOrdinary, []uint32{250073, 254160, 254161, 256470, 256477, 256479, 256481, 256490, 256500, 256502, 256506, 256819, 260786, 260787, 263294, 263298, 270731, 270764, 270765}, true},
		{OnyxiaFactory, unitdb.CategoryGuardian, []uint32{8836}, false},
		{HyjalSummitFactory, unitdb.CategoryPet, []uint32{8376}, false},
		{HyjalSummitFactory, unitdb.CategoryScriptedObject, []uint32{8506}, false},
		{OnyxiaFactory, unitdb.CategoryScriptedObject, []uint32{14337}, false},
		{OnyxiaFactory, unitdb.CategoryOrdinary, []uint32{5144, 5145, 14394, 173754, 257597, 258785, 263470, 269863, 275173}, false},
	} {
		units := unitdb.New(forever)
		idf := tc.factory.Hostiles(forever)
		h := &Hookable{units: units, Identifier: idf}
		for _, entry := range tc.entries {
			id := creatureGUID(entry, 1)
			for _, g := range []guid.GUID{id, id.AsVehicle()} {
				require.Equal(t, tc.category, units.Category(g, idf), "entry %d", entry)
				identity := idf.IdentifyUnit(g)
				wantAffiliation := types.AffiliationUnknown
				if entry == 10799 { // Warosh
					wantAffiliation = types.AffiliationFriendly
				}
				require.Equal(t, wantAffiliation, identity.Affiliation)
				require.False(t, identity.Boss || identity.CanBattle())
				require.Equal(t, unitdb.CategoryUnknown, unitdb.New(vanilla).Category(g, tc.factory.Hostiles(vanilla)))
				if tc.scoped {
					require.Equal(t, unitdb.CategoryUnknown, units.Category(g, OnyxiaFactory.Hostiles(forever)))
				}
			}
			require.Equal(t, unitdb.CategoryUnknown, units.Category(guid.GUID(0xF110000000000001|uint64(entry)<<24), idf))
			require.Equal(t, unitdb.CategoryPet, units.Category(id.AsPet(), idf))
			info := unitinfo.Info{Guid: id}
			units.Update(info)
			h.ObserveUnits(&messages.Unit{Info: info})
		}
		result, err := h.Finalize(t.Context())
		require.NoError(t, err)
		for _, entry := range tc.entries {
			require.Equal(t, tc.category, result.UnitCategories[creatureGUID(entry, 1)])
			require.NotContains(t, result.UnknownUnits, entry)
		}
	}
}

// Report UC76-EKPZ3hLPk7z first recognized a Druid 309s after START.
// The actual kill ended at 236s, before that trash pull.
func TestForeverTimeLostBattalionWaves(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	h := HyjalSummitFactory.NewHookable(t.Context(), slog.Default(), unitdb.New(flavor), zone.Zone{}, flavor)
	start := time.Date(2026, 12, 27, 21, 19, 56, 0, time.UTC)
	player := guid.GUID(1)
	vaelorian := creatureGUID(250081, 1)
	basaltus := creatureGUID(250080, 1)
	astraea := creatureGUID(261790, 1)
	druid := creatureGUID(264135, 1)
	hit := func(at time.Time, target guid.GUID) {
		require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: target, Amount: 100}))
	}
	hit(start.Add(-time.Minute), creatureGUID(999999, 2))
	require.False(t, h.FightActive())
	const name = "Localized Battalion"
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(start), Active: true, EncounterID: 3339, Name: name}))
	require.NoError(t, h.Process(&messages.Heal{MessageBase: messages.Base(start.Add(time.Millisecond)), Caster: player, Target: player, Amount: 10}))
	// A repeated START during opening healing must not split an empty roster.
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(start.Add(time.Second / 2)), Active: true, EncounterID: 3339, Name: name}))
	hit(start.Add(time.Second), vaelorian)
	require.NoError(t, h.Process(&messages.Heal{MessageBase: messages.Base(start.Add(2 * time.Second)), Caster: player, Target: player, Amount: 50}))
	// Compress the intervals while preserving the observed death order.
	hit(start.Add(3*time.Second), basaltus)
	hit(start.Add(4*time.Second), druid)
	hit(start.Add(5*time.Second), astraea)
	for i, victim := range []guid.GUID{druid, vaelorian, basaltus, astraea} {
		at := start.Add(time.Duration(6+i) * time.Second)
		require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(at), Victim: victim}))
		require.True(t, h.FightActive())
	}
	events := h.currentFight.Events
	require.EqualValues(t, 4, events.Damage.Count)
	require.EqualValues(t, 2, events.Heal.Count)
	end := start.Add(14 * time.Second)
	success := true
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(end), EncounterID: 3339, Name: name, Success: &success}))
	require.Len(t, h.Fights(), 1)
	fight := h.Fights()[0]
	require.Equal(t, start, fight.Start)
	require.Equal(t, end, fight.End)
	require.Contains(t, fight.Hostiles, vaelorian)
	require.Contains(t, fight.Hostiles, basaltus)
	require.Contains(t, fight.Hostiles, astraea)
	require.Contains(t, fight.Hostiles, druid)
	require.Len(t, fight.Hostiles, 4)
	require.False(t, h.FightActive())
	result, err := h.Finalize(t.Context())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Equal(t, "Time-Lost Battalion", result.Encounters[0].Name)
	require.True(t, result.Encounters[0].Boss)
	for _, proof := range result.Rankings.Speedrun.Proof {
		require.False(t, proof.Satisfied)
	}
}

func TestForeverEmptyBattalionDoesNotClaimFollowingTrash(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorWoWForever}
	h := HyjalSummitFactory.NewHookable(t.Context(), slog.Default(), unitdb.New(flavor), zone.Zone{}, flavor)
	start := time.Date(2026, 12, 27, 21, 19, 56, 0, time.UTC)
	player := guid.GUID(1)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(start.Add(-time.Minute)), Caster: &player, Target: creatureGUID(999999, 1), Amount: 100}))
	const name = "Time-Lost Battalion"
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(start), Active: true, EncounterID: 3339, Name: name}))
	success := false
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(start.Add(time.Second)), EncounterID: 3339, Name: name, Success: &success}))
	require.Empty(t, h.Fights())
	require.False(t, h.FightActive())
	trash := start.Add(time.Minute)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(trash), Caster: &player, Target: creatureGUID(256478, 1), Amount: 100}))
	require.True(t, h.FightActive())
	require.Empty(t, h.currentFight.AuthoritativeName)
	require.Equal(t, trash, h.currentFight.Start.Timestamp.Date())
	for _, entry := range []uint32{265271, 265272} {
		identity := h.IdentifyUnit(creatureGUID(entry, 1))
		require.True(t, identity.CanBattle())
		require.False(t, identity.Boss)
	}
}

func TestBattalionWindowRequiresInstanceOptIn(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorWoWForever}
	// A matching zone name and encounter ID alone must not change fight detection.
	factory := CommonFactory{Name: HyjalSummitFactory.Name, Hostiles: HyjalSummitFactory.Hostiles}
	h := factory.NewHookable(t.Context(), slog.Default(), unitdb.New(flavor), zone.Zone{}, flavor)
	start := time.Date(2026, 12, 27, 21, 19, 56, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(start), Active: true, EncounterID: 3339, Name: "Time-Lost Battalion"}))
	require.NoError(t, h.Process(&messages.Heal{MessageBase: messages.Base(start.Add(time.Second)), Caster: 1, Target: 1, Amount: 10}))
	require.False(t, h.FightActive())
}
