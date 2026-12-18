package creatures_test

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/phases"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/creatures"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/stretchr/testify/require"
)

const (
	razorgoreEntry        = 12435
	blackwingLegionnaire  = 12416
	blackwingMage         = 12420
	deathTalonDragonspawn = 12422
	destroyEggSpellID     = 19873
	razorgoreEggThreshold = 30
)

func eggCast(ts time.Time, caster guid.GUID, spellID int32) *messages.SpellGo {
	return &messages.SpellGo{
		MessageBase: messages.Base(ts),
		Caster:      caster,
		SpellData:   &chrondbc.Spell{ID: chrondbc.SpellID(spellID)},
	}
}

func TestBroodlordEncounterExcludesWhelpsActiveBeforeEngagement(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	player := guid.GUID(0x1)
	boss := creatureGUID(12017, 0x1)
	whelp := creatureGUID(14022, 0x2)
	h := instances.BlackwingLairFactory.New(
		context.Background(),
		slog.Default(),
		unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		zone.Zone{Name: "blackwing lair"},
		database.WoWFlavor{database.FlavorVanilla},
	)

	require.NoError(t, h.Process(damage(base, player, whelp)))
	require.NoError(t, h.Process(damage(base.Add(time.Second), player, boss)))
	require.NoError(t, h.Process(slain(base.Add(2*time.Second), player, boss)))

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)

	var broodlord *encounter.Encounter
	for i := range result.Encounters {
		if result.Encounters[i].Name == "Broodlord Lashlayer" {
			broodlord = &result.Encounters[i]
			break
		}
	}
	require.NotNil(t, broodlord)
	require.Equal(t, base.Add(time.Second), broodlord.Combat.Start)
	require.Contains(t, broodlord.Combat.Hostiles, boss)
	require.NotContains(t, broodlord.Combat.Hostiles, whelp)
}

func TestBroodlordEngagementEndsWhelpActivity(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	boss := creatureGUID(12017, 0x1)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	for i, entry := range []uint32{14022, 14024, 14025, 14023} {
		whelp := creatureGUID(entry, uint32(i+2))
		_, err := chars.Process(damage(base, player, whelp))
		require.NoError(t, err)
	}

	_, err := chars.Process(damage(base.Add(time.Second), player, boss))
	require.NoError(t, err)

	for _, entry := range []uint32{14022, 14024, 14025, 14023} {
		whelps := chars.ByEntry[entry]
		require.Len(t, whelps, 1)
		require.False(t, whelps[0].IsActive())
		require.Len(t, whelps[0].Periods(), 1)
		require.Equal(t, period.EndStateReset, whelps[0].Periods()[0].EndState)
		require.Equal(t, "broodlord_engaged", whelps[0].Periods()[0].End.Reason)
	}
}

func TestBroodlordWhelpTimeoutIsDeathWhileBossAlive(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	boss := creatureGUID(12017, 0x1)
	whelp := creatureGUID(14022, 0x2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, boss))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(time.Second), player, whelp))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(62*time.Second), player, boss))
	require.NoError(t, err)

	whelpChar, ok := chars.Get(whelp)
	require.True(t, ok)
	require.False(t, whelpChar.IsActive())
	require.Len(t, whelpChar.Periods(), 1)
	require.Equal(t, period.EndStateSlain, whelpChar.Periods()[0].EndState)
	require.Equal(t, "Timeout: inactivity", whelpChar.Periods()[0].End.Reason)
}

func TestBroodlordDeathKillsActiveWhelps(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	boss := creatureGUID(12017, 0x1)
	whelp := creatureGUID(14022, 0x2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, boss))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(time.Second), player, whelp))
	require.NoError(t, err)
	_, err = chars.Process(slain(base.Add(2*time.Second), player, boss))
	require.NoError(t, err)

	whelpChar, ok := chars.Get(whelp)
	require.True(t, ok)
	require.False(t, whelpChar.IsActive())
	require.Len(t, whelpChar.Periods(), 1)
	require.Equal(t, period.EndStateSlain, whelpChar.Periods()[0].EndState)
	require.Equal(t, "linked_boss_inactive", whelpChar.Periods()[0].End.Reason)
}

func TestFiremawEncounterExcludesWhelpsActiveBeforeEngagement(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	player := guid.GUID(0x1)
	boss := creatureGUID(11983, 0x1)
	whelp := creatureGUID(14022, 0x2)
	h := instances.BlackwingLairFactory.New(
		context.Background(),
		slog.Default(),
		unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		zone.Zone{Name: "blackwing lair"},
		database.WoWFlavor{database.FlavorVanilla},
	)

	require.NoError(t, h.Process(damage(base, player, whelp)))
	require.NoError(t, h.Process(damage(base.Add(time.Second), player, boss)))
	require.NoError(t, h.Process(slain(base.Add(2*time.Second), player, boss)))

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)

	var firemaw *encounter.Encounter
	for i := range result.Encounters {
		if result.Encounters[i].Name == "Firemaw" {
			firemaw = &result.Encounters[i]
			break
		}
	}
	require.NotNil(t, firemaw)
	require.Equal(t, base.Add(time.Second), firemaw.Combat.Start)
	require.Contains(t, firemaw.Combat.Hostiles, boss)
	require.NotContains(t, firemaw.Combat.Hostiles, whelp)
}

func TestFiremawEngagementEndsWhelpActivity(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	boss := creatureGUID(11983, 0x1)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	for i, entry := range []uint32{14022, 14024, 14025, 14023} {
		whelp := creatureGUID(entry, uint32(i+2))
		_, err := chars.Process(damage(base, player, whelp))
		require.NoError(t, err)
	}

	_, err := chars.Process(damage(base.Add(time.Second), player, boss))
	require.NoError(t, err)

	for _, entry := range []uint32{14022, 14024, 14025, 14023} {
		whelps := chars.ByEntry[entry]
		require.Len(t, whelps, 1)
		require.False(t, whelps[0].IsActive())
		require.Len(t, whelps[0].Periods(), 1)
		require.Equal(t, period.EndStateReset, whelps[0].Periods()[0].EndState)
		require.Equal(t, "firemaw_engaged", whelps[0].Periods()[0].End.Reason)
	}
}

func TestFiremawWhelpTimeoutIsDeathWhileBossAlive(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	boss := creatureGUID(11983, 0x1)
	whelp := creatureGUID(14022, 0x2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, boss))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(time.Second), player, whelp))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(62*time.Second), player, boss))
	require.NoError(t, err)

	whelpChar, ok := chars.Get(whelp)
	require.True(t, ok)
	require.False(t, whelpChar.IsActive())
	require.Len(t, whelpChar.Periods(), 1)
	require.Equal(t, period.EndStateSlain, whelpChar.Periods()[0].EndState)
	require.Equal(t, "Timeout: inactivity", whelpChar.Periods()[0].End.Reason)
}

func TestFiremawDeathKillsActiveWhelps(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	boss := creatureGUID(11983, 0x1)
	whelp := creatureGUID(14022, 0x2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, boss))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(time.Second), player, whelp))
	require.NoError(t, err)
	_, err = chars.Process(slain(base.Add(2*time.Second), player, boss))
	require.NoError(t, err)

	whelpChar, ok := chars.Get(whelp)
	require.True(t, ok)
	require.False(t, whelpChar.IsActive())
	require.Len(t, whelpChar.Periods(), 1)
	require.Equal(t, period.EndStateSlain, whelpChar.Periods()[0].EndState)
	require.Equal(t, "linked_boss_inactive", whelpChar.Periods()[0].End.Reason)
}

// TestRazorgoreEggs_VanillaPlus_KillsAddsAt30 verifies that on the VanillaPlus
// flavor, casting "Destroy Egg" (spell 19873) 30 times marks the phase-1 adds
// (Blackwing Legionnaire, Blackwing Mage, Death Talon Dragonspawn) as killed.
func TestRazorgoreEggs_VanillaPlus_KillsAddsAt30(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	razor := creatureGUID(razorgoreEntry, 0x1)
	legionnaire := creatureGUID(blackwingLegionnaire, 0x2)
	mage := creatureGUID(blackwingMage, 0x3)
	dragonspawn := creatureGUID(deathTalonDragonspawn, 0x4)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	// Activate the adds so we can observe them being killed.
	for i, add := range []guid.GUID{legionnaire, mage, dragonspawn} {
		_, err := chars.Process(damage(base.Add(time.Duration(i)*time.Second), player, add))
		require.NoError(t, err)
	}

	// Cast "Destroy Egg" 30 times.
	for i := 0; i < razorgoreEggThreshold; i++ {
		ts := base.Add(time.Duration(10+i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}

	razorChar, ok := chars.Get(razor)
	require.True(t, ok)
	require.True(t, razorChar.IsActive(), "razorgore should remain active after destroying eggs")

	for name, id := range map[string]guid.GUID{
		"Blackwing Legionnaire":   legionnaire,
		"Blackwing Mage":          mage,
		"Death Talon Dragonspawn": dragonspawn,
	} {
		add, ok := chars.Get(id)
		require.True(t, ok, "%s should exist", name)
		require.False(t, add.IsActive(), "%s should be killed after 30 eggs", name)
		periods := add.Periods()
		require.Len(t, periods, 1, "%s should have one activity period", name)
		require.Equal(t, period.EndStateSlain, periods[0].EndState, "%s should be slain", name)
		require.Equal(t, "razorgore_eggs_destroyed", periods[0].End.Reason, "%s end reason", name)
	}
}

// TestRazorgoreEggs_NightmareOfUrsol_KillsAddsAt20 verifies that Nightmare of
// Ursol's shorter phase 1 marks the adds as killed after 20 destroyed eggs.
func TestRazorgoreEggs_NightmareOfUrsol_KillsAddsAt20(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	razor := creatureGUID(razorgoreEntry, 0x1)
	legionnaire := creatureGUID(blackwingLegionnaire, 0x2)
	mage := creatureGUID(blackwingMage, 0x3)
	dragonspawn := creatureGUID(deathTalonDragonspawn, 0x4)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	for i, add := range []guid.GUID{legionnaire, mage, dragonspawn} {
		_, err := chars.Process(damage(base.Add(time.Duration(i)*time.Second), player, add))
		require.NoError(t, err)
	}

	for i := 0; i < 19; i++ {
		ts := base.Add(time.Duration(10+i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}

	for _, id := range []guid.GUID{legionnaire, mage, dragonspawn} {
		add, ok := chars.Get(id)
		require.True(t, ok)
		require.True(t, add.IsActive(), "add should remain active after 19 eggs")
	}

	_, err := chars.Process(eggCast(base.Add(29*time.Second), razor, destroyEggSpellID))
	require.NoError(t, err)

	for name, id := range map[string]guid.GUID{
		"Blackwing Legionnaire":   legionnaire,
		"Blackwing Mage":          mage,
		"Death Talon Dragonspawn": dragonspawn,
	} {
		add, ok := chars.Get(id)
		require.True(t, ok, "%s should exist", name)
		require.False(t, add.IsActive(), "%s should be killed after 20 eggs", name)
		periods := add.Periods()
		require.Len(t, periods, 1, "%s should have one activity period", name)
		require.Equal(t, period.EndStateSlain, periods[0].EndState, "%s should be slain", name)
		require.Equal(t, "razorgore_eggs_destroyed", periods[0].End.Reason, "%s end reason", name)
	}
}

func TestRazorAdCharacter_NightmareOfUrsolTimeoutsAsDeath(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	scorcher := creatureGUID(52153, 0x1)
	unrelated := creatureGUID(99999, 0x2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, scorcher))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(61*time.Second), player, unrelated))
	require.NoError(t, err)

	add, ok := chars.Get(scorcher)
	require.True(t, ok)
	require.False(t, add.IsActive())
	require.Len(t, add.Periods(), 1)
	require.Equal(t, period.EndStateSlain, add.Periods()[0].EndState)
}

func TestRazorgoreRankingsPhaseTwoOnly(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name      string
		flavor    database.FlavorTag
		threshold int
	}{
		{"ursol", database.FlavorNightmareOfUrsol, 20},
		{"vplus", database.FlavorVanillaPlus, 30},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
			player := guid.GUID(1)
			razor := creatureGUID(razorgoreEntry, 1)
			add := creatureGUID(blackwingLegionnaire, 2)
			flavor := database.WoWFlavor{database.FlavorVanilla, tc.flavor}
			ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: flavor})
			units := unitdb.New(flavor)
			units.Info[player] = unitinfo.Info{Guid: player, Name: "Hunter", IsPlayer: true, CanCooperate: true}
			units.Info[razor] = unitinfo.Info{Guid: razor, Name: "Razorgore the Untamed", Boss: true}
			units.Info[add] = unitinfo.Info{Guid: add, Name: "Blackwing Legionnaire"}
			h := instances.BlackwingLairFactory.New(ctx, slog.Default(), units,
				zone.Zone{Name: "blackwing lair"}, flavor)
			second := base
			require.NoError(t, h.Process(eggCast(second, razor, destroyEggSpellID)))
			require.NoError(t, h.Process(damage(second.Add(time.Second), player, razor)))
			require.NoError(t, h.Process(damage(second.Add(2*time.Second), player, add)))
			for i := 1; i < tc.threshold; i++ {
				require.NoError(t, h.Process(eggCast(second.Add(time.Duration(i+2)*time.Second), razor, destroyEggSpellID)))
			}
			p2 := second.Add(time.Duration(tc.threshold+1) * time.Second)
			// Boundary damage counts, but add damage in P2 still does not.
			require.NoError(t, h.Process(damage(p2, player, razor)))
			require.NoError(t, h.Process(damage(p2.Add(time.Second), player, add)))
			require.NoError(t, h.Process(damage(p2.Add(2*time.Second), player, razor)))
			end := p2.Add(10 * time.Second)
			require.NoError(t, h.Process(slain(end, player, razor)))
			result, err := h.Finalize(context.Background())
			require.NoError(t, err)
			require.Len(t, result.Encounters, 1)
			kill := result.Encounters[0]
			require.Equal(t, encounter.KillTypeClean, kill.KillType)
			require.Equal(t, second, kill.Combat.Start, "full encounter remains intact")
			require.Equal(t, &encounter.RankingWindow{Start: p2, End: end}, kill.RankingWindow)
			require.Len(t, kill.Phases, 2)
			stats := result.Rankings.DPS[kill.Combat.EncounterID].Units[player]
			require.NotNil(t, stats)
			require.Equal(t, int64(5), stats.DamageDone)
			require.Equal(t, int64(2), stats.RankedDamageDone)
			require.Equal(t, int64(3), stats.UnrankedDamageDone)
			for _, proof := range result.Rankings.Speedrun.Proof {
				if proof.Requirement.Name == "Razorgore the Untamed" {
					require.Len(t, proof.Kills, 1)
					require.Equal(t, end, proof.Kills[0].Timestamp)
				}
			}
		})
	}
}

// Missing egg casts must not turn a kill into a reset or invent a P2 boundary.
func TestRazorgoreDeathBeforePhaseTwo(t *testing.T) {
	t.Parallel()
	for _, tag := range []database.FlavorTag{database.FlavorNightmareOfUrsol, database.FlavorVanillaPlus} {
		t.Run(string(tag), func(t *testing.T) {
			t.Parallel()
			base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
			player := guid.GUID(1)
			razor := creatureGUID(razorgoreEntry, 1)
			add := creatureGUID(blackwingLegionnaire, 2)
			flavor := database.WoWFlavor{database.FlavorVanilla, tag}
			ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: flavor})
			units := unitdb.New(flavor)
			units.Info[player] = unitinfo.Info{Guid: player, Name: "Hunter", IsPlayer: true, CanCooperate: true}
			units.Info[razor] = unitinfo.Info{Guid: razor, Name: "Razorgore the Untamed", Boss: true}
			units.Info[add] = unitinfo.Info{Guid: add, Name: "Blackwing Legionnaire"}
			h := instances.BlackwingLairFactory.New(ctx, slog.Default(), units,
				zone.Zone{Name: "blackwing lair"}, flavor)
			require.NoError(t, h.Process(eggCast(base, razor, destroyEggSpellID)))
			require.NoError(t, h.Process(damage(base.Add(time.Second), player, razor)))
			require.NoError(t, h.Process(damage(base.Add(2*time.Second), player, add)))
			for i := 1; i < 17; i++ {
				require.NoError(t, h.Process(eggCast(base.Add(time.Duration(i+2)*time.Second), razor, destroyEggSpellID)))
			}
			require.NoError(t, h.Process(damage(base.Add(20*time.Second), player, razor)))
			end := base.Add(30 * time.Second)
			require.NoError(t, h.Process(slain(end, player, razor)))
			result, err := h.Finalize(context.Background())
			require.NoError(t, err)
			require.Len(t, result.Encounters, 1)
			kill := result.Encounters[0]
			if tag == database.FlavorNightmareOfUrsol {
				require.Equal(t, encounter.KillTypeWipe, kill.KillType)
				require.Len(t, kill.Phases, 1)
				require.Equal(t, encounter.KillTypeWipe, kill.Phases[0].KillType)
				return
			}
			require.Equal(t, encounter.KillTypeClean, kill.KillType)
			require.Equal(t, base, kill.Combat.Start)
			require.Equal(t, end, kill.Combat.End)
			require.Nil(t, kill.RankingWindow, "no P2 boundary means use the whole encounter")
			require.Len(t, kill.Phases, 1)
			require.Equal(t, creatures.RazorgorePhaseKeyP1, kill.Phases[0].Key)
			stats := result.Rankings.DPS[kill.Combat.EncounterID].Units[player]
			require.NotNil(t, stats)
			require.Equal(t, int64(3), stats.DamageDone)
			require.Equal(t, int64(2), stats.RankedDamageDone, "boss damage counts across the whole encounter")
			require.Equal(t, int64(1), stats.UnrankedDamageDone, "add damage remains excluded")
		})
	}
}

func TestRazorgoreDeathDoesNotRequireObservedEggs(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		flavor database.FlavorTag
		eggs   int
		want   period.EndState
	}{
		{"ursol_before_threshold", database.FlavorNightmareOfUrsol, 19, period.EndStateSlain},
		{"ursol_at_threshold", database.FlavorNightmareOfUrsol, 20, period.EndStateSlain},
		{"vplus_before_threshold", database.FlavorVanillaPlus, 29, period.EndStateSlain},
		{"vplus_at_threshold", database.FlavorVanillaPlus, 30, period.EndStateSlain},
		{"unsupported_preserves_legacy", database.FlavorVanilla, 0, period.EndStateSlain},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla, tc.flavor}),
				creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla, tc.flavor}),
				identifier.NewIdentifier(map[uint32]identifier.Identity{}))
			base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
			player := guid.GUID(1)
			razor := creatureGUID(razorgoreEntry, 1)
			_, err := chars.Process(damage(base, player, razor))
			require.NoError(t, err)
			for i := 0; i < tc.eggs; i++ {
				_, err = chars.Process(eggCast(base.Add(time.Duration(i+1)*time.Second), razor, destroyEggSpellID))
				require.NoError(t, err)
			}
			_, err = chars.Process(slain(base.Add(40*time.Second), player, razor))
			require.NoError(t, err)
			boss, ok := chars.Get(razor)
			require.True(t, ok)
			require.False(t, boss.IsActive())
			require.Equal(t, tc.want, boss.LastEndState())
		})
	}
}

func TestRazorgoreEggsResetAfterPhaseTwoTimeout(t *testing.T) {
	t.Parallel()
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	razor := creatureGUID(razorgoreEntry, 1)
	for i := 0; i < 20; i++ {
		_, err := chars.Process(eggCast(base.Add(time.Duration(i)*time.Second), razor, destroyEggSpellID))
		require.NoError(t, err)
	}
	// A new pull after an inactivity timeout must not inherit phase two.
	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(tr phases.Transition) { transitions = append(transitions, tr) })
	_, err := chars.Process(eggCast(base.Add(2*time.Minute), razor, destroyEggSpellID))
	require.NoError(t, err)
	_, err = chars.Process(slain(base.Add(2*time.Minute+time.Second), guid.GUID(1), razor))
	require.NoError(t, err)
	boss, ok := chars.Get(razor)
	require.True(t, ok)
	require.Len(t, boss.Periods(), 2)
	require.Empty(t, transitions, "the new pull must not inherit the previous egg count")
	require.Equal(t, period.EndStateSlain, boss.LastEndState())
}

func TestRazorgorePhaseOneAddActivityKeepsBossActive(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	razor := creatureGUID(razorgoreEntry, 0x1)
	legionnaire := creatureGUID(blackwingLegionnaire, 0x2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(eggCast(base, razor, destroyEggSpellID))
	require.NoError(t, err)

	// Razorgore can disappear from the log for more than the default one-minute
	// inactivity timeout while the raid is still fighting his phase-one adds.
	_, err = chars.Process(damage(base.Add(55*time.Second), player, legionnaire))
	require.NoError(t, err)

	add, ok := chars.Get(legionnaire)
	require.True(t, ok)
	require.IsType(t, &creatures.RazorAdCharacter{}, add)

	_, err = chars.Process(damage(base.Add(70*time.Second), player, razor))
	require.NoError(t, err)
	_, err = chars.Process(slain(base.Add(80*time.Second), player, razor))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(85*time.Second), player, legionnaire))
	require.NoError(t, err)

	razorChar, ok := chars.Get(razor)
	require.True(t, ok)
	require.False(t, razorChar.IsActive(), "add activity must not restart an inactive Razorgore")
	require.Len(t, razorChar.Periods(), 1, "phase-one add activity must not split the Razorgore encounter")
	require.Equal(t, period.EndStateSlain, razorChar.Periods()[0].EndState)
}

// TestRazorgoreEggs_UnsupportedFlavor_NoKill verifies that without an egg
// threshold the mechanic does not fire and the adds remain active while the boss
// is active.
func TestRazorgoreEggs_UnsupportedFlavor_NoKill(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	razor := creatureGUID(razorgoreEntry, 0x1)
	legionnaire := creatureGUID(blackwingLegionnaire, 0x2)
	mage := creatureGUID(blackwingMage, 0x3)
	dragonspawn := creatureGUID(deathTalonDragonspawn, 0x4)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	for i, add := range []guid.GUID{legionnaire, mage, dragonspawn} {
		_, err := chars.Process(damage(base.Add(time.Duration(i)*time.Second), player, add))
		require.NoError(t, err)
	}

	for i := 0; i < razorgoreEggThreshold; i++ {
		ts := base.Add(time.Duration(10+i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}

	for name, id := range map[string]guid.GUID{
		"Blackwing Legionnaire":   legionnaire,
		"Blackwing Mage":          mage,
		"Death Talon Dragonspawn": dragonspawn,
	} {
		add, ok := chars.Get(id)
		require.True(t, ok, "%s should exist", name)
		require.True(t, add.IsActive(), "%s should stay active without the V+ egg mechanic", name)
	}
}

// TestRazorgoreEggs_CountResetsOnBossReset verifies the egg count resets when
// the boss resets. A partial count (below threshold) before a reset must not
// carry over: freshly-spawned adds should survive a sub-threshold second batch.
func TestRazorgoreEggs_CountResetsOnBossReset(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	razor := creatureGUID(razorgoreEntry, 0x1)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	// First pull: 20 egg casts (below the 30 threshold), then the boss resets.
	for i := 0; i < 20; i++ {
		ts := base.Add(time.Duration(i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}

	razorChar, ok := chars.Get(razor)
	require.True(t, ok)
	require.True(t, razorChar.IsActive())

	// Boss reset: the boss is slain / evades, ending its activity period.
	resetAt := base.Add(30 * time.Second)
	_, err := chars.Process(slain(resetAt, player, razor))
	require.NoError(t, err)
	require.False(t, razorChar.IsActive(), "razorgore should be inactive after reset")

	// Second pull: spawn fresh adds and cast 20 more eggs. If the count had not
	// reset (20 + 20 = 40 >= 30) these adds would be killed.
	second := resetAt.Add(1 * time.Minute)
	legionnaire := creatureGUID(blackwingLegionnaire, 0x12)
	mage := creatureGUID(blackwingMage, 0x13)
	dragonspawn := creatureGUID(deathTalonDragonspawn, 0x14)
	for i, add := range []guid.GUID{legionnaire, mage, dragonspawn} {
		_, err := chars.Process(damage(second.Add(time.Duration(i)*time.Second), player, add))
		require.NoError(t, err)
	}

	for i := 0; i < 20; i++ {
		ts := second.Add(time.Duration(10+i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}

	for name, id := range map[string]guid.GUID{
		"Blackwing Legionnaire":   legionnaire,
		"Blackwing Mage":          mage,
		"Death Talon Dragonspawn": dragonspawn,
	} {
		add, ok := chars.Get(id)
		require.True(t, ok, "%s should exist", name)
		require.True(t, add.IsActive(),
			"%s should survive: egg count must reset on boss reset", name)
	}
}

// TestRazorgorePhaseTransition_EmitsOnThreshold verifies that the razorgore
// character emits a phase transition via the Characters callback when the egg
// threshold is crossed, and does not emit duplicates for extra casts.
func TestRazorgorePhaseTransition_EmitsOnThreshold(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(t phases.Transition) {
		transitions = append(transitions, t)
	})

	player := guid.GUID(0x1)
	razor := creatureGUID(razorgoreEntry, 0x1)
	legionnaire := creatureGUID(blackwingLegionnaire, 0x2)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	// Activate add so razorgore's AdsGoWithBoss is created.
	_, err := chars.Process(damage(base, player, legionnaire))
	require.NoError(t, err)

	// Cast 19 eggs: no transition yet.
	for i := 0; i < 19; i++ {
		ts := base.Add(time.Duration(10+i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}
	require.Empty(t, transitions, "should not emit transition before threshold")

	// 20th egg: transition fires.
	transitionTime := base.Add(29 * time.Second)
	_, err = chars.Process(eggCast(transitionTime, razor, destroyEggSpellID))
	require.NoError(t, err)
	require.Len(t, transitions, 1, "should emit exactly one transition at threshold")
	require.Equal(t, creatures.RazorgorePhaseKeyP2, transitions[0].ToPhaseKey)
	require.Equal(t, transitionTime, transitions[0].Timestamp)
	require.Equal(t, razor, transitions[0].SourceGUID)

	// Extra casts: no duplicate transition.
	for i := 0; i < 10; i++ {
		ts := base.Add(time.Duration(30+i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}
	require.Len(t, transitions, 1, "should not emit duplicate transitions")
}

// TestRazorgorePhaseTransition_ResetsOnBossReset verifies that the egg count
// reset also means a fresh pull can emit a new transition.
func TestRazorgorePhaseTransition_ResetsOnBossReset(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(t phases.Transition) {
		transitions = append(transitions, t)
	})

	player := guid.GUID(0x1)
	razor := creatureGUID(razorgoreEntry, 0x1)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	// First pull: 20 casts (below V+ threshold of 30). No transition.
	for i := 0; i < 20; i++ {
		ts := base.Add(time.Duration(i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}
	require.Empty(t, transitions)

	// Boss resets.
	_, err := chars.Process(slain(base.Add(30*time.Second), player, razor))
	require.NoError(t, err)

	// Second pull: 30 casts. Should fire transition.
	second := base.Add(2 * time.Minute)
	for i := 0; i < 30; i++ {
		ts := second.Add(time.Duration(i) * time.Second)
		_, err := chars.Process(eggCast(ts, razor, destroyEggSpellID))
		require.NoError(t, err)
	}
	require.Len(t, transitions, 1, "should emit transition on second pull after reset")
	require.Equal(t, creatures.RazorgorePhaseKeyP2, transitions[0].ToPhaseKey)
}

// TestRazorgorePhaseDefinitions_PhaseProvider verifies that the razorgore
// character (wrapped in AdsGoWithBoss) implements phases.PhaseProvider and
// returns the expected definitions when the threshold is non-zero.
func TestRazorgorePhaseDefinitions_PhaseProvider(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	razor := creatureGUID(razorgoreEntry, 0x1)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(eggCast(base, razor, destroyEggSpellID))
	require.NoError(t, err)

	razorChar, ok := chars.Get(razor)
	require.True(t, ok)

	pp, ok := razorChar.(phases.PhaseProvider)
	require.True(t, ok, "razorgore should implement PhaseProvider")

	defs := pp.PhaseDefinitions()
	require.NotNil(t, defs)
	require.Equal(t, "Razorgore the Untamed", defs.EncounterName)
	require.Len(t, defs.Definitions, 2)
	require.Equal(t, "Adds", defs.Definitions[0].Name)
	require.Equal(t, "Boss", defs.Definitions[1].Name)
	require.Equal(t, creatures.RazorgorePhaseKeyP1, defs.Definitions[0].Key)
	require.Equal(t, creatures.RazorgorePhaseKeyP2, defs.Definitions[1].Key)
}

// TestRazorgorePhaseDefinitions_UnsupportedFlavor verifies that an unsupported
// flavor returns nil phase definitions.
func TestRazorgorePhaseDefinitions_UnsupportedFlavor(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla}
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(flavor),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	razor := creatureGUID(razorgoreEntry, 0x1)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(eggCast(base, razor, destroyEggSpellID))
	require.NoError(t, err)

	razorChar, ok := chars.Get(razor)
	require.True(t, ok)

	pp, ok := razorChar.(phases.PhaseProvider)
	require.True(t, ok, "razorgore should implement PhaseProvider even for unsupported flavors")

	defs := pp.PhaseDefinitions()
	require.Nil(t, defs, "unsupported flavor should return nil phase definitions")
}

func TestNefarianPhaseTransition_EmitsOnFirstDamage(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(t phases.Transition) {
		transitions = append(transitions, t)
	})

	player := guid.GUID(0x1)
	nef := creatureGUID(11583, 0x1)
	drakonid := creatureGUID(14261, 0x2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, drakonid))
	require.NoError(t, err)
	require.Empty(t, transitions, "damage to a phase-1 add should not start phase 2")

	zeroDamage := damage(base.Add(500*time.Millisecond), player, nef)
	zeroDamage.Amount = 0
	_, err = chars.Process(zeroDamage)
	require.NoError(t, err)
	require.Empty(t, transitions, "zero damage should not start phase 2")

	transitionTime := base.Add(time.Second)
	_, err = chars.Process(damage(transitionTime, player, nef))
	require.NoError(t, err)
	require.Len(t, transitions, 1)
	require.Equal(t, creatures.NefarianPhaseKeyP2, transitions[0].ToPhaseKey)
	require.Equal(t, transitionTime, transitions[0].Timestamp)
	require.Equal(t, nef, transitions[0].SourceGUID)

	_, err = chars.Process(damage(base.Add(2*time.Second), player, nef))
	require.NoError(t, err)
	require.Len(t, transitions, 1, "later damage should not emit duplicate transitions")
}

func TestNefarianPhaseTransition_ResetsWithEncounter(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(t phases.Transition) {
		transitions = append(transitions, t)
	})

	player := guid.GUID(0x1)
	nef := creatureGUID(11583, 0x1)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, nef))
	require.NoError(t, err)
	_, err = chars.Process(slain(base.Add(time.Second), player, nef))
	require.NoError(t, err)

	_, err = chars.Process(damage(base.Add(2*time.Minute), player, nef))
	require.NoError(t, err)
	require.Len(t, transitions, 2, "a new pull should emit a fresh phase transition")
}

func TestNefarianPhaseTransition_ResetsAfterInactivityWipe(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(t phases.Transition) {
		transitions = append(transitions, t)
	})

	player := guid.GUID(0x1)
	nef := creatureGUID(11583, 0x1)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, nef))
	require.NoError(t, err)
	require.Len(t, transitions, 1)

	// The next pull's first hit arrives after the previous activity period timed
	// out. It must both reset the transition state and emit P2 for the new pull.
	_, err = chars.Process(damage(base.Add(2*time.Minute), player, nef))
	require.NoError(t, err)
	require.Len(t, transitions, 2, "a pull after an inactivity wipe should emit a fresh phase transition")
}

func TestNefarianPhaseDefinitions_PhaseProvider(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		creatures.VanillaCharacterFactories(database.WoWFlavor{database.FlavorVanilla}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	nef := creatureGUID(11583, 0x1)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, nef))
	require.NoError(t, err)

	nefChar, ok := chars.Get(nef)
	require.True(t, ok)
	pp, ok := nefChar.(phases.PhaseProvider)
	require.True(t, ok, "nefarian should implement PhaseProvider through AdsGoWithBoss")

	defs := pp.PhaseDefinitions()
	require.NotNil(t, defs)
	require.Equal(t, "Nefarian", defs.EncounterName)
	require.Len(t, defs.Definitions, 2)
	require.Equal(t, phases.Definition{Key: creatures.NefarianPhaseKeyP1, Name: "Adds", Order: 0}, defs.Definitions[0])
	require.Equal(t, phases.Definition{Key: creatures.NefarianPhaseKeyP2, Name: "Boss", Order: 1}, defs.Definitions[1])
}

func TestNefarianLastDrakonidLeavesCombatAfterDeath(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol, database.FlavorOctoWoW}
	h := instances.BlackwingLairFactory.New(t.Context(), slog.Default(), unitdb.New(flavor), zone.Zone{Name: "blackwing lair"}, flavor)
	player := guid.GUID(1)
	add := creatureGUID(14264, 1)
	boss := creatureGUID(11583, 2)
	start := time.UnixMilli(1795984263710)
	death := time.UnixMilli(1795984275977)
	p2 := time.UnixMilli(1795984282283)
	require.NoError(t, h.Process(damage(start, player, add)))
	require.NoError(t, h.Process(slain(death, player, add)))
	require.NoError(t, h.Process(&messages.UnitCombatState{MessageBase: messages.Base(death.Add(3 * time.Millisecond)), Unit: add, InCombat: false}))
	// The log continues past the five-second reset grace before Nefarian takes damage.
	require.NoError(t, h.Process(&messages.UnitCombatState{MessageBase: messages.Base(death.Add(6 * time.Second)), Unit: player, InCombat: true}))
	require.NoError(t, h.Process(damage(p2, player, boss)))
	require.NoError(t, h.Process(slain(p2.Add(10*time.Second), player, boss)))
	result, err := h.Finalize(t.Context())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	kill := result.Encounters[0]
	require.Equal(t, "Nefarian", kill.Name)
	require.Equal(t, encounter.KillTypeClean, kill.KillType)
	require.Equal(t, start, kill.Combat.Start)
	require.Len(t, kill.Phases, 2)
	require.Equal(t, creatures.NefarianPhaseKeyP1, kill.Phases[0].Key)
	require.Equal(t, creatures.NefarianPhaseKeyP2, kill.Phases[1].Key)
}
