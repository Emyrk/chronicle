package participants

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
)

func TestNoKnownParticipantsAlive(t *testing.T) {
	t.Parallel()

	tracker := New()
	fightID := uuid.New()
	start := time.Date(2026, time.November, 5, 3, 17, 0, 0, time.UTC)
	boss := guid.GUID(0xF13000808A000424)
	playerOne := guid.GUID(1)
	playerTwo := guid.GUID(2)

	require.False(t, tracker.NoKnownParticipantsAlive())

	pull := &messages.Damage{
		MessageBase: messages.Base(start),
		Caster:      &playerOne,
		Target:      boss,
		Amount:      1,
		HitType:     types.HitTypeHit,
	}
	tracker.FightStarted(fightID, pull)
	require.NoError(t, tracker.ProcessMessage(true, fightID, pull))
	require.False(t, tracker.NoKnownParticipantsAlive())

	require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Slain{
		MessageBase: messages.Base(start.Add(time.Second)),
		Victim:      playerOne,
	}))
	require.True(t, tracker.NoKnownParticipantsAlive())

	require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Heal{
		MessageBase: messages.Base(start.Add(2 * time.Second)),
		Caster:      playerTwo,
		Target:      playerTwo,
		Amount:      1,
	}))
	require.False(t, tracker.NoKnownParticipantsAlive())

	require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Damage{
		MessageBase: messages.Base(start.Add(3 * time.Second)),
		Caster:      &boss,
		Target:      playerTwo,
		Amount:      100,
		Overkill:    1,
		HitType:     types.HitTypeHit,
	}))
	require.True(t, tracker.NoKnownParticipantsAlive())

	require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Resurrection{
		MessageBase: messages.Base(start.Add(4 * time.Second)),
		Source:      playerTwo,
		Target:      playerOne,
	}))
	require.False(t, tracker.NoKnownParticipantsAlive())
}

func TestNoKnownParticipantsAliveResetsBetweenFights(t *testing.T) {
	t.Parallel()

	tracker := New()
	player := guid.GUID(1)
	boss := guid.GUID(0xF13000808A000424)
	start := time.Date(2026, time.November, 5, 3, 17, 0, 0, time.UTC)

	firstFight := uuid.New()
	tracker.FightStarted(firstFight, &messages.Slain{
		MessageBase: messages.Base(start),
		Victim:      player,
	})
	require.True(t, tracker.NoKnownParticipantsAlive())
	tracker.FightEnded(firstFight, messages.TimedOut(start.Add(time.Second)))
	require.False(t, tracker.NoKnownParticipantsAlive())

	tracker.FightStarted(uuid.New(), &messages.Damage{
		MessageBase: messages.Base(start.Add(time.Minute)),
		Caster:      &player,
		Target:      boss,
		Amount:      1,
		HitType:     types.HitTypeHit,
	})
	require.False(t, tracker.NoKnownParticipantsAlive())
}

func TestDivineInterventionCountsAsUnavailableNotDead(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name string
		aura messages.Aura
	}{
		{name: "raw ID", aura: messages.Aura{SpellID: 19753}},
		{name: "spell data", aura: messages.Aura{SpellData: &chrondbc.Spell{ID: 19753}}},
		{name: "legacy name", aura: messages.Aura{SpellName: "Divine Intervention"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			tracker := New()
			fightID := uuid.New()
			at := time.Date(2026, time.November, 19, 2, 3, 2, 0, time.UTC)
			paladin, recipient := guid.GUID(1), guid.GUID(2)
			tracker.FightStarted(fightID, &messages.Slain{MessageBase: messages.Base(at), Victim: paladin})
			aura := tc.aura
			aura.MessageBase = messages.Base(at.Add(time.Millisecond))
			aura.Target, aura.Source, aura.State = recipient, &paladin, types.AuraStateAdded
			require.NoError(t, tracker.ProcessMessage(true, fightID, &aura))
			require.True(t, tracker.NoKnownParticipantsAlive())
			require.NotContains(t, tracker.dead, recipient, "DI must not record a real death")

			// Healing or lingering damage mentioning the protected player must not
			// make them a survivor for surrender detection.
			require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Heal{
				MessageBase: messages.Base(at.Add(2 * time.Millisecond)), Caster: recipient, Target: recipient,
			}))
			require.True(t, tracker.NoKnownParticipantsAlive())

			aura.State = types.AuraStateRemoved
			require.NoError(t, tracker.ProcessMessage(true, fightID, &aura))
			require.False(t, tracker.NoKnownParticipantsAlive(), "removing DI makes a living recipient available again")

			aura.State = types.AuraStateAdded
			require.NoError(t, tracker.ProcessMessage(true, fightID, &aura))
			require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Slain{
				MessageBase: messages.Base(at.Add(3 * time.Millisecond)), Victim: recipient,
			}))
			aura.State = types.AuraStateRemoved
			require.NoError(t, tracker.ProcessMessage(true, fightID, &aura))
			require.True(t, tracker.NoKnownParticipantsAlive(), "removing DI must not undo a real death")
			require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Resurrection{
				MessageBase: messages.Base(at.Add(4 * time.Millisecond)), Source: recipient, Target: paladin,
			}))
			require.False(t, tracker.NoKnownParticipantsAlive())

			// Even if a removal event is absent, DI must not leak into a new fight.
			aura.State = types.AuraStateAdded
			require.NoError(t, tracker.ProcessMessage(true, fightID, &aura))
			tracker.FightEnded(fightID, messages.TimedOut(at.Add(time.Minute)))
			tracker.FightStarted(uuid.New(), &messages.Heal{
				MessageBase: messages.Base(at.Add(2 * time.Minute)), Caster: recipient, Target: recipient,
			})
			require.False(t, tracker.NoKnownParticipantsAlive())
		})
	}
}

func TestFeignDeathCountsAsUnavailableUntilParticipationResumes(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name string
		cast messages.SpellGo
	}{
		{name: "native cast", cast: messages.SpellGo{SpellID: 5384}},
		{name: "inferred cast", cast: messages.SpellGo{SpellData: &chrondbc.Spell{ID: 28728}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			tracker := New()
			fightID := uuid.New()
			hunter, boss := guid.GUID(1), guid.GUID(0xF130008067000001)
			at := time.Date(2026, time.November, 19, 3, 33, 53, 0, time.UTC)
			cast := tc.cast
			cast.MessageBase = messages.Base(at, messages.WithSynthetic())
			cast.Caster = hunter
			tracker.FightStarted(fightID, &cast)
			require.True(t, tracker.NoKnownParticipantsAlive())
			require.NotContains(t, tracker.dead, hunter)

			// A periodic tick or synthetic metadata is not evidence of standing up.
			require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Damage{
				MessageBase: messages.Base(at.Add(time.Second)), Caster: &hunter, Target: boss,
				Amount: 1, HitType: types.HitTypePeriodic,
			}))
			require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Combatant{
				MessageBase: messages.Base(at.Add(2 * time.Second)),
			}))
			require.True(t, tracker.NoKnownParticipantsAlive())
			require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Damage{
				MessageBase: messages.Base(at.Add(3 * time.Second)), Caster: &hunter, Target: boss,
				Amount: 1, HitType: types.HitTypeHit,
			}))
			require.False(t, tracker.NoKnownParticipantsAlive())

			for _, resume := range []messages.Message{
				&messages.SpellStart{MessageBase: messages.Base(at), Caster: hunter, SpellID: 75},
				&messages.SpellGo{MessageBase: messages.Base(at), Caster: hunter, SpellID: 75},
				&messages.Aura{MessageBase: messages.Base(at), Target: hunter, SpellID: 5384, State: types.AuraStateRemoved},
				&messages.Resurrection{MessageBase: messages.Base(at), Target: hunter},
			} {
				require.NoError(t, tracker.ProcessMessage(true, fightID, &cast))
				require.True(t, tracker.NoKnownParticipantsAlive())
				require.NoError(t, tracker.ProcessMessage(true, fightID, resume))
				require.False(t, tracker.NoKnownParticipantsAlive(), "%T restores participation", resume)
			}

			require.NoError(t, tracker.ProcessMessage(true, fightID, &messages.Aura{
				MessageBase: messages.Base(at), Target: hunter, SpellID: 5384, State: types.AuraStateAdded,
			}))
			require.True(t, tracker.NoKnownParticipantsAlive())
			tracker.FightEnded(fightID, messages.TimedOut(at.Add(time.Minute)))
			tracker.FightStarted(uuid.New(), &messages.Damage{
				MessageBase: messages.Base(at.Add(2 * time.Minute)), Caster: &hunter, Target: boss,
				Amount: 1, HitType: types.HitTypePeriodic,
			})
			require.False(t, tracker.NoKnownParticipantsAlive(), "Feign Death must not leak between fights")
		})
	}
}
