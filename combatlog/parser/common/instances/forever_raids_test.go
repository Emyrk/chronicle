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

func TestForeverRaidProvisionalIdentities(t *testing.T) {
	t.Parallel()
	for _, raid := range []struct {
		factory *CommonFactory
		entries []struct {
			entry           uint32
			name, encounter string
			deferDeath      bool
		}
	}{
		{factory: BarrowDeepsFactory, entries: []struct {
			entry           uint32
			name, encounter string
			deferDeath      bool
		}{
			{259867, "Chillhowl", "Chillhowl", false},
			{259902, "Khalith the Dreadspinner", "Khalith the Dreadspinner", false},
			{259907, "Amethrax", "Amethrax", false},
			{259905, "Ravus", "Ravus and Darlissa", true},
			{259906, "Darlissa", "Ravus and Darlissa", true},
			{259904, "Elder Tangleclaw", "Elder Tangleclaw", false},
			{259866, "Well of Sorrow", "Well of Sorrow", false},
			{259911, "Del'lynar Songwood", "Del'lynar Songwood", false},
			{259912, "Sonya Darkhallow", "Sonya Darkhallow", false},
		}},
		{factory: HyjalSummitFactory, entries: []struct {
			entry           uint32
			name, encounter string
			deferDeath      bool
		}{
			{249790, "Bandalar, Summit Guardian", "Bandalar", false},
			{250070, "Old Gloomlurker", "Old Gloomlurker", false},
			{250077, "Kathris", "Kathris the Haunted", false},
			{253861, "Elder Minderel", "Elder Minderel", false},
			{250082, "Elder Sendariel", "Council of Thorns", true},
			{250079, "Valdrus Blackthorne", "The Wild King", false},
			{250076, "Ancient of Decay", "Ancient of Decay", false},
			{257638, "Sylvestris Dusksong", "Sylvestris Dusksong", false},
			{250075, "Gharalis the Abyssal", "Gharalis the Abyssal", false},
			{249787, "Anara Chillwind", "Anara Chillwind", false},
			{250074, "Tracker Stillwind", "Tracker Stillwind", false},
			{250078, "Nythus the Dreambound", "Nythus the Dreambound", false},
		}},
	} {
		require.Nil(t, raid.factory.ProgressionBosses)
		require.Nil(t, raid.factory.FlavoredRankings)
		for _, flavor := range []database.WoWFlavor{{database.FlavorWoWForever}, {database.FlavorVanilla, database.FlavorWoWForever}, {database.FlavorVanilla}, {database.FlavorTurtle}, {database.FlavorWrath}} {
			idf := raid.factory.Hostiles(flavor)
			units := unitdb.New(flavor)
			h := &Hookable{units: units, Identifier: idf}
			if flavor.Has(database.FlavorWoWForever) {
				bosses := 0
				for _, identity := range idf.HostileEntries() {
					if identity.Boss {
						bosses++
					}
				}
				require.Equal(t, len(raid.entries), bosses)
			} else {
				require.Empty(t, idf.HostileEntries())
			}
			for _, tc := range raid.entries {
				for _, high := range []uint64{0xF130000000000000, 0xF150000000000000, 0xF110000000000000, 0xF140000000000000} {
					id := guid.GUID(high | uint64(tc.entry)<<24 | 1)
					want := unitdb.CategoryUnknown
					identity := Identity{Affiliation: types.AffiliationUnknown}
					if flavor.Has(database.FlavorWoWForever) && (id.IsCreature() || id.IsVehicle()) {
						want = unitdb.CategoryOrdinary
						identity = Identity{Name: tc.name, EncounterName: tc.encounter, Affiliation: types.AffiliationHostile, Boss: true, BossDeathDoesNotEndEncounter: tc.deferDeath}
					}
					require.Equal(t, identity, idf.IdentifyUnit(id), "%d %s", tc.entry, flavor)
					require.Equal(t, want, idf.UnitCategory(id))
					require.Equal(t, want == unitdb.CategoryOrdinary, idf.IdentifyUnit(id).CanBattle())
					outside := unitdb.CategoryUnknown
					if id.IsPet() {
						outside = unitdb.CategoryPet
					}
					require.Equal(t, outside, units.Category(id))
					for _, other := range []*CommonFactory{BarrowDeepsFactory, HyjalSummitFactory, MoltenCoreFactory} {
						if other != raid.factory {
							require.Equal(t, outside, units.Category(id, other.Hostiles(flavor)))
						}
					}
					// Passive creature observations must survive finalization with the scoped category.
					if id.IsCreature() {
						info := unitinfo.Info{Guid: id}
						units.Update(info)
						h.ObserveUnits(&messages.Unit{Info: info})
						h.ObserveUnits(&messages.Unit{Info: info})
					}
				}
			}
			result, err := h.Finalize(t.Context())
			require.NoError(t, err)
			for _, tc := range raid.entries {
				id := creatureGUID(tc.entry, 1)
				require.Contains(t, result.PersistedUnits, id)
				if flavor.Has(database.FlavorWoWForever) {
					require.Equal(t, unitdb.CategoryOrdinary, result.UnitCategories[id])
					require.NotContains(t, result.UnknownUnits, tc.entry)
				} else {
					require.Equal(t, unitdb.CategoryUnknown, result.UnitCategories[id])
					require.Equal(t, 1, result.UnknownUnits[tc.entry].Count)
				}
			}
		}
	}
}
