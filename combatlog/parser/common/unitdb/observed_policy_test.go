package unitdb

import (
	"testing"

	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestNewSelectsObservationExclusions(t *testing.T) {
	t.Parallel()
	for _, flavor := range []database.WoWFlavor{
		nil,
		{database.FlavorVanilla},
		{database.FlavorTurtle},
		{database.FlavorWrath, database.FlavorAzerothcore},
		{database.FlavorWoWForever},
		{database.FlavorVanilla, database.FlavorWoWForever},
		{database.FlavorWoWForever, database.FlavorNightmareOfUrsol},
	} {
		units := New(flavor)
		if flavor.Has(database.FlavorWoWForever) {
			require.Equal(t, ignoredForeverObservedCreatures, units.ignoredObservedCreatures)
		} else {
			require.Nil(t, units.ignoredObservedCreatures)
		}
	}
}
