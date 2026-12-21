package critters_test

import (
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/critters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestSharedCritters(t *testing.T) {
	t.Parallel()
	for _, entry := range []uint32{721, 15475, 2110} {
		id := guid.GUID(0xF130000000000001 | uint64(entry)<<24)
		object := guid.GUID(0xF110000000000001 | uint64(entry)<<24)
		require.True(t, critters.IsCritter(id), "entry %d", entry)
		for _, other := range []guid.GUID{id.AsVehicle(), id.AsPet(), object} {
			require.False(t, critters.IsCritter(other))
		}
		for _, flavor := range []database.WoWFlavor{{database.FlavorVanilla}, {database.FlavorWoWForever}} {
			units := unitdb.New(flavor)
			require.Equal(t, unitdb.CategoryCritter, units.Category(id))
			require.Equal(t, unitdb.CategoryUnknown, units.Category(id.AsVehicle()))
			require.Equal(t, unitdb.CategoryUnknown, units.Category(object))
			require.Equal(t, unitdb.CategoryPet, units.Category(id.AsPet()))
		}
	}
}
