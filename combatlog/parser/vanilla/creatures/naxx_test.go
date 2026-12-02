package creatures_test

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/creatures"
	"github.com/Emyrk/chronicle/database"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/phases"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/stretchr/testify/require"
)

func TestThaddiusParty_BridgesAddsIntoBossPhase(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	thaddius := creatureGUID(15928, 0x1)
	stalagg := creatureGUID(15929, 0x2)
	feugen := creatureGUID(15930, 0x3)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	msgs := []messages.Message{
		damage(base, player, feugen),
		damage(base.Add(1*time.Second), player, stalagg),
		slain(base.Add(2*time.Second), player, feugen),
		slain(base.Add(3*time.Second), player, stalagg),
	}

	for _, msg := range msgs {
		_, err := chars.Process(msg)
		require.NoError(t, err)
	}

	feugenChar, ok := chars.Get(feugen)
	require.True(t, ok)
	require.True(t, feugenChar.IsActive(), "feugen should stay active after pending death")

	stalaggChar, ok := chars.Get(stalagg)
	require.True(t, ok)
	require.True(t, stalaggChar.IsActive(), "stalagg should stay active after pending death")

	_, err := chars.Process(damage(base.Add(4*time.Second), player, thaddius))
	require.NoError(t, err)
	_, err = chars.Process(damage(base.Add(5*time.Second), player, thaddius))
	require.NoError(t, err)

	require.False(t, feugenChar.IsActive())
	require.False(t, stalaggChar.IsActive())

	feugenPeriods := feugenChar.Periods()
	require.Len(t, feugenPeriods, 1)
	require.Equal(t, period.EndStateSlain, feugenPeriods[0].EndState)
	require.Equal(t, "thaddius_phase_transition", feugenPeriods[0].End.Reason)

	stalaggPeriods := stalaggChar.Periods()
	require.Len(t, stalaggPeriods, 1)
	require.Equal(t, period.EndStateSlain, stalaggPeriods[0].EndState)
	require.Equal(t, "thaddius_phase_transition", stalaggPeriods[0].End.Reason)
}

func TestThaddiusParty_TransitionTimeoutFinalizesAdds(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	feugen := creatureGUID(15930, 0x1)
	dummyTarget := creatureGUID(16017, 0x2)

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	_, err := chars.Process(damage(base, player, feugen))
	require.NoError(t, err)
	_, err = chars.Process(slain(base.Add(1*time.Second), player, feugen))
	require.NoError(t, err)

	feugenChar, ok := chars.Get(feugen)
	require.True(t, ok)
	require.True(t, feugenChar.IsActive(), "feugen should still be active while death is pending")

	_, err = chars.Process(damage(base.Add(25*time.Second), player, dummyTarget))
	require.NoError(t, err)

	require.False(t, feugenChar.IsActive())
	periods := feugenChar.Periods()
	require.Len(t, periods, 1)
	require.Equal(t, period.EndStateSlain, periods[0].EndState)
	require.Equal(t, "thaddius_transition_timeout", periods[0].End.Reason)
}

func TestGothikParty_StartsOnAnyAdd_WithSinglePendingAnchor(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	unrelentingTrainee := creatureGUID(16124, 0x10)
	unrelentingDeathknight := creatureGUID(16125, 0x11)
	spectralTrainee := creatureGUID(16127, 0x12)

	base := time.Date(2026, time.January, 2, 0, 0, 0, 0, time.UTC)
	msgs := []messages.Message{
		damage(base, player, unrelentingTrainee),
		slain(base.Add(1*time.Second), player, unrelentingTrainee),
		damage(base.Add(10*time.Second), player, unrelentingDeathknight),
		slain(base.Add(11*time.Second), player, unrelentingDeathknight),
		damage(base.Add(40*time.Second), player, spectralTrainee),
		slain(base.Add(41*time.Second), player, spectralTrainee),
	}

	for _, msg := range msgs {
		_, err := chars.Process(msg)
		require.NoError(t, err)
	}

	activeAdds := 0
	inactiveAdds := 0
	for _, id := range []guid.GUID{unrelentingTrainee, unrelentingDeathknight, spectralTrainee} {
		char, ok := chars.Get(id)
		require.True(t, ok)
		if char.IsActive() {
			activeAdds++
			continue
		}

		inactiveAdds++
		periods := char.Periods()
		require.Len(t, periods, 1)
		require.Equal(t, period.EndStateSlain, periods[0].EndState)
	}

	require.Equal(t, 1, activeAdds, "expected exactly one add to remain active as anchor")
	require.Equal(t, 2, inactiveAdds, "expected two non-anchor adds to be inactive")
}

func TestGothikParty_EndsOnBossDeath_FlushesPendingAdds(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	gothik := creatureGUID(16060, 0x20)
	unrelentingTrainee := creatureGUID(16124, 0x21)

	base := time.Date(2026, time.January, 2, 1, 0, 0, 0, time.UTC)
	msgs := []messages.Message{
		damage(base, player, unrelentingTrainee),
		slain(base.Add(1*time.Second), player, unrelentingTrainee),
		damage(base.Add(20*time.Second), player, gothik),
		slain(base.Add(21*time.Second), player, gothik),
	}

	for _, msg := range msgs {
		_, err := chars.Process(msg)
		require.NoError(t, err)
	}

	addChar, ok := chars.Get(unrelentingTrainee)
	require.True(t, ok)
	require.False(t, addChar.IsActive(), "pending add should be finalized when Gothik dies")

	addPeriods := addChar.Periods()
	require.Len(t, addPeriods, 1)
	require.Equal(t, period.EndStateSlain, addPeriods[0].EndState)
	require.Equal(t, "allowed_to_die", addPeriods[0].End.Reason)

	bossChar, ok := chars.Get(gothik)
	require.True(t, ok)
	require.False(t, bossChar.IsActive())

	bossPeriods := bossChar.Periods()
	require.Len(t, bossPeriods, 1)
	require.Equal(t, period.EndStateSlain, bossPeriods[0].EndState)
	require.Equal(t, characters.ReasonSlain, bossPeriods[0].End.Reason)
}

func TestGothikParty_TimesOutWithoutBossDeath(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	unrelentingTrainee := creatureGUID(16124, 0x30)
	spectralDeathknight := creatureGUID(16148, 0x31)
	dummyTarget := creatureGUID(16017, 0x32)

	base := time.Date(2026, time.January, 2, 2, 0, 0, 0, time.UTC)
	msgs := []messages.Message{
		damage(base, player, unrelentingTrainee),
		slain(base.Add(1*time.Second), player, unrelentingTrainee),
		damage(base.Add(30*time.Second), player, spectralDeathknight),
		slain(base.Add(31*time.Second), player, spectralDeathknight),
		damage(base.Add(95*time.Second), player, dummyTarget),
	}

	for _, msg := range msgs {
		_, err := chars.Process(msg)
		require.NoError(t, err)
	}

	timeoutAdds := 0
	for _, id := range []guid.GUID{unrelentingTrainee, spectralDeathknight} {
		char, ok := chars.Get(id)
		require.True(t, ok)
		require.False(t, char.IsActive(), "all adds should be inactive after timeout path")

		periods := char.Periods()
		require.Len(t, periods, 1)
		if periods[0].EndState == period.EndStateTimeout {
			timeoutAdds++
		}
	}

	require.Equal(t, 1, timeoutAdds, "expected exactly one anchored add to end via timeout")
}

func TestKelThuzadRoom_AddIsFinalizedWhenBossEngagesOrDies(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	kelThuzad := creatureGUID(15990, 0x40)
	soldier := creatureGUID(16427, 0x41)

	base := time.Date(2026, time.January, 2, 3, 0, 0, 0, time.UTC)
	msgs := []messages.Message{
		damage(base, player, soldier),
		slain(base.Add(1*time.Second), player, soldier),
		damage(base.Add(20*time.Second), player, kelThuzad),
		slain(base.Add(21*time.Second), player, kelThuzad),
	}

	for _, msg := range msgs {
		_, err := chars.Process(msg)
		require.NoError(t, err)
	}

	soldierChar, ok := chars.Get(soldier)
	require.True(t, ok)
	require.False(t, soldierChar.IsActive(), "kel'thuzad room add should not remain active after boss engage/death")

	soldierPeriods := soldierChar.Periods()
	require.Len(t, soldierPeriods, 1)
	require.Equal(t, period.EndStateSlain, soldierPeriods[0].EndState)
	require.Contains(t, []string{"allowed_to_die", "boss_death_flush"}, soldierPeriods[0].End.Reason)

	bossChar, ok := chars.Get(kelThuzad)
	require.True(t, ok)
	require.False(t, bossChar.IsActive())
}

func TestKelThuzadPhaseTransition_EmitsWhenBossTakesDamage(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(t phases.Transition) {
		transitions = append(transitions, t)
	})

	player := guid.GUID(0x1)
	kelThuzad := creatureGUID(15990, 0x50)
	soldier := creatureGUID(16427, 0x51)
	base := time.Date(2026, time.January, 2, 4, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, soldier))
	require.NoError(t, err)
	require.Empty(t, transitions, "damage to a phase-1 add should not start phase 2")

	zeroDamage := damage(base.Add(time.Second), player, kelThuzad)
	zeroDamage.Amount = 0
	_, err = chars.Process(zeroDamage)
	require.NoError(t, err)
	require.Empty(t, transitions, "zero damage should not start phase 2")

	transitionTime := base.Add(2 * time.Second)
	_, err = chars.Process(damage(transitionTime, player, kelThuzad))
	require.NoError(t, err)
	require.Len(t, transitions, 1)
	require.Equal(t, creatures.KelThuzadPhaseKeyP2, transitions[0].ToPhaseKey)
	require.Equal(t, transitionTime, transitions[0].Timestamp)
	require.Equal(t, kelThuzad, transitions[0].SourceGUID)

	_, err = chars.Process(damage(base.Add(3*time.Second), player, kelThuzad))
	require.NoError(t, err)
	require.Len(t, transitions, 1, "later damage should not emit duplicate transitions")
}

func TestKelThuzadPhaseTransition_ResetsAfterInactivityWipe(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var transitions []phases.Transition
	chars.SetPhaseTransitionCallback(func(t phases.Transition) {
		transitions = append(transitions, t)
	})

	player := guid.GUID(0x1)
	kelThuzad := creatureGUID(15990, 0x52)
	base := time.Date(2026, time.January, 2, 5, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, kelThuzad))
	require.NoError(t, err)
	require.Len(t, transitions, 1)

	_, err = chars.Process(damage(base.Add(2*time.Minute), player, kelThuzad))
	require.NoError(t, err)
	require.Len(t, transitions, 2, "a pull after an inactivity wipe should emit a fresh phase transition")
}

func TestKelThuzadPhaseDefinitions_PhaseProvider(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	player := guid.GUID(0x1)
	kelThuzad := creatureGUID(15990, 0x53)
	base := time.Date(2026, time.January, 2, 6, 0, 0, 0, time.UTC)

	_, err := chars.Process(damage(base, player, kelThuzad))
	require.NoError(t, err)

	kelThuzadChar, ok := chars.Get(kelThuzad)
	require.True(t, ok)
	pp, ok := kelThuzadChar.(phases.PhaseProvider)
	require.True(t, ok, "kel'thuzad should implement PhaseProvider through its wrappers")

	defs := pp.PhaseDefinitions()
	require.NotNil(t, defs)
	require.Equal(t, "Kel'Thuzad", defs.EncounterName)
	require.Equal(t, []phases.Definition{
		{Key: creatures.KelThuzadPhaseKeyP1, Name: "Adds", Order: 0},
		{Key: creatures.KelThuzadPhaseKeyP2, Name: "Boss", Order: 1},
	}, defs.Definitions)
}

func TestNewGothikParty_MatchesOnlyExpectedEntries(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	for _, entry := range []uint32{16060, 16124, 16125, 16126, 16127, 16148, 16149, 16150} {
		id := creatureGUID(entry, entry)
		require.True(t, id.IsCreature())
		gotEntry, ok := id.GetEntry()
		require.True(t, ok)
		require.Equal(t, entry, gotEntry)

		created, ok := creatures.NewGothikRoom(id, chars)
		require.True(t, ok)
		require.NotNil(t, created)
	}

	created, ok := creatures.NewGothikRoom(creatureGUID(16028, 0x99), chars)
	require.False(t, ok)
	require.Nil(t, created)

	created, ok = creatures.NewGothikRoom(guid.GUID(0x1), chars)
	require.False(t, ok)
	require.Nil(t, created)
}

func TestNewThaddiusParty_MatchesOnlyExpectedEntries(t *testing.T) {
	t.Parallel()

	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	for _, entry := range []uint32{15928, 15929, 15930} {
		id := creatureGUID(entry, entry)
		require.True(t, id.IsCreature())
		gotEntry, ok := id.GetEntry()
		require.True(t, ok)
		require.Equal(t, entry, gotEntry)

		created, ok := creatures.NewThaddiusParty(id, chars)
		require.True(t, ok)
		require.NotNil(t, created)
	}

	created, ok := creatures.NewThaddiusParty(creatureGUID(16028, 0x99), chars)
	require.False(t, ok)
	require.Nil(t, created)

	created, ok = creatures.NewThaddiusParty(guid.GUID(0x1), chars)
	require.False(t, ok)
	require.Nil(t, created)
}

func creatureGUID(entry uint32, seed uint32) guid.GUID {
	return guid.GUID(0xF130000000000000 | uint64(entry&0xFFFFFF)<<24 | uint64(seed&0xFFFFFF))
}

func damage(ts time.Time, caster guid.GUID, target guid.GUID) *messages.Damage {
	return &messages.Damage{
		MessageBase: messages.Base(ts),
		Caster:      &caster,
		Target:      target,
		Amount:      1,
	}
}

func slain(ts time.Time, killer guid.GUID, victim guid.GUID) *messages.Slain {
	return &messages.Slain{
		MessageBase: messages.Base(ts),
		Victim:      victim,
		Killer:      &killer,
	}
}

func TestThaddiusParty_ClientFailuresBridgeRecordingStall(t *testing.T) {
	t.Parallel()
	chars := characters.NewCharacters(unitdb.New(database.WoWFlavor{database.FlavorVanilla}), creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))
	player := guid.GUID(0x85F08)
	boss := guid.GUID(0xF130003E380159A0)
	// From MH72512wxEta6vLI: normal combat stops at 16:00:06.390,
	// local failures continue until 16:01:33.640, combat resumes at
	// 16:02:17.625, and Thaddius dies at 16:02:29.547.
	start := time.UnixMilli(1792425606390)
	_, err := chars.Process(damage(start, player, boss))
	require.NoError(t, err)
	for _, offset := range []time.Duration{2 * time.Second, 30 * time.Second, 59 * time.Second, 87250 * time.Millisecond} {
		_, err = chars.Process(&messages.SpellFail{MessageBase: messages.Base(start.Add(offset)), Caster: player, FailedByServer: false})
		require.NoError(t, err)
	}
	_, err = chars.Process(damage(time.UnixMilli(1792425737625), player, boss))
	require.NoError(t, err)
	_, err = chars.Process(slain(time.UnixMilli(1792425749547), player, boss))
	require.NoError(t, err)
	character, ok := chars.Get(boss)
	require.True(t, ok)
	require.False(t, character.IsActive())
	periods := character.Periods()
	require.Len(t, periods, 1, "the kill must not become a separate 11.922-second period")
	require.Equal(t, start, periods[0].Start.Timestamp.Date())
	require.Equal(t, time.UnixMilli(1792425749547), periods[0].End.Timestamp.Date())
	require.Equal(t, period.EndStateSlain, periods[0].EndState)
}
