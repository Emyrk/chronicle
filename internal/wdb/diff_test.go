package wdb

import (
	"testing"

	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestCompareItemSpellTrigger(t *testing.T) {
	t.Parallel()
	stored := database.WorldItemTemplate{Entry: 19367, Spellid2: 13679, Spelltrigger2: 2}
	incoming := stored
	incoming.Spelltrigger2 = 1
	diffs := CompareItems(incoming, stored)
	require.Len(t, diffs, 1)
	require.Equal(t, "spelltrigger_2", diffs[0].Field)
	require.False(t, diffs[0].Unreliable)
	incoming.Spelltrigger2 = 0
	diffs = CompareItems(incoming, stored)
	require.Len(t, diffs, 1)
	require.True(t, diffs[0].Unreliable)
}
