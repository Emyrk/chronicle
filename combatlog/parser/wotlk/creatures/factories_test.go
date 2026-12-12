package creatures

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/stretchr/testify/require"
)

func wotlkEntryGUID(high uint64, entry uint32) guid.GUID {
	return guid.GUID(high | uint64(entry)<<24 | 1)
}

func TestWotLKEncounterFactoriesTreatIronConstructTimeoutAsDeath(t *testing.T) {
	t.Parallel()

	for _, test := range []struct {
		name           string
		constructEntry uint32
	}{
		{name: "10 player", constructEntry: 33121},
		{name: "25 player", constructEntry: 33191},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()

			all := characters.NewCharacters(
				unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				identifier.NewIdentifier(map[uint32]identifier.Identity{}),
			)
			player := guid.GUID(1)
			constructID := wotlkEntryGUID(0xF130000000000000, test.constructEntry)
			start := time.Date(2026, time.September, 10, 12, 0, 0, 0, time.UTC)

			_, err := all.Process(testDamage(start, constructID, player))
			require.NoError(t, err)
			_, err = all.Process(messages.TimedOut(start.Add(61 * time.Second)))
			require.NoError(t, err)

			construct, ok := all.Get(constructID)
			require.True(t, ok)
			require.Equal(t, period.EndStateSlain, construct.LastEndState())
		})
	}
}

func TestWotLKEncounterFactoriesTreatSaroniteVaporsTimeoutAsDeath(t *testing.T) {
	t.Parallel()

	all := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
		NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	player := guid.GUID(1)
	vaporID := wotlkEntryGUID(0xF130000000000000, 33488)
	start := time.Date(2026, time.December, 12, 2, 46, 0, 0, time.UTC)

	_, err := all.Process(testDamage(start, vaporID, player))
	require.NoError(t, err)
	_, err = all.Process(messages.TimedOut(start.Add(61 * time.Second)))
	require.NoError(t, err)

	vapor, ok := all.Get(vaporID)
	require.True(t, ok)
	require.False(t, vapor.IsActive())
	require.Equal(t, period.EndStateSlain, vapor.LastEndState())
}

func TestWotLKEncounterFactoriesKillTempestMinionsWithEmalon(t *testing.T) {
	t.Parallel()

	for _, test := range []struct {
		name        string
		emalonEntry uint32
		minionEntry uint32
	}{
		{name: "10 player", emalonEntry: 33993, minionEntry: 33998},
		{name: "25 player", emalonEntry: 33994, minionEntry: 34200},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()

			all := characters.NewCharacters(
				unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				identifier.NewIdentifier(map[uint32]identifier.Identity{}),
			)
			player := guid.GUID(1)
			emalonID := wotlkEntryGUID(0xF130000000000000, test.emalonEntry)
			minionID := wotlkEntryGUID(0xF130000000000000, test.minionEntry)
			start := time.Date(2026, time.September, 11, 12, 0, 0, 0, time.UTC)

			_, err := all.Process(testDamage(start, minionID, player))
			require.NoError(t, err)
			_, err = all.Process(testDamage(start, emalonID, player))
			require.NoError(t, err)
			_, err = all.Process(&messages.Slain{
				MessageBase: messages.Base(start.Add(30 * time.Second)),
				Killer:      &player,
				Victim:      emalonID,
			})
			require.NoError(t, err)

			minion, ok := all.Get(minionID)
			require.True(t, ok)
			require.False(t, minion.IsActive())
			require.Equal(t, period.EndStateSlain, minion.LastEndState())
		})
	}
}

func TestWotLKEncounterFactoriesKillSteelforgedDefendersWithFlameLeviathan(t *testing.T) {
	t.Parallel()

	for _, test := range []struct {
		name          string
		bossEntry     uint32
		defenderEntry uint32
	}{
		{name: "10 player", bossEntry: 33113, defenderEntry: 33236},
		{name: "25 player", bossEntry: 34003, defenderEntry: 34113},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()

			all := characters.NewCharacters(
				unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				identifier.NewIdentifier(map[uint32]identifier.Identity{}),
			)
			player := guid.GUID(1)
			leviathanID := wotlkEntryGUID(0xF150000000000000, test.bossEntry)
			defenderID := wotlkEntryGUID(0xF130000000000000, test.defenderEntry)
			start := time.Date(2026, time.October, 24, 12, 0, 0, 0, time.UTC)

			_, err := all.Process(testDamage(start, defenderID, player))
			require.NoError(t, err)
			_, err = all.Process(testDamage(start, leviathanID, player))
			require.NoError(t, err)
			_, err = all.Process(&messages.Slain{
				MessageBase: messages.Base(start.Add(30 * time.Second)),
				Killer:      &player,
				Victim:      leviathanID,
			})
			require.NoError(t, err)

			leviathan, ok := all.Get(leviathanID)
			require.True(t, ok)
			require.IsType(t, &characters.AdsGoWithBoss{}, leviathan)

			defender, ok := all.Get(defenderID)
			require.True(t, ok)
			require.False(t, defender.IsActive())
			require.Equal(t, period.EndStateSlain, defender.LastEndState())
		})
	}
}

func TestFlameLeviathanIgnoresPostDeathCast(t *testing.T) {
	t.Parallel()

	for _, test := range []struct {
		name      string
		bossEntry uint32
	}{
		{name: "10 player", bossEntry: 33113},
		{name: "25 player", bossEntry: 34003},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()

			all := characters.NewCharacters(
				unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
				identifier.NewIdentifier(map[uint32]identifier.Identity{}),
			)
			player := guid.GUID(1)
			leviathanID := wotlkEntryGUID(0xF150000000000000, test.bossEntry)
			start := time.Date(2026, time.October, 24, 12, 0, 0, 0, time.UTC)

			_, err := all.Process(testDamage(start, player, leviathanID))
			require.NoError(t, err)
			_, err = all.Process(&messages.Slain{
				MessageBase: messages.Base(start.Add(time.Second)),
				Killer:      &player,
				Victim:      leviathanID,
			})
			require.NoError(t, err)

			// ChromieCraft can emit this spell after the kill. It must not open a
			// second encounter after the recently-slain grace expires.
			postDeathCast := testDamage(start.Add(5*time.Second), leviathanID, player)
			postDeathCast.SpellData = &chrondbc.Spell{ID: flameLeviathanPostDeathCast}
			_, err = all.Process(postDeathCast)
			require.NoError(t, err)

			leviathan, ok := all.Get(leviathanID)
			require.True(t, ok)
			require.False(t, leviathan.IsActive())
			require.Len(t, leviathan.Periods(), 1)
		})
	}
}

func TestWotLKEncounterFactoriesRejectPetEntries(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	factories := NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath})
	matches := func(id guid.GUID) bool {
		for _, factory := range factories {
			if _, ok := factory(id, chars); ok {
				return true
			}
		}
		return false
	}

	const malygosEntry = 28859
	require.False(t, matches(wotlkEntryGUID(0xF140000000000000, malygosEntry)))
	require.True(t, matches(wotlkEntryGUID(0xF130000000000000, malygosEntry)))
}

func TestWotLKEncounterFactoriesUseNeverActiveVortex(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	vortex := wotlkEntryGUID(0xF150000000000000, 30090)

	var matched characters.Character
	for _, factory := range NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}) {
		if char, ok := factory(vortex, chars); ok {
			matched = char
			break
		}
	}

	require.IsType(t, characters.NeverActive{}, matched)
	require.Equal(t, vortex, matched.ID())
}

func TestWotLKEncounterFactoriesUseNeverActiveMechanolift(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorWrath}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	mechanolift := wotlkEntryGUID(0xF150000000000000, mechanoliftEntry)
	creatureWithSameEntry := wotlkEntryGUID(0xF130000000000000, mechanoliftEntry)
	character, ok := NewMechanolift(creatureWithSameEntry, chars)
	require.False(t, ok)
	require.Nil(t, character)

	var matched characters.Character
	for _, factory := range NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}) {
		if char, ok := factory(mechanolift, chars); ok {
			matched = char
			break
		}
	}

	require.IsType(t, characters.NeverActive{}, matched)
	require.Equal(t, mechanolift, matched.ID())

	info, ok := chars.DB().Get(mechanolift)
	require.True(t, ok)
	require.Equal(t, "Mechanolift 304-A", info.Name)
}

func TestWotLKEncounterFactoriesAcceptYoggSaronVehicle(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	yogg := wotlkEntryGUID(0xF150000000000000, yoggSaronEntry)

	var matched characters.Character
	for _, factory := range NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}) {
		if char, ok := factory(yogg, chars); ok {
			matched = char
			break
		}
	}

	require.IsType(t, &yoggSaronCharacter{}, matched)
	require.Equal(t, yogg, matched.ID())
}

func TestWotLKEncounterFactoriesAcceptMimironVehicle(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorWrath}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	leviathan := wotlkEntryGUID(0xF150000000000000, mimironLeviathanMkIIEntry)

	var matched characters.Character
	for _, factory := range NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}) {
		if char, ok := factory(leviathan, chars); ok {
			matched = char
			break
		}
	}

	require.IsType(t, &characters.AdsGoWithBoss{}, matched)
	require.Equal(t, leviathan, matched.ID())
}

func TestAzerothServersideFactoryStillAcceptsPets(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorWrath}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	pet := wotlkEntryGUID(0xF140000000000000, 11319)

	var matched characters.Character
	for _, factory := range AzerothServersideCoreCharacterFactories() {
		if char, ok := factory(pet, chars); ok {
			matched = char
			break
		}
	}

	require.IsType(t, &LogBased{}, matched)
	require.Equal(t, pet, matched.ID())
}
