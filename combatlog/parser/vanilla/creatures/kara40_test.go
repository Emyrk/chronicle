package creatures

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/stretchr/testify/require"
)

func TestKingAllowsExtendedChessPieceActivityGap(t *testing.T) {
	t.Parallel()

	all := characters.NewCharacters(
		unitdb.New(database.WoWFlavor{database.FlavorVanilla}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	kingID := guid.GUID(0xF130000000000000 | uint64(59967)<<24 | 1)
	playerID := guid.GUID(1)
	base := time.Date(2026, time.September, 27, 13, 14, 34, 0, time.UTC)

	king, ok := NewKing(kingID, all)
	require.True(t, ok)
	require.NoError(t, king.Process(&messages.Damage{
		MessageBase: messages.Base(base),
		Caster:      &playerID,
		Target:      kingID,
		Amount:      1,
	}))
	require.True(t, king.IsActive())

	// The reported encounter had a 69-second gap in direct King activity while
	// the raid continued fighting chess pieces. The default 60-second timeout
	// split the final seconds into a separate encounter.
	require.NoError(t, king.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(70 * time.Second)),
		Victim:      guid.GUID(2),
	}))
	require.True(t, king.IsActive())

	require.NoError(t, king.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(90*time.Second + time.Millisecond)),
		Victim:      guid.GUID(2),
	}))
	require.False(t, king.IsActive())
}

func TestLingeringAstrologistIgnoresAstralInsight(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorTurtle}
	all := characters.NewCharacters(unitdb.New(flavor), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
	id := guid.GUID(0xF13000F204276D2B)
	player := guid.GUID(1)
	var character characters.Character = characters.NewCommonCharacter(id, all)
	for _, factory := range VanillaCharacterFactories(flavor) {
		if matched, ok := factory(id, all); ok {
			character = matched
			break
		}
	}
	base := time.Date(2026, time.December, 1, 0, 0, 0, 0, time.UTC)
	damage := func(at time.Duration, spell *chrondbc.Spell) {
		t.Helper()
		require.NoError(t, character.Process(&messages.Damage{
			MessageBase: messages.Base(base.Add(at)), Caster: &id, Target: player, Amount: 1, SpellData: spell,
		}))
	}
	damage(0, nil)
	require.True(t, character.IsActive(), "normal damage must start activity")
	require.NoError(t, character.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(time.Second)), Victim: id,
	}))
	require.False(t, character.IsActive())
	// Well beyond the recently-slain grace window, lingering damage must not resurrect it.
	damage(2*time.Minute, &chrondbc.Spell{ID: 58026})
	require.False(t, character.IsActive(), "Astral Insight must not restart activity after death")
	require.Len(t, character.Periods(), 1)
	damage(3*time.Minute, nil)
	require.True(t, character.IsActive(), "a genuine new fight must still start activity")
}
