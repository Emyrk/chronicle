package creatures

import (
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/participants"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
)

func newAlgalonTestCharacters() *characters.Characters {
	return characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
		NewCharacterFactories(database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}),
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
}

func processAlgalonAuraRemovals(t *testing.T, all *characters.Characters, target guid.GUID, at time.Time, count int) {
	t.Helper()
	for i := range count {
		_, err := all.Process(&messages.Aura{
			MessageBase: messages.Base(at),
			Target:      target,
			SpellName:   fmt.Sprintf("Removed debuff %d", i),
			State:       types.AuraStateRemoved,
		})
		require.NoError(t, err)
	}
}

func processAlgalonAuraCleanup(t *testing.T, all *characters.Characters, target guid.GUID, at time.Time) {
	t.Helper()
	processAlgalonAuraRemovals(t, all, target, at, algalonAuraCleanupThreshold)
}

func TestAlgalonAuraCleanupWithOneLivingPlayerMarksDefeat(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	player := guid.GUID(1)
	deadPlayer := guid.GUID(2)
	algalon := creatureGUID(algalonEntry)
	all.DB().Update(unitinfo.Info{Guid: algalon, MaxHealth: 2})
	star := creatureGUID(32955)
	start := time.Date(2026, time.August, 26, 16, 6, 30, 0, time.UTC)

	_, err := all.Process(testDamage(start, player, algalon))
	require.NoError(t, err)
	_, err = all.Process(testDamage(start.Add(time.Second), deadPlayer, star))
	require.NoError(t, err)
	_, err = all.Process(&messages.Slain{
		MessageBase: messages.Base(start.Add(2 * time.Second)),
		Victim:      deadPlayer,
	})
	require.NoError(t, err)

	lastDamage := start.Add(3 * time.Second)
	_, err = all.Process(testDamage(lastDamage, player, algalon))
	require.NoError(t, err)
	cleanupAt := lastDamage.Add(22 * time.Millisecond)
	processAlgalonAuraCleanup(t, all, algalon, cleanupAt)

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.False(t, boss.IsActive())
	require.Equal(t, period.EndStateSlain, boss.LastEndState())
	require.Equal(t, cleanupAt, boss.Periods()[0].End.Timestamp.Date())

	add, ok := all.Get(star)
	require.True(t, ok)
	require.False(t, add.IsActive())
	require.Equal(t, period.EndStateReset, add.LastEndState())
}

func TestAlgalonAuraCleanupWithNoKnownParticipantsAliveDoesNotMarkDefeat(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	all.SetNoKnownParticipantsAliveProvider(func() bool { return true })
	player := guid.GUID(1)
	algalon := creatureGUID(algalonEntry)
	all.DB().Update(unitinfo.Info{Guid: algalon, MaxHealth: 1})
	lastDamage := time.Date(2026, time.November, 5, 12, 0, 0, 0, time.UTC)

	_, err := all.Process(testDamage(lastDamage, player, algalon))
	require.NoError(t, err)
	processAlgalonAuraCleanup(t, all, algalon, lastDamage.Add(50*time.Millisecond))

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.True(t, boss.IsActive())
	require.NotEqual(t, period.EndStateSlain, boss.LastEndState())
}

func TestAlgalonDelayedAuraCleanupMarksDefeat(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	player := guid.GUID(1)
	algalon := creatureGUID(algalonEntry)
	all.DB().Update(unitinfo.Info{Guid: algalon, MaxHealth: 1})
	lastDamage := time.Date(2026, time.October, 24, 5, 8, 22, 609000000, time.UTC)

	_, err := all.Process(testDamage(lastDamage, player, algalon))
	require.NoError(t, err)

	cleanupAt := lastDamage.Add(901 * time.Millisecond)
	processAlgalonAuraCleanup(t, all, algalon, cleanupAt)

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.False(t, boss.IsActive())
	require.Equal(t, period.EndStateSlain, boss.LastEndState())
	require.Equal(t, cleanupAt, boss.Periods()[0].End.Timestamp.Date())
}

func TestAlgalonPositiveOverkillMarksDefeat(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	player := guid.GUID(1)
	algalon := creatureGUID(algalonEntry)
	at := time.Date(2026, time.August, 26, 16, 6, 30, 0, time.UTC)
	damage := testDamage(at, player, algalon)
	damage.Overkill = 1

	_, err := all.Process(damage)
	require.NoError(t, err)

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.False(t, boss.IsActive())
	require.Equal(t, period.EndStateSlain, boss.LastEndState())
	require.Equal(t, at, boss.Periods()[0].End.Timestamp.Date())
}

func TestAlgalonEvadeMarksDefeat(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	player := guid.GUID(1)
	algalon := creatureGUID(algalonEntry)
	start := time.Date(2026, time.August, 26, 16, 6, 30, 0, time.UTC)

	_, err := all.Process(testDamage(start, player, algalon))
	require.NoError(t, err)
	evade := testDamage(start.Add(time.Second), player, algalon)
	evade.Amount = 0
	evade.HitType = types.HitTypeEvade
	_, err = all.Process(evade)
	require.NoError(t, err)
	_, err = all.Process(messages.TimedOut(evade.Date().Add(characters.ScriptedDefeatEvadeConfirmationWindow)))
	require.NoError(t, err)

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.False(t, boss.IsActive())
	require.Equal(t, period.EndStateSlain, boss.LastEndState())
}

// Evades during combat must not split one attempt into multiple clean kills.
func TestAlgalonEvadeRequiresSurrenderHealth(t *testing.T) {
	t.Parallel()

	for _, damage := range []int32{1, 94, 95} {
		t.Run(fmt.Sprint(damage), func(t *testing.T) {
			t.Parallel()
			all := newAlgalonTestCharacters()
			player := guid.GUID(1)
			algalon := creatureGUID(algalonEntry)
			all.DB().Update(unitinfo.Info{Guid: algalon, MaxHealth: 100})
			start := time.Date(2026, time.December, 10, 3, 43, 28, 0, time.UTC)

			hit := testDamage(start, player, algalon)
			hit.Amount = damage
			_, err := all.Process(hit)
			require.NoError(t, err)
			evade := testDamage(start.Add(6*time.Second), player, algalon)
			evade.Amount = 0
			evade.HitType = types.HitTypeEvade
			_, err = all.Process(evade)
			require.NoError(t, err)
			_, err = all.Process(messages.TimedOut(evade.Date().Add(characters.ScriptedDefeatEvadeConfirmationWindow)))
			require.NoError(t, err)

			boss, ok := all.Get(algalon)
			require.True(t, ok)
			if damage < 95 {
				require.True(t, boss.IsActive(), "evade before surrender health is not a kill")
				require.NotEqual(t, period.EndStateSlain, boss.LastEndState())
			} else {
				require.False(t, boss.IsActive())
				require.Equal(t, period.EndStateSlain, boss.LastEndState())
			}
		})
	}
}

func TestAlgalonEvadeDoesNotUsePreviousAttemptDamage(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	player := guid.GUID(1)
	algalon := creatureGUID(algalonEntry)
	all.DB().Update(unitinfo.Info{Guid: algalon, MaxHealth: 100})
	start := time.Date(2026, time.December, 10, 3, 40, 0, 0, time.UTC)
	hit := testDamage(start, player, algalon)
	hit.Amount = 95
	_, err := all.Process(hit)
	require.NoError(t, err)
	_, err = all.Process(messages.TimedOut(start.Add(2 * time.Minute)))
	require.NoError(t, err)

	// Direct damage starts the next period inside Common, bypassing Algalon's Start.
	_, err = all.Process(testDamage(start.Add(3*time.Minute), player, algalon))
	require.NoError(t, err)
	evade := testDamage(start.Add(3*time.Minute+6*time.Second), player, algalon)
	evade.Amount = 0
	evade.HitType = types.HitTypeEvade
	_, err = all.Process(evade)
	require.NoError(t, err)
	_, err = all.Process(messages.TimedOut(evade.Date().Add(characters.ScriptedDefeatEvadeConfirmationWindow)))
	require.NoError(t, err)

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.Len(t, boss.Periods(), 2)
	require.True(t, boss.IsActive(), "damage from a previous attempt must not confirm surrender")
	require.NotEqual(t, period.EndStateSlain, boss.LastEndState())
}

func TestAlgalonAuraCleanupBelowThresholdRemainsActive(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	player := guid.GUID(1)
	algalon := creatureGUID(algalonEntry)
	all.DB().Update(unitinfo.Info{Guid: algalon, MaxHealth: 1})
	start := time.Date(2026, time.August, 26, 16, 6, 30, 0, time.UTC)

	_, err := all.Process(testDamage(start, player, algalon))
	require.NoError(t, err)
	processAlgalonAuraRemovals(t, all, algalon, start.Add(22*time.Millisecond), algalonAuraCleanupThreshold-1)

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.True(t, boss.IsActive())
	require.NotEqual(t, period.EndStateSlain, boss.LastEndState())
}

func TestAlgalonActivityKeepsAddsActiveUntilDefeat(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	players := []guid.GUID{1, 2, 3}
	algalon := creatureGUID(algalonEntry)
	star := creatureGUID(32955)
	start := time.Date(2026, time.June, 13, 14, 24, 53, 0, time.UTC)

	_, err := all.Process(testDamage(start, players[0], star))
	require.NoError(t, err)
	for offset, player := range players {
		_, err = all.Process(testDamage(start.Add(50*time.Second+time.Duration(offset)*time.Millisecond), player, algalon))
		require.NoError(t, err)
	}
	_, err = all.Process(messages.TimedOut(start.Add(61 * time.Second)))
	require.NoError(t, err)

	add, ok := all.Get(star)
	require.True(t, ok)
	require.True(t, add.IsActive(), "boss activity must prevent the add from timing out")

	lastDamage := start.Add(62 * time.Second)
	_, err = all.Process(testDamage(lastDamage, players[0], algalon))
	require.NoError(t, err)

	cleanupAt := lastDamage.Add(22 * time.Millisecond)
	processAlgalonAuraCleanup(t, all, algalon, cleanupAt)

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.Equal(t, period.EndStateSlain, boss.LastEndState())
	require.False(t, add.IsActive())
	require.Equal(t, period.EndStateReset, add.LastEndState())
	require.Len(t, add.Periods(), 1)
}

func TestAlgalonAuraCleanupBeforeSurrenderHealthRemainsWipe(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	algalon := creatureGUID(algalonEntry)
	all.DB().Update(unitinfo.Info{Guid: algalon, MaxHealth: 1000})
	start := time.Date(2026, time.August, 26, 15, 36, 53, 0, time.UTC)

	for offset, player := range []guid.GUID{1, 2, 3} {
		_, err := all.Process(testDamage(start.Add(time.Duration(offset)*time.Millisecond), player, algalon))
		require.NoError(t, err)
	}
	processAlgalonAuraCleanup(t, all, algalon, start.Add(15*time.Millisecond))

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.True(t, boss.IsActive())
	require.NotEqual(t, period.EndStateSlain, boss.LastEndState())
}

func TestAlgalonAuraCleanupAfterRaidDeathRemainsWipe(t *testing.T) {
	t.Parallel()

	all := newAlgalonTestCharacters()
	players := []guid.GUID{1, 2}
	algalon := creatureGUID(algalonEntry)
	start := time.Date(2026, time.August, 26, 15, 33, 52, 0, time.UTC)

	for offset, player := range players {
		_, err := all.Process(testDamage(start.Add(time.Duration(offset)*time.Millisecond), player, algalon))
		require.NoError(t, err)
	}

	lastDamage := start.Add(time.Second)
	_, err := all.Process(testDamage(lastDamage, players[0], algalon))
	require.NoError(t, err)
	for offset, player := range players {
		_, err := all.Process(&messages.Slain{
			MessageBase: messages.Base(lastDamage.Add(time.Duration(offset+1) * time.Millisecond)),
			Victim:      player,
		})
		require.NoError(t, err)
	}
	processAlgalonAuraCleanup(t, all, algalon, lastDamage.Add(15*time.Millisecond))

	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.True(t, boss.IsActive())
	require.NotEqual(t, period.EndStateSlain, boss.LastEndState())
}

// The November 22 client log ends with eight player deaths, then lingering
// periodic damage and ten distinct debuff removals at 21:33:08.978-.979.
// No maximum-health metadata or boss UNIT_DIED event is present.
func TestAlgalonAuraCleanupWithSurvivingMinorityWithoutHealthMarksDefeat(t *testing.T) {
	t.Parallel()
	all := newAlgalonTestCharacters()
	algalon := creatureGUID(algalonEntry)
	start := time.Date(2026, time.November, 22, 21, 27, 55, 0, time.UTC)
	for player := guid.GUID(1); player <= 10; player++ {
		_, err := all.Process(testDamage(start, player, algalon))
		require.NoError(t, err)
	}
	for player := guid.GUID(1); player <= 8; player++ {
		_, err := all.Process(&messages.Slain{
			MessageBase: messages.Base(start.Add(5 * time.Minute)), Victim: player,
		})
		require.NoError(t, err)
	}
	lastDamage := time.Date(2026, time.November, 22, 21, 33, 8, 978000000, time.UTC)
	// A dead player's DoT can supply the final damage that triggers surrender.
	_, err := all.Process(testDamage(lastDamage, guid.GUID(1), algalon))
	require.NoError(t, err)
	for i, id := range []int32{20185, 49001, 49233, 50536, 51714, 51735, 53742, 55078, 55095, 57970} {
		_, err := all.Process(&messages.Aura{
			MessageBase: messages.Base(lastDamage.Add(time.Duration(i/5) * time.Millisecond)),
			Target:      algalon, SpellData: &chrondbc.Spell{ID: chrondbc.SpellID(id)}, State: types.AuraStateRemoved,
		})
		require.NoError(t, err)
	}
	boss, ok := all.Get(algalon)
	require.True(t, ok)
	require.False(t, boss.IsActive())
	require.Equal(t, period.EndStateSlain, boss.LastEndState())
}

// Ascend confirms a wipe before lingering damage and reset cleanup. Do not
// change the minority-survivor surrender fallback when this cast is absent.
func TestAlgalonAscendPreventsScriptedDefeat(t *testing.T) {
	t.Parallel()
	for _, castSuccess := range []bool{false, true} {
		for _, signal := range []string{"cleanup", "evade", "overkill"} {
			t.Run(fmt.Sprintf("success=%t/%s", castSuccess, signal), func(t *testing.T) {
				t.Parallel()
				all := newAlgalonTestCharacters()
				algalon := creatureGUID(algalonEntry)
				player := guid.GUID(1)
				start := time.Date(2026, time.November, 19, 3, 34, 13, 763000000, time.UTC)
				_, err := all.Process(testDamage(start.Add(-time.Second), player, algalon))
				require.NoError(t, err)
				var cast messages.Message = &messages.SpellStart{
					MessageBase: messages.Base(start), Caster: algalon, SpellID: algalonAscendToTheHeavens,
				}
				if castSuccess {
					cast = &messages.SpellGo{
						MessageBase: messages.Base(start), Caster: algalon, SpellID: algalonAscendToTheHeavens,
					}
				}
				_, err = all.Process(cast)
				require.NoError(t, err)
				lastDamage := start.Add(2 * time.Second)
				damage := testDamage(lastDamage, player, algalon)
				switch signal {
				case "evade":
					damage.HitType = types.HitTypeEvade
				case "overkill":
					damage.Overkill = 1
				}
				_, err = all.Process(damage)
				require.NoError(t, err)
				processAlgalonAuraCleanup(t, all, algalon, lastDamage.Add(500*time.Millisecond))
				_, err = all.Process(messages.TimedOut(lastDamage.Add(time.Second)))
				require.NoError(t, err)
				boss, ok := all.Get(algalon)
				require.True(t, ok)
				require.True(t, boss.IsActive(), "Ascend must not truncate the wipe's final activity")
				require.NotEqual(t, period.EndStateSlain, boss.LastEndState())
				_, err = all.Process(messages.TimedOut(lastDamage.Add(2 * time.Minute)))
				require.NoError(t, err)
				require.False(t, boss.IsActive())
				require.NotEqual(t, period.EndStateSlain, boss.LastEndState())

				// A later attempt must not inherit the previous attempt's wipe flag.
				nextPull := lastDamage.Add(3 * time.Minute)
				_, err = all.Process(testDamage(nextPull, player, algalon))
				require.NoError(t, err)
				processAlgalonAuraCleanup(t, all, algalon, nextPull.Add(time.Millisecond))
				require.Equal(t, period.EndStateSlain, boss.LastEndState())
			})
		}
	}
}

func TestAlgalonOtherCastsDoNotPreventSurrender(t *testing.T) {
	t.Parallel()
	for _, otherCaster := range []bool{false, true} {
		t.Run(fmt.Sprintf("other_caster=%t", otherCaster), func(t *testing.T) {
			t.Parallel()
			all := newAlgalonTestCharacters()
			algalon := creatureGUID(algalonEntry)
			at := time.Date(2026, time.November, 19, 3, 34, 13, 0, time.UTC)
			_, err := all.Process(testDamage(at, guid.GUID(1), algalon))
			require.NoError(t, err)
			caster, spellID := algalon, chrondbc.SpellID(64487)
			if otherCaster {
				caster = creatureGUID(32955)
			} else {
				spellID = 64443 // Big Bang is not a wipe confirmation.
			}
			_, err = all.Process(&messages.SpellStart{
				MessageBase: messages.Base(at.Add(time.Millisecond)), Caster: caster, SpellID: spellID,
			})
			require.NoError(t, err)
			processAlgalonAuraCleanup(t, all, algalon, at.Add(2*time.Millisecond))
			boss, ok := all.Get(algalon)
			require.True(t, ok)
			require.Equal(t, period.EndStateSlain, boss.LastEndState())
		})
	}
}

func TestAlgalonDivineInterventionWipeWithoutAscend(t *testing.T) {
	t.Parallel()
	for _, protected := range []bool{false, true} {
		t.Run(fmt.Sprintf("DI=%t", protected), func(t *testing.T) {
			t.Parallel()
			all := newAlgalonTestCharacters()
			tracker := participants.New()
			all.SetNoKnownParticipantsAliveProvider(tracker.NoKnownParticipantsAlive)
			fightID := uuid.New()
			algalon := creatureGUID(algalonEntry)
			paladin, recipient := guid.GUID(1), guid.GUID(2)
			at := time.Date(2026, time.November, 19, 2, 3, 0, 0, time.UTC)
			pull := testDamage(at, recipient, algalon)
			_, err := all.Process(pull)
			require.NoError(t, err)
			tracker.FightStarted(fightID, pull)
			process := func(m messages.Message) {
				t.Helper()
				_, err := all.Process(m)
				require.NoError(t, err)
				require.NoError(t, tracker.ProcessMessage(true, fightID, m))
			}
			process(testDamage(at.Add(time.Second), paladin, algalon))
			process(&messages.Slain{MessageBase: messages.Base(at.Add(2 * time.Second)), Victim: paladin})
			if protected {
				process(&messages.Aura{
					MessageBase: messages.Base(at.Add(2*time.Second + time.Millisecond)),
					Target:      recipient, Source: &paladin, SpellID: 19753, State: types.AuraStateAdded,
				})
			}
			// No Ascend message is sent. Lingering damage and cleanup must be
			// rejected solely because the last living player is DI-protected.
			lastDamage := at.Add(3 * time.Second)
			process(testDamage(lastDamage, paladin, algalon))
			for i := range algalonAuraCleanupThreshold {
				process(&messages.Aura{
					MessageBase: messages.Base(lastDamage.Add(time.Millisecond)), Target: algalon,
					SpellName: fmt.Sprintf("Cleanup %d", i), State: types.AuraStateRemoved,
				})
			}
			boss, ok := all.Get(algalon)
			require.True(t, ok)
			require.Equal(t, !protected, boss.LastEndState() == period.EndStateSlain)
			require.Equal(t, protected, boss.IsActive())
		})
	}
}
