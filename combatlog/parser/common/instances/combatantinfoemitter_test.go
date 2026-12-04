package instances

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/armory"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/types/castv2"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/creatures"
	"github.com/Emyrk/chronicle/database"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCombatantInfoEmitter_FightStarted(t *testing.T) {
	t.Parallel()

	playerGUID := mustGUID(t, "0x0000000000000001")
	units := unitdb.New(database.WoWFlavor{})
	tracker := armory.New(units)
	tracker.Players[playerGUID] = combatant.Combatant{
		Name: "TestPlayer",
		Guid: playerGUID,
		GearSetups: []combatant.GearItem{
			{ItemID: 12345, EnchantID: intPtr(100)},
			{ItemID: 67890},
		},
	}

	chars := characters.NewCharacters(units, creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var emitted []*messages.Combatant
	cie := &CombatantInfoEmitter{
		armory:     tracker,
		characters: chars,
		emit: func(evt *messages.Combatant) {
			emitted = append(emitted, evt)
		},
	}

	now := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	msg := &messages.Damage{
		MessageBase: messages.Base(now),
		Caster:      &playerGUID,
		Target:      mustGUID(t, "0x0030000000000002"),
	}

	// Make the player active by processing a message that affects them.
	_, err := chars.Process(msg)
	require.NoError(t, err)

	// Now fire FightStarted.
	cie.FightStarted(uuid.New(), msg)

	require.Len(t, emitted, 1)
	assert.Equal(t, playerGUID, emitted[0].Guid)
	assert.Equal(t, "TestPlayer", emitted[0].Name)
	assert.Len(t, emitted[0].GearSetups, 2)
	assert.Equal(t, 12345, emitted[0].GearSetups[0].ItemID)
}

func TestCombatantInfoEmitter_FightStartedUsesParseWidePlayerData(t *testing.T) {
	t.Parallel()

	playerGUID := mustGUID(t, "0x0000000000000001")
	units := unitdb.New(database.WoWFlavor{})
	units.UpdatePlayer(combatant.Combatant{
		Name: "TestPlayer",
		Guid: playerGUID,
		GearSetups: []combatant.GearItem{
			{ItemID: 12345, EnchantID: intPtr(100)},
		},
	})
	tracker := armory.New(units)
	tracker.Players[playerGUID] = combatant.Combatant{
		Name: "CurrentName",
		Guid: playerGUID,
	}
	chars := characters.NewCharacters(units, creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var emitted []*messages.Combatant
	cie := &CombatantInfoEmitter{
		armory:     tracker,
		characters: chars,
		units:      units,
		emit: func(evt *messages.Combatant) {
			emitted = append(emitted, evt)
		},
	}

	now := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	msg := &messages.Damage{
		MessageBase: messages.Base(now),
		Caster:      &playerGUID,
		Target:      mustGUID(t, "0x0030000000000002"),
	}
	_, err := chars.Process(msg)
	require.NoError(t, err)

	cie.FightStarted(uuid.New(), msg)

	require.Len(t, emitted, 1)
	assert.Equal(t, playerGUID, emitted[0].Guid)
	assert.Equal(t, "CurrentName", emitted[0].Name)
	require.Len(t, emitted[0].GearSetups, 1)
	assert.Equal(t, 12345, emitted[0].GearSetups[0].ItemID)
}

func TestCombatantInfoEmitter_NoDataInArmory(t *testing.T) {
	t.Parallel()

	playerGUID := mustGUID(t, "0x0000000000000001")
	units := unitdb.New(database.WoWFlavor{})
	tracker := armory.New(units)
	// Don't add any player data to the armory.

	chars := characters.NewCharacters(units, creatures.TurtleCharacterFactories(), identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	var emitted []*messages.Combatant
	cie := &CombatantInfoEmitter{
		armory:     tracker,
		characters: chars,
		emit: func(evt *messages.Combatant) {
			emitted = append(emitted, evt)
		},
	}

	now := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	msg := &messages.Damage{
		MessageBase: messages.Base(now),
		Caster:      &playerGUID,
		Target:      mustGUID(t, "0x0030000000000002"),
	}

	_, err := chars.Process(msg)
	require.NoError(t, err)

	cie.FightStarted(uuid.New(), msg)

	// No combatant info should be emitted since the armory has no data.
	assert.Empty(t, emitted)
}

func intPtr(i int) *int {
	return &i
}

func TestCombatantInfoEmitter_TalentCorrections(t *testing.T) {
	t.Parallel()
	id := mustGUID(t, "0x0000000000000001")
	units := unitdb.New(nil)
	original := combatant.Combatant{Guid: id, Name: "Paladin", Talents: &combatant.Talents{Summary: [3]uint8{0, 0, 51}}}
	units.UpdatePlayer(original)
	tracker := armory.New(units)
	tracker.Players[id] = original
	var emitted []*messages.Combatant
	ce := &CombatantInfoEmitter{armory: tracker, units: units, strategy: EmitAllPlayers, emit: func(m *messages.Combatant) { emitted = append(emitted, m) }}
	msg := &messages.SpellGo{Caster: id}
	ce.FightStarted(uuid.Nil, msg)
	require.Len(t, emitted, 1)
	inferred := original
	inferred.Talents = nil
	inferred.InferredSpecialization = &combatant.InferredSpecialization{Spec: "Holy", SpellID: 53563}
	inferred.TalentEpoch = 1
	units.Players[id] = inferred
	require.NoError(t, ce.ProcessMessage(true, uuid.Nil, msg))
	require.Len(t, emitted, 2)
	require.Nil(t, emitted[1].Talents)
	require.Equal(t, "Holy", emitted[1].InferredSpecialization.Spec)
	require.NoError(t, ce.ProcessMessage(true, uuid.Nil, msg))
	require.Len(t, emitted, 2)
	// A respec is an explicit clearing correction, not a missing update.
	inferred.InferredSpecialization = nil
	inferred.TalentEpoch++
	units.Players[id] = inferred
	require.NoError(t, ce.ProcessMessage(true, uuid.Nil, msg))
	require.Len(t, emitted, 3)
	require.Nil(t, emitted[2].Talents)
	require.Nil(t, emitted[2].InferredSpecialization)
	inferred.Talents = &combatant.Talents{Summary: [3]uint8{51, 0, 0}}
	units.Players[id] = inferred
	require.NoError(t, ce.ProcessMessage(true, uuid.Nil, msg))
	require.Len(t, emitted, 4)
	require.Equal(t, inferred.Talents, emitted[3].Talents)
	require.Equal(t, original.Talents, emitted[0].Talents)
	require.Equal(t, "Holy", emitted[1].InferredSpecialization.Spec)
	// An inactive interval cannot append corrections to the completed fight.
	units.Players[id] = original
	require.NoError(t, ce.ProcessMessage(false, uuid.Nil, msg))
	require.Len(t, emitted, 4)
}

func TestCombatantInfoEmitter_LegacyCastCorrection(t *testing.T) {
	t.Parallel()
	id := mustGUID(t, "0x000000000000000A")
	units := unitdb.New(nil)
	units.Players[id] = combatant.Combatant{Guid: id, InferredSpecialization: &combatant.InferredSpecialization{Spec: "Holy", SpellID: 53563}, TalentEpoch: 1}
	var emitted []*messages.Combatant
	ce := &CombatantInfoEmitter{armory: armory.New(units), units: units, emit: func(m *messages.Combatant) { emitted = append(emitted, m) }}
	cast, err := castv2.ParseCast("CAST: 0x000000000000000A(Paladin) casts Beacon of Light(53563).")
	require.NoError(t, err)
	require.NoError(t, ce.ProcessMessage(true, uuid.Nil, &messages.Cast{CastV2: cast})) //nolint:staticcheck // Deliberate support for the legacy CAST transport.
	require.Len(t, emitted, 1)
	require.Equal(t, "Holy", emitted[0].InferredSpecialization.Spec)
}
