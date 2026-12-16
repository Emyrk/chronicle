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

func TestBlackrockDepthsReportedIdentities(t *testing.T) {
	t.Parallel()
	// Report samples from Forever log b5c03022-112a-4d4f-b3d2-1f19f18558bd.
	for _, tc := range []struct {
		sample string
		entry  uint32
		name   string
		boss   bool
	}{
		{"0xF1300022DD201929", 8925, "Dredge Worm", false},
		{"0xF1300022DF68B17C", 8927, "Dark Screecher", false},
		{"0xF1300022E4308850", 8932, "Borer Beetle", false},
		{"0xF1300022E50017C8", 8933, "Cave Creeper", false},
		{"0xF1300023449EE176", 9028, "Grizzle", true},
		{"0xF1300023454A0E76", 9029, "Eviscerator", true},
		{"0xF130002346528BB7", 9030, "Ok'thor the Breaker", true},
		{"0xF13000234733962C", 9031, "Anub'shiah", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			sample, err := guid.FromString(tc.sample)
			require.NoError(t, err)
			require.True(t, sample.IsCreature())
			require.False(t, sample.IsObject() || sample.IsVehicle() || sample.IsPet())
			entry, ok := sample.GetEntry()
			require.True(t, ok)
			require.Equal(t, tc.entry, entry)
			for _, flavor := range []database.WoWFlavor{{database.FlavorVanilla}, {database.FlavorWoWForever}, {database.FlavorTurtle}, {database.FlavorWrath}} {
				idf := BlackrockDepthsFactory.Hostiles(flavor)
				want := Identity{Name: tc.name, Affiliation: types.AffiliationHostile, Boss: tc.boss}
				if tc.boss {
					want.EncounterName = tc.name
				}
				for _, id := range []guid.GUID{sample, guid.GUID(0xF150000000000000 | uint64(entry)<<24 | 1)} {
					require.Equal(t, want, idf.IdentifyUnit(id))
					require.True(t, idf.IdentifyUnit(id).CanBattle())
					require.Equal(t, unitdb.CategoryOrdinary, idf.UnitCategory(id))
				}
				for _, high := range []uint64{0xF110000000000000, 0xF140000000000000} {
					id := guid.GUID(high | uint64(entry)<<24 | 1)
					require.Equal(t, unitdb.CategoryUnknown, idf.UnitCategory(id))
					require.Equal(t, Identity{Affiliation: types.AffiliationUnknown}, idf.IdentifyUnit(id))
				}
				units := unitdb.New(flavor)
				require.Equal(t, unitdb.CategoryUnknown, units.Category(sample))
				require.Equal(t, unitdb.CategoryUnknown, units.Category(sample, RagefireChasmFactory.Hostiles(flavor)))
				h := &Hookable{units: units, Identifier: idf}
				info := unitinfo.Info{Guid: sample, Name: tc.name}
				units.Update(info)
				msg := &messages.Unit{Info: info}
				h.ObserveUnits(msg)
				h.ObserveUnits(msg)
				result, err := h.Finalize(t.Context())
				require.NoError(t, err)
				require.Contains(t, result.PersistedUnits, sample)
				require.Equal(t, unitdb.CategoryOrdinary, result.UnitCategories[sample])
				require.NotContains(t, result.UnknownUnits, entry)
			}
		})
	}
}
