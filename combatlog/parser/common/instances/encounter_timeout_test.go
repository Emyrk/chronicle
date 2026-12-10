package instances

import (
	"context"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestExplicitEncounterBossTimeout(t *testing.T) {
	t.Parallel()
	for _, custom := range []bool{false, true} {
		name := "default"
		if custom {
			name = "custom"
		}
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := newFinalizeTestHookable(t)
			timeout := characters.InactivityTimeout
			if custom {
				timeout = 2 * time.Minute
				h.Characters = characters.NewCharacters(h.units, []characters.CharacterFactory{
					func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
						return characters.NewCommonCharacter(id, all).WithTimeout(timeout), true
					},
				}, h.Identifier)
			}
			base := time.Date(2026, time.December, 10, 1, 46, 58, 0, time.UTC)
			start := func(at time.Time) {
				t.Helper()
				require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at), Active: true, EncounterID: 1084, Name: "Final Boss"}))
			}
			start(base)
			_, boss := startFinalizeTestFight(t, h, base.Add(time.Second))
			// START is a weak keep-alive, not a new attempt or period.
			bump := base.Add(timeout / 2)
			start(bump)
			require.Empty(t, h.completedFights)
			char, ok := h.Characters.Get(boss)
			require.True(t, ok)
			require.Len(t, char.Periods(), 1)
			require.Equal(t, bump, char.Periods()[0].LastActive.Timestamp.Date())
			require.NoError(t, h.Process(messages.TimedOut(base.Add(timeout+2*time.Second))))
			require.Empty(t, h.completedFights, "START must extend the existing deadline")
			deadline := bump.Add(timeout)
			require.NoError(t, h.Process(messages.TimedOut(deadline.Add(time.Millisecond))))
			require.Len(t, h.completedFights, 1)
			require.Equal(t, deadline, h.completedFights[0].End)
			require.Equal(t, period.EndStateTimeout, char.LastEndState())
			require.False(t, h.Characters.ExplicitEncounterActive())
			// A late END cannot turn the timed-out attempt into a kill.
			success := true
			require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(deadline.Add(time.Second)), EncounterID: 1084, Success: &success}))
			require.Len(t, h.completedFights, 1)
			result, err := h.fightEncounter(h.completedFights[0])
			require.NoError(t, err)
			require.NotEqual(t, encounter.KillTypeClean, result.KillType)
			require.False(t, h.HasExplicitEncounter(1084))
			// The ID remains reusable, and the new END must not be ignored.
			next := deadline.Add(time.Minute)
			start(next)
			startFinalizeTestFight(t, h, next.Add(time.Second))
			require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(next.Add(10 * time.Second)), EncounterID: 1084, Success: &success}))
			require.Len(t, h.completedFights, 2)
			require.Equal(t, next, h.completedFights[1].Start)
			result, err = h.fightEncounter(h.completedFights[1])
			require.NoError(t, err)
			require.Equal(t, encounter.KillTypeClean, result.KillType)
		})
	}
}

func TestExpiredBossIsNotRevivedByStartOrEnd(t *testing.T) {
	t.Parallel()
	for _, active := range []bool{false, true} {
		name := "late END"
		if active {
			name = "late START"
		}
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := newFinalizeTestHookable(t)
			base := time.Date(2026, time.December, 10, 1, 46, 58, 0, time.UTC)
			require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base), Active: true, EncounterID: 1084, Name: "Final Boss"}))
			_, boss := startFinalizeTestFight(t, h, base.Add(time.Second))
			// No intervening tick: expiration must precede boundary handling.
			success := true
			next := base.Add(32*time.Minute + 27*time.Second)
			require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(next), Active: active, EncounterID: 1084, Name: "Final Boss", Success: &success}))
			require.Len(t, h.completedFights, 1)
			require.Equal(t, base.Add(time.Second+characters.InactivityTimeout), h.completedFights[0].End)
			char, ok := h.Characters.Get(boss)
			require.True(t, ok)
			require.False(t, char.IsActive())
			require.Equal(t, period.EndStateTimeout, char.LastEndState())
			if active {
				startFinalizeTestFight(t, h, next.Add(time.Second))
				require.Equal(t, next, h.currentFight.Start.Timestamp.Date())
			}
		})
	}
}

func TestBossTimeoutClosesAddsBeforeUnrelatedCombat(t *testing.T) {
	t.Parallel()
	const addEntry uint32 = 900002
	hostiles := make(map[uint32]Identity)
	LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss"})
	LoadAdds(hostiles, map[uint32]string{addEntry: "Add"})
	h := newFinalizeTestHookableWithHostiles(t, hostiles)
	// Exercise interface-embedding wrappers as well as linked-add cleanup.
	h.Characters = characters.NewCharacters(h.units, []characters.CharacterFactory{
		func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
			boss, ok := characters.NewAdsGoWithBoss(finalizeTestBossEntry, addEntry)(id, all)
			if !ok {
				return nil, false
			}
			return characters.NewStartsNewFight(boss), true
		},
	}, h.Identifier)
	base := time.Date(2026, time.December, 10, 1, 46, 58, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base), Active: true, EncounterID: 1084, Name: "Final Boss"}))
	player, _ := startFinalizeTestFight(t, h, base.Add(time.Second))
	add := creatureGUID(addEntry, 1)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(50 * time.Second)), Caster: &player, Target: add, Amount: 1}))
	next := base.Add(5 * time.Minute)
	unrelated := creatureGUID(addEntry, 2)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(next), Caster: &player, Target: unrelated, Amount: 1}))
	deadline := base.Add(time.Second + characters.InactivityTimeout)
	require.Len(t, h.completedFights, 1)
	require.Equal(t, deadline, h.completedFights[0].End)
	require.Equal(t, deadline, h.completedFights[0].Hostiles[add].Activity[0].End.Timestamp.Date())
	require.NotContains(t, h.completedFights[0].Hostiles, unrelated)
	require.Equal(t, next, h.currentFight.Start.Timestamp.Date())
	// An old END must not end the unrelated fight or assign it boss success.
	success := true
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(next.Add(time.Second)), EncounterID: 1084, Success: &success}))
	require.Len(t, h.completedFights, 1)
	require.True(t, h.currentFight.active())
	require.Empty(t, h.currentFight.AuthoritativeName)
}

func TestBossTimeoutWaitsForOtherActiveBoss(t *testing.T) {
	t.Parallel()
	const secondEntry uint32 = 900002
	hostiles := make(map[uint32]Identity)
	LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss", secondEntry: "Second Boss"})
	h := newFinalizeTestHookableWithHostiles(t, hostiles)
	base := time.Date(2026, time.December, 10, 1, 46, 58, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base), Active: true, EncounterID: 1, Name: "Final Boss"}))
	player, first := startFinalizeTestFight(t, h, base.Add(time.Second))
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base.Add(2 * time.Second)), Active: true, EncounterID: 2, Name: "Second Boss"}))
	second := creatureGUID(secondEntry, 1)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(3 * time.Second)), Caster: &player, Target: second, Amount: 1}))
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(50 * time.Second)), Caster: &player, Target: second, Amount: 1}))
	require.NoError(t, h.Process(messages.TimedOut(base.Add(65*time.Second))))
	require.Empty(t, h.completedFights)
	char, ok := h.Characters.Get(first)
	require.True(t, ok)
	require.False(t, char.IsActive())
	require.True(t, h.Characters.ExplicitEncounterActive())
	require.NoError(t, h.Process(messages.TimedOut(base.Add(111*time.Second))))
	require.Len(t, h.completedFights, 1)
	require.Equal(t, base.Add(110*time.Second), h.completedFights[0].End)
}

func TestStartAtBossDeadlineBumpsWithoutRestart(t *testing.T) {
	t.Parallel()
	h := newFinalizeTestHookable(t)
	base := time.Date(2026, time.December, 10, 1, 46, 58, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base), Active: true, EncounterID: 1, Name: "Final Boss"}))
	_, boss := startFinalizeTestFight(t, h, base.Add(time.Second))
	deadline := base.Add(time.Second + characters.InactivityTimeout)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(deadline), Active: true, EncounterID: 1, Name: "Final Boss"}))
	require.Empty(t, h.completedFights)
	char, ok := h.Characters.Get(boss)
	require.True(t, ok)
	require.Len(t, char.Periods(), 1)
	require.Equal(t, deadline, char.Periods()[0].LastActive.Timestamp.Date())
	require.NoError(t, h.Process(messages.TimedOut(deadline.Add(characters.InactivityTimeout+time.Millisecond))))
	require.Len(t, h.completedFights, 1)
	require.Equal(t, deadline.Add(characters.InactivityTimeout), h.completedFights[0].End)
}

func TestLaterBossDeathDoesNotReuseEarlierTimeout(t *testing.T) {
	t.Parallel()
	const secondEntry uint32 = 900002
	hostiles := make(map[uint32]Identity)
	LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss", secondEntry: "Second Boss"})
	ctx := parsectx.With(context.Background(), parsectx.Context{
		Flavor: database.WoWFlavor{database.FlavorWoWForever}, Format: database.LogFormatV22Cleu,
	})
	h := newFinalizeTestHookableWithContext(t, ctx, hostiles)
	base := time.Date(2026, time.December, 10, 1, 46, 58, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base), Active: true, EncounterID: 1, Name: "Final Boss"}))
	player, _ := startFinalizeTestFight(t, h, base.Add(time.Second))
	second := creatureGUID(secondEntry, 1)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(50 * time.Second)), Caster: &player, Target: second, Amount: 1}))
	require.NoError(t, h.Process(messages.TimedOut(base.Add(65*time.Second))))
	require.Empty(t, h.completedFights)
	death := base.Add(90 * time.Second)
	require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(death), Victim: second, Killer: &player}))
	require.Len(t, h.completedFights, 1)
	require.Equal(t, death, h.completedFights[0].End)
}
