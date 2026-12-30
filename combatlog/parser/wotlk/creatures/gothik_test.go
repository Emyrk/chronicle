package creatures

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
)

func TestGothikRiderVolley(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}
	all := characters.NewCharacters(unitdb.New(flavor), NewCharacterFactories(flavor), identifier.NewIdentifier(nil))
	boss := creatureGUID(16060)
	rider := creatureGUID(16126)
	start := time.Unix(0, 0)
	process := func(m messages.Message) {
		t.Helper()
		_, err := all.Process(m)
		require.NoError(t, err)
	}
	cast := func(seconds int, caster guid.GUID) {
		t.Helper()
		process(&messages.SpellStart{MessageBase: messages.Base(start.Add(time.Duration(seconds) * time.Second)), Caster: caster, SpellID: 27831})
	}

	cast(0, rider)
	add, ok := all.Get(rider)
	require.True(t, ok)
	require.False(t, add.IsActive())
	process(testDamage(start.Add(time.Second), guid.GUID(1), boss))
	gothik, ok := all.Get(boss)
	require.True(t, ok)

	// The recorder can see only cast starts from the other side of the gate.
	for sec := 5; sec <= 130; sec += 5 {
		cast(sec, rider)
	}
	require.True(t, gothik.IsActive())
	require.Len(t, gothik.Periods(), 1)

	// Another caster cannot keep the fight alive, nor can a late volley reopen it.
	cast(180, creatureGUID(16124))
	cast(195, rider)
	require.False(t, gothik.IsActive())
	require.False(t, add.IsActive())

	process(testDamage(start.Add(200*time.Second), guid.GUID(1), boss))
	cast(205, rider)
	process(&messages.Slain{MessageBase: messages.Base(start.Add(206 * time.Second)), Victim: boss})
	require.False(t, gothik.IsActive())
	require.Len(t, gothik.Periods(), 2)
}
