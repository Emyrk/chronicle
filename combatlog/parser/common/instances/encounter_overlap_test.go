package instances

import (
	"context"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestJoiningBossMarkerPrecedesItsCombatActivity(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name                                     string
		forever, reverse, deferredEnd, localized bool
	}{
		{name: "Forever", forever: true},
		{name: "reversed starts", forever: true, reverse: true},
		{name: "localized joining marker", forever: true, localized: true},
		{name: "deferred end before joining start", forever: true, deferredEnd: true},
		{name: "non-Forever"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			flavor := database.WoWFlavor{database.FlavorVanilla}
			if tc.forever {
				flavor = append(flavor, database.FlavorWoWForever)
			}
			ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: flavor, Format: database.LogFormatV22Cleu})
			h := newFinalizeTestHookableWithContext(t, ctx, ScholomanceFactory.Hostiles(flavor).HostileEntries())
			base := time.Date(2026, time.December, 2, 17, 13, 2, 0, time.UTC)
			player, first, second := guid.GUID(1), creatureGUID(10432, 1), creatureGUID(10433, 1)
			firstID, secondID, firstName, secondName := int32(2813), int32(2809), "Vectus", "Marduk Blackpool"
			if tc.reverse {
				first, second = second, first
				firstID, secondID, firstName, secondName = secondID, firstID, secondName, firstName
			}
			if tc.localized {
				secondName = "本地化首领"
			}
			boundary := func(at time.Time, id int32, name string, active bool) {
				t.Helper()
				success := true
				require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at), EncounterID: id, Name: name, Active: active, Success: &success}))
			}
			boundary(base, firstID, firstName, true)
			require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(time.Second)), Caster: &player, Target: first, Amount: 1}))
			if tc.deferredEnd {
				boundary(base.Add(12*time.Second), firstID, firstName, false)
			}
			boundary(base.Add(12*time.Second+time.Millisecond), secondID, secondName, true)
			require.Empty(t, h.completedFights)
			require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(base.Add(12*time.Second + 2*time.Millisecond)), Victim: first, Killer: &player}))
			require.Empty(t, h.completedFights, "the joining boss has not emitted damage yet")
			require.True(t, h.Characters.ExplicitEncounterActive())
			require.True(t, h.HasExplicitEncounter(secondID))
			require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(13 * time.Second)), Caster: &player, Target: second, Amount: 1}))
			require.Empty(t, h.completedFights)
			if !tc.deferredEnd {
				boundary(base.Add(14*time.Second), firstID, firstName, false)
			}
			require.Empty(t, h.completedFights)
			death := base.Add(20 * time.Second)
			require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(death), Victim: second, Killer: &player}))
			boundary(death.Add(time.Millisecond), secondID, secondName, false)
			require.Len(t, h.completedFights, 1)
			result, err := h.fightEncounter(h.completedFights[0])
			require.NoError(t, err)
			require.Equal(t, "Vectus & Marduk Blackpool", result.Name)
			require.Equal(t, encounter.KillTypeClean, result.KillType)
		})
	}
}

func TestSupersedingEncounterCanReuseID(t *testing.T) {
	t.Parallel()
	hostiles := make(map[uint32]Identity)
	LoadAdds(hostiles, map[uint32]string{finalizeTestBossEntry: "Unrelated Trash"})
	h := newFinalizeTestHookableWithHostiles(t, hostiles)
	base := time.Date(2026, time.December, 2, 17, 0, 0, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base), EncounterID: 1, Active: true}))
	startFinalizeTestFight(t, h, base)
	at := base.Add(10 * time.Second)
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at), EncounterID: 1, Active: true}))
	require.Len(t, h.completedFights, 1)
	startFinalizeTestFight(t, h, at.Add(time.Second))
	require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at.Add(2 * time.Second)), EncounterID: 1, Active: false}))
	require.Len(t, h.completedFights, 2, "the new attempt's END must not be swallowed as a stale END")
	require.False(t, h.Characters.ExplicitEncounterActive())
}

func TestForeverDelayedBarovStartPreservesOpeningActivity(t *testing.T) {
	t.Parallel()
	ctx := parsectx.With(context.Background(), parsectx.Context{
		Flavor: database.WoWFlavor{database.FlavorWoWForever}, Format: database.LogFormatV22Cleu,
	})
	h := newFinalizeTestHookableWithContext(t, ctx, ScholomanceFactory.Hostiles(database.WoWFlavor{database.FlavorWoWForever}).HostileEntries())
	base := time.Date(2026, time.December, 2, 17, 26, 27, 9_000_000, time.UTC)
	player, boss := guid.GUID(1), creatureGUID(10504, 1)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base), Caster: &boss, Target: player, Amount: 1, SpellID: 17466}))
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base.Add(3586 * time.Millisecond)), Active: true, EncounterID: 2807, Name: "Lord Alexei Barov",
	}))
	require.Empty(t, h.completedFights)
	require.Equal(t, base, h.currentFight.Start.Timestamp.Date())
	death := base.Add(43*time.Second + 275*time.Millisecond)
	require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(death), Victim: boss, Killer: &player}))
	require.Len(t, h.completedFights, 1)
	fight := h.completedFights[0]
	require.Equal(t, base, fight.Start)
	require.Equal(t, death, fight.End)
	require.Len(t, fight.Hostiles[boss].Activity, 1)
	result, err := h.fightEncounter(fight)
	require.NoError(t, err)
	require.Equal(t, "Lord Alexei Barov", result.Name)
	require.Equal(t, encounter.KillTypeClean, result.KillType)
}

func TestForeverOverlappingBossMarkersPreserveFight(t *testing.T) {
	t.Parallel()
	for _, firstEntry := range []uint32{10432, 10433} {
		for _, endBeforeDeath := range []bool{false, true} {
			name := "Vectus first"
			if firstEntry == 10433 {
				name = "Marduk first"
			}
			if endBeforeDeath {
				name += "/end before death"
			} else {
				name += "/late ends"
			}
			t.Run(name, func(t *testing.T) {
				t.Parallel()
				ctx := parsectx.With(context.Background(), parsectx.Context{
					Flavor: database.WoWFlavor{database.FlavorWoWForever}, Format: database.LogFormatV22Cleu,
				})
				h := newFinalizeTestHookableWithContext(t, ctx, ScholomanceFactory.Hostiles(database.WoWFlavor{database.FlavorWoWForever}).HostileEntries())
				base := time.Date(2026, time.December, 2, 17, 13, 2, 433_000_000, time.UTC)
				player, vectus, marduk := guid.GUID(1), creatureGUID(10432, 1), creatureGUID(10433, 1)
				boundary := func(at time.Time, id int32, active bool) {
					t.Helper()
					name := "Vectus"
					if id == 2809 {
						name = "Marduk Blackpool"
					}
					success := true
					require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at), Active: active, EncounterID: id, Name: name, Success: &success}))
				}
				boundary(base, 2813, true)
				require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(2 * time.Second)), Caster: &player, Target: vectus, Amount: 1}))
				boundary(base.Add(12*time.Second), 2809, true)
				require.Empty(t, h.completedFights)
				require.Equal(t, "Vectus", h.currentFight.AuthoritativeName, "joining marker does not replace the fight identity")
				require.True(t, h.HasExplicitEncounter(2813))
				require.True(t, h.HasExplicitEncounter(2809))
				require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(14 * time.Second)), Caster: &player, Target: marduk, Amount: 1}))
				first, last, firstID, lastID := vectus, marduk, int32(2813), int32(2809)
				if firstEntry == 10433 {
					first, last, firstID, lastID = marduk, vectus, 2809, 2813
				}
				if endBeforeDeath {
					boundary(base.Add(31*time.Second), firstID, false)
				}
				firstDeath := base.Add(31*time.Second + 5*time.Millisecond)
				require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(firstDeath), Victim: first, Killer: &player}))
				require.Empty(t, h.completedFights, "first boss death must not end the combined fight")
				require.True(t, h.currentFight.active())
				require.True(t, h.Characters.ExplicitEncounterActive())
				// The surviving boss keeps its original period, including across
				// successful END markers for the other boss.
				require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(40 * time.Second)), Caster: &player, Target: last, Amount: 1}))
				if endBeforeDeath {
					boundary(base.Add(49*time.Second), lastID, false)
				}
				death := base.Add(49*time.Second + 5*time.Millisecond)
				require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(death), Victim: last, Killer: &player}))
				require.Len(t, h.completedFights, 1)
				require.Nil(t, h.currentFight)
				require.False(t, h.Characters.ExplicitEncounterActive())
				if !endBeforeDeath {
					boundary(death.Add(time.Millisecond), firstID, false)
					boundary(death.Add(2*time.Millisecond), lastID, false)
				}
				require.False(t, h.HasExplicitEncounter(firstID))
				require.False(t, h.HasExplicitEncounter(lastID))
				fight := h.completedFights[0]
				require.Equal(t, base, fight.Start)
				require.Equal(t, death, fight.End)
				require.Len(t, fight.Hostiles[vectus].Activity, 1)
				require.Len(t, fight.Hostiles[marduk].Activity, 1)
				result, err := h.fightEncounter(fight)
				require.NoError(t, err)
				require.Equal(t, "Vectus & Marduk Blackpool", result.Name)
				require.Equal(t, encounter.KillTypeClean, result.KillType)
			})
		}
	}
}
