package instances

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/database"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func mustGUID(t *testing.T, s string) guid.GUID {
	t.Helper()
	g, err := guid.FromString(s)
	require.NoError(t, err)
	return g
}

func TestClassificationEmitter_InjectsKnownHostileVehicleOnFirstSeen(t *testing.T) {
	t.Parallel()

	units := unitdb.New(database.WoWFlavor{})
	const entry uint32 = 33293
	idf := identifier.NewIdentifier(map[uint32]identifier.Identity{
		entry: {
			Affiliation: types.AffiliationHostile,
			Name:        "XT-002 Deconstructor",
			Boss:        true,
		},
	})
	chars := characters.NewCharacters(units, nil, idf)
	vehicleGUID := mustGUID(t, "0xF15000820D000300")
	char, added := chars.Add(vehicleGUID, time.Now())
	require.True(t, added)
	require.Equal(t, types.AffiliationUnknown, units.Classify(vehicleGUID).Affiliation)

	ce := &ClassificationEmitter{
		units:      units,
		characters: chars,
		identifier: idf,
	}
	ce.CharacterAdded(&messages.Damage{}, char)

	classification := units.Classify(vehicleGUID)
	require.Equal(t, types.UnitTypeVehicle, classification.Type)
	require.Equal(t, types.AffiliationHostile, classification.Affiliation)
}

func TestClassificationEmitter_DoesNotInjectKnownHostileCreatureOnFirstSeen(t *testing.T) {
	t.Parallel()

	units := unitdb.New(database.WoWFlavor{})
	const entry uint32 = 33293
	idf := identifier.NewIdentifier(map[uint32]identifier.Identity{
		entry: {
			Affiliation: types.AffiliationHostile,
			Name:        "XT-002 Deconstructor",
			Boss:        true,
		},
	})
	chars := characters.NewCharacters(units, nil, idf)
	creatureGUID := guid.GUID(0xF130000000000001 | uint64(entry)<<24)
	char, added := chars.Add(creatureGUID, time.Now())
	require.True(t, added)
	require.Equal(t, types.AffiliationUnknown, units.Classify(creatureGUID).Affiliation)

	ce := &ClassificationEmitter{
		units:      units,
		characters: chars,
		identifier: idf,
	}
	ce.CharacterAdded(&messages.Damage{}, char)

	classification := units.Classify(creatureGUID)
	require.Equal(t, types.UnitTypeCreature, classification.Type)
	require.Equal(t, types.AffiliationUnknown, classification.Affiliation)
}

func TestClassificationEmitter_PossessionChange(t *testing.T) {
	t.Parallel()

	units := unitdb.New(database.WoWFlavor{})
	playerGUID := mustGUID(t, "0x0000000000000001")
	creatureGUID := mustGUID(t, "0x0030000000000002")

	// Mark creature as hostile.
	units.Update(unitinfo.Info{Guid: creatureGUID, CanCooperate: false})

	var emitted []*messages.UnitClassificationEvent
	ce := &ClassificationEmitter{
		units: units,
		emit: func(evt *messages.UnitClassificationEvent) {
			emitted = append(emitted, evt)
		},
	}

	now := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)

	// Simulate a possession gain via ProcessMessage.
	pc := &messages.PossessionChange{
		MessageBase: messages.Base(now),
		Target:      creatureGUID,
		Controller:  playerGUID,
		Gained:      true,
	}
	// First update unit state so the emitter sees the possession.
	_ = units.ProcessMessage(pc)

	err := ce.ProcessMessage(true, uuid.New(), pc)
	require.NoError(t, err)

	require.Len(t, emitted, 1)
	assert.Equal(t, creatureGUID, emitted[0].Target)
	assert.Equal(t, types.AffiliationFriendly, emitted[0].Affiliation)
	assert.NotNil(t, emitted[0].Controller)
	assert.Equal(t, playerGUID, *emitted[0].Controller)

	// Simulate a possession release.
	emitted = nil
	release := &messages.PossessionChange{
		MessageBase: messages.Base(now.Add(time.Second)),
		Target:      creatureGUID,
		Controller:  playerGUID,
		Gained:      false,
	}
	_ = units.ProcessMessage(release)

	err = ce.ProcessMessage(true, uuid.New(), release)
	require.NoError(t, err)

	require.Len(t, emitted, 1)
	assert.Equal(t, creatureGUID, emitted[0].Target)
	assert.Equal(t, types.AffiliationHostile, emitted[0].Affiliation)
	assert.Nil(t, emitted[0].Controller)
}

func TestClassificationEmitter_EmitsRegardlessOfFightState(t *testing.T) {
	t.Parallel()

	units := unitdb.New(database.WoWFlavor{})
	creatureGUID := mustGUID(t, "0x0030000000000002")
	units.Update(unitinfo.Info{Guid: creatureGUID, CanCooperate: false})

	var emitted []*messages.UnitClassificationEvent
	ce := &ClassificationEmitter{
		units: units,
		emit: func(evt *messages.UnitClassificationEvent) {
			emitted = append(emitted, evt)
		},
	}

	now := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	pc := &messages.PossessionChange{
		MessageBase: messages.Base(now),
		Target:      creatureGUID,
		Controller:  mustGUID(t, "0x0000000000000001"),
		Gained:      true,
	}
	_ = units.ProcessMessage(pc)

	// ProcessMessage emits even when active=false (emit callback gates on fight state).
	err := ce.ProcessMessage(false, uuid.New(), pc)
	require.NoError(t, err)
	require.Len(t, emitted, 1)
	assert.Equal(t, creatureGUID, emitted[0].Target)
}

func TestClassificationEmitter_NewOwner(t *testing.T) {
	t.Parallel()

	units := unitdb.New(database.WoWFlavor{})
	creatureGUID := mustGUID(t, "0x0030000000000002")
	ownerGUID := mustGUID(t, "0x0000000000000001")
	units.Update(unitinfo.Info{Guid: creatureGUID, CanCooperate: true})

	var emitted []*messages.UnitClassificationEvent
	ce := &ClassificationEmitter{
		units: units,
		emit: func(evt *messages.UnitClassificationEvent) {
			emitted = append(emitted, evt)
		},
	}

	now := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	no := &messages.NewOwner{
		MessageBase: messages.Base(now),
		Target:      creatureGUID,
		NewOwner:    ownerGUID,
	}
	_ = units.ProcessMessage(no)

	err := ce.ProcessMessage(true, uuid.New(), no)
	require.NoError(t, err)
	require.Len(t, emitted, 1)
	assert.Equal(t, creatureGUID, emitted[0].Target)
	require.NotNil(t, emitted[0].Owner)
	assert.Equal(t, ownerGUID, *emitted[0].Owner)
}

func TestClassificationEmitter_InactivePossessionAtPull(t *testing.T) {
	t.Parallel()
	db := unitdb.New(nil)
	chars := characters.NewCharacters(db, nil, identifier.NewIdentifier(nil))
	id, player := creatureGUID(15146, 1), guid.GUID(1)
	now := time.Unix(100, 0)
	chars.Add(id, now)
	db.SetPossessed(id, player, nil, now, time.Minute)
	var events []*messages.UnitClassificationEvent
	ce := ClassificationEmitter{units: db, characters: chars, emit: func(e *messages.UnitClassificationEvent) { events = append(events, e) }}
	ce.FightStarted(uuid.Nil, &messages.Damage{MessageBase: messages.Base(now.Add(time.Second))})
	require.Len(t, events, 1)
	require.Equal(t, &player, events[0].Controller)
}
