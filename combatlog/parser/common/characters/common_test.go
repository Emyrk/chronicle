package characters

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

// TestOwnerSlain_PermanentPetDies verifies that a permanent pet dies with its
// owner (owner_slain).
func TestOwnerSlain_PermanentPetDies(t *testing.T) {
	t.Parallel()

	db := unitdb.New(database.WoWFlavor{})
	chars := NewCharacters(db, nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	owner := guid.GUID(0x0000000000000001)
	pet := guid.GUID(0xF140000844000002)
	enemy := guid.GUID(0xF130000000000003)

	db.Update(unitinfo.Info{Guid: pet, Name: "Broken Tooth", Owner: &owner})

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	_, err := chars.Process(&messages.Damage{
		MessageBase: messages.Base(base),
		Caster:      &pet,
		Target:      enemy,
		Amount:      1,
	})
	require.NoError(t, err)

	petChar, ok := chars.Get(pet)
	require.True(t, ok)
	require.True(t, petChar.IsActive(), "pet should be active after dealing damage")

	_, err = chars.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(5 * time.Second)),
		Victim:      owner,
	})
	require.NoError(t, err)

	require.False(t, petChar.IsActive(), "pet should die with its owner")
	p, ok := petChar.CurrentPeriod()
	require.True(t, ok)
	require.Equal(t, period.EndStateSlain, p.EndState)
	require.Equal(t, ReasonOwnerSlain, p.End.Reason)
}

// TestOwnerSlain_PossessedUnitSurvives verifies that a temporarily possessed
// unit (e.g. Razorgore Mind Controlled via the Orb of Dominion) does not die
// when its controller does, even if a stale UNIT_INFO recorded the controller
// as the unit's owner.
func TestOwnerSlain_PossessedUnitSurvives(t *testing.T) {
	t.Parallel()

	db := unitdb.New(database.WoWFlavor{})
	chars := NewCharacters(db, nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	controller := guid.GUID(0x0000000000000001)
	boss := guid.GUID(0xF130000844000002)
	enemy := guid.GUID(0xF130000000000003)

	// Simulate a stale owner (e.g. the log started mid-possession).
	db.Update(unitinfo.Info{Guid: boss, Name: "Razorgore the Untamed", Owner: &controller})

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	db.SetPossessed(boss, controller, nil, base, 0)

	_, err := chars.Process(&messages.Damage{
		MessageBase: messages.Base(base),
		Caster:      &boss,
		Target:      enemy,
		Amount:      1,
	})
	require.NoError(t, err)

	bossChar, ok := chars.Get(boss)
	require.True(t, ok)
	require.True(t, bossChar.IsActive(), "boss should be active after dealing damage")

	_, err = chars.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(5 * time.Second)),
		Victim:      controller,
	})
	require.NoError(t, err)

	require.True(t, bossChar.IsActive(), "possessed unit must not die with its controller")
}

// TestOwnerSlain_PossessedPetDiesWithPermanentOwner verifies that a permanent
// pet that is temporarily possessed by an enemy still dies when its permanent
// owner (not the controller) dies.
func TestOwnerSlain_PossessedPetDiesWithPermanentOwner(t *testing.T) {
	t.Parallel()

	db := unitdb.New(database.WoWFlavor{})
	chars := NewCharacters(db, nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))

	owner := guid.GUID(0x0000000000000001)
	controller := guid.GUID(0xF130000000000004)
	pet := guid.GUID(0xF140000844000002)
	enemy := guid.GUID(0xF130000000000003)

	db.Update(unitinfo.Info{Guid: pet, Name: "Broken Tooth", Owner: &owner})

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	// An enemy possesses the pet.
	db.SetPossessed(pet, controller, nil, base, 0)

	_, err := chars.Process(&messages.Damage{
		MessageBase: messages.Base(base),
		Caster:      &pet,
		Target:      enemy,
		Amount:      1,
	})
	require.NoError(t, err)

	petChar, ok := chars.Get(pet)
	require.True(t, ok)
	require.True(t, petChar.IsActive(), "pet should be active after dealing damage")

	// The permanent owner dies: the pet dies too, possession or not.
	_, err = chars.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(5 * time.Second)),
		Victim:      owner,
	})
	require.NoError(t, err)

	require.False(t, petChar.IsActive(), "possessed pet should still die with its permanent owner")
	p, ok := petChar.CurrentPeriod()
	require.True(t, ok)
	require.Equal(t, period.EndStateSlain, p.EndState)
	require.Equal(t, ReasonOwnerSlain, p.End.Reason)
}

func TestTimeoutAsDeathIfEntryAlive(t *testing.T) {
	t.Parallel()

	const (
		bossEntry  = uint32(100)
		trashEntry = uint32(200)
	)
	bossID := entryGUID(0xF130000000000000, bossEntry)
	trashID := entryGUID(0xF130000000000000, trashEntry)

	chars := NewCharacters(
		unitdb.New(database.WoWFlavor{}),
		[]CharacterFactory{
			func(id guid.GUID, all *Characters) (Character, bool) {
				switch id {
				case bossID:
					return NewCommonCharacter(id, all).WithTimeout(10 * time.Second), true
				case trashID:
					return NewCommonCharacter(id, all).
						WithTimeout(time.Second).
						WithTimeoutAsDeathIf(IfEntryAlive(bossEntry)), true
				default:
					return nil, false
				}
			},
		},
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	boss, _ := chars.Add(bossID, time.Time{})
	trash, _ := chars.Add(trashID, time.Time{})

	base := time.Date(2026, time.September, 7, 0, 0, 0, 0, time.UTC)
	trash.(*Common).Start("test", messages.TimedOut(base))
	boss.(*Common).Start("test", messages.TimedOut(base.Add(500*time.Millisecond)))

	require.NoError(t, trash.Process(messages.TimedOut(base.Add(2*time.Second))))
	require.Equal(t, period.EndStateSlain, trash.LastEndState())
}

func TestTimeoutAsDeathIfEntryAliveRequiresActiveEntry(t *testing.T) {
	t.Parallel()

	const (
		bossEntry  = uint32(100)
		trashEntry = uint32(200)
	)
	bossID := entryGUID(0xF130000000000000, bossEntry)
	trashID := entryGUID(0xF130000000000000, trashEntry)

	chars := NewCharacters(
		unitdb.New(database.WoWFlavor{}),
		[]CharacterFactory{
			func(id guid.GUID, all *Characters) (Character, bool) {
				switch id {
				case bossID:
					return NewCommonCharacter(id, all), true
				case trashID:
					return NewCommonCharacter(id, all).
						WithTimeout(time.Second).
						WithTimeoutAsDeathIf(IfEntryAlive(bossEntry)), true
				default:
					return nil, false
				}
			},
		},
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	_, _ = chars.Add(bossID, time.Time{})
	trash, _ := chars.Add(trashID, time.Time{})

	base := time.Date(2026, time.September, 7, 0, 0, 0, 0, time.UTC)
	trash.(*Common).Start("test", messages.TimedOut(base))

	require.NoError(t, trash.Process(messages.TimedOut(base.Add(2*time.Second))))
	require.Equal(t, period.EndStateTimeout, trash.LastEndState())
}

func TestUnitCombatExitGrace(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name                                      string
		inCombat, otherUnit, bump, inactive, boss bool
	}{
		{name: "exit resets"},
		{name: "boss exit does not reset", boss: true},
		{name: "combat enter does not reset", inCombat: true},
		{name: "other unit does not reset", otherUnit: true},
		{name: "damage cancels reset", bump: true},
		{name: "exit does not activate", inactive: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			db := unitdb.New(database.WoWFlavor{})
			chars := NewCharacters(db, nil, identifier.NewIdentifier(map[uint32]identifier.Identity{2116: {Boss: tc.boss}}))
			mob := guid.GUID(0xF130000844000002)
			player := guid.GUID(1)
			c := NewCommonCharacter(mob, chars)
			base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
			damage := func(at time.Duration) *messages.Damage {
				return &messages.Damage{MessageBase: messages.Base(base.Add(at)), Caster: &player, Target: mob, Amount: 1}
			}
			if !tc.inactive {
				c.Start("damage", damage(0))
			}
			unit := mob
			if tc.otherUnit {
				unit = player
			}
			require.NoError(t, c.Process(&messages.UnitCombatState{MessageBase: messages.Base(base.Add(time.Second)), Unit: unit, InCombat: tc.inCombat}))
			if tc.bump {
				require.NoError(t, c.Process(damage(3*time.Second)))
			}
			require.NoError(t, c.Process(&messages.UnitCombatState{MessageBase: messages.Base(base.Add(6 * time.Second)), Unit: player, InCombat: true}))
			if tc.inactive {
				require.False(t, c.IsActive())
				return
			}
			p, ok := c.CurrentPeriod()
			require.True(t, ok)
			if tc.inCombat || tc.otherUnit || tc.bump || tc.boss {
				require.True(t, c.IsActive())
				return
			}
			require.False(t, c.IsActive())
			require.Equal(t, period.EndStateReset, p.EndState)
			require.Equal(t, base.Add(6*time.Second), p.End.Timestamp.Date())
		})
	}
}
