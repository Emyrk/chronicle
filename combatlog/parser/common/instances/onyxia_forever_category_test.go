package instances

import (
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

// Samples from Forever log d62299eb-8c2c-4269-a6ae-0bfca511c6ee, instance 5.
func TestForeverOnyxiaCategories(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name, sample      string
		entry             uint32
		category          unitdb.Category
		zoneOnly, hostile bool
	}{
		{"Thornling", "0xF13000381AE37E3C", 14362, unitdb.CategoryGuardian, false, false},
		{"Invisible Stalker", "0xF130003B6E75226C", 15214, unitdb.CategoryScriptedObject, false, false},
		{"Summoning Portal", "0xF110008F77AA826D", 36727, unitdb.CategoryObject, false, false},
		{"Onyxian Lair Guard", "0xF1300413BD8ABF6B", 267197, unitdb.CategoryOrdinary, true, true},
		{"Cat Familiar", "0xF13004268C5DDF98", 272012, unitdb.CategoryGuardian, false, false},
		{"Black Dragon Whelp", "0xF130042F7929E99E", 274297, unitdb.CategoryGuardian, false, false},
		{"Mana Tide Totem IV", "0xF130043DE98DD7CE", 277993, unitdb.CategoryTotem, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			sample, err := guid.FromString(tc.sample)
			require.NoError(t, err)
			entry, ok := sample.GetEntry()
			require.True(t, ok)
			require.Equal(t, tc.entry, entry)
			require.Equal(t, tc.category == unitdb.CategoryObject, sample.IsObject())
			for _, flavor := range []database.WoWFlavor{{database.FlavorWoWForever}, {database.FlavorVanilla}, {database.FlavorTurtle}, {database.FlavorWrath}} {
				units := unitdb.New(flavor)
				idf := OnyxiaFactory.Hostiles(flavor)
				for _, high := range []uint64{0xF130000000000000, 0xF150000000000000, 0xF110000000000000, 0xF140000000000000} {
					id := guid.GUID(high | uint64(entry)<<24 | 1)
					matched := flavor.Has(database.FlavorWoWForever) && ((sample.IsObject() && id.IsObject()) || (!sample.IsObject() && (id.IsCreature() || id.IsVehicle())))
					want := unitdb.CategoryUnknown
					if id.IsPet() {
						want = unitdb.CategoryPet
					}
					if matched {
						want = tc.category
					}
					require.Equal(t, want, units.Category(id, idf), "%v %s", flavor, id)
					outside := want
					if tc.zoneOnly && matched {
						outside = unitdb.CategoryUnknown
					}
					require.Equal(t, outside, units.Category(id))
					require.Equal(t, outside, units.Category(id, MoltenCoreIdentifier(flavor)))
					identity := idf.IdentifyUnit(id)
					require.False(t, identity.Boss)
					require.Equal(t, matched && tc.hostile, identity.CanBattle())
					affiliation := types.AffiliationUnknown
					if matched && tc.hostile {
						affiliation = types.AffiliationHostile
					}
					require.Equal(t, affiliation, identity.Affiliation)
				}
				// Repeated observations must retain membership and ownership without unknowns.
				h := &Hookable{units: units, Identifier: idf}
				owner := guid.GUID(1)
				info := unitinfo.Info{Guid: sample}
				if !tc.zoneOnly {
					info.Owner = &owner
				}
				units.Update(info)
				h.ObserveUnits(&messages.Unit{Info: info})
				h.ObserveUnits(&messages.Unit{Info: info})
				result, err := h.Finalize(t.Context())
				require.NoError(t, err)
				require.Contains(t, result.PersistedUnits, sample)
				if flavor.Has(database.FlavorWoWForever) {
					require.Equal(t, tc.category, result.UnitCategories[sample])
					require.NotContains(t, result.UnknownUnits, entry)
				} else {
					require.Equal(t, unitdb.CategoryUnknown, result.UnitCategories[sample])
					require.Equal(t, 1, result.UnknownUnits[entry].Count)
				}
				got, ok := units.Get(sample)
				require.True(t, ok)
				require.Equal(t, info.Owner, got.Owner)
			}
		})
	}
}
