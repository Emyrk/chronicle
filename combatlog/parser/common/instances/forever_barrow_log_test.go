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

// Names and roles are backed by combatlog-0a695ba8-2775-404c-a00d-c7396fc7bfd2.txt
// and combatlog-8757fa8b-609e-415a-aaf5-0f6aa72546d4.txt.
func TestBarrowDeepsLogIdentities(t *testing.T) {
	t.Parallel()
	entries := map[uint32]Identity{
		14337:  {Name: "Field Repair Bot 74A", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown},
		16068:  {Name: "Larva", Category: unitdb.CategoryCritter, Affiliation: types.AffiliationUnknown},
		257480: {Name: "Traveler's Sign", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown},
		260575: {Name: "Deathvenom Spider", Affiliation: types.AffiliationHostile},
		264341: {Name: "Coiled Gallows", Affiliation: types.AffiliationHostile},
		265694: {Name: "Deathvenom Crawler", Affiliation: types.AffiliationHostile},
		266586: {Name: "Deepfrost Weaver", Affiliation: types.AffiliationHostile},
		266605: {Name: "Deepfrost Matriarch", Affiliation: types.AffiliationHostile},
		266607: {Name: "Deepfrost Spiderling", Affiliation: types.AffiliationHostile},
		267834: {Name: "Crystal Revenant", Affiliation: types.AffiliationHostile},
		273463: {Name: "Amethyst Wall", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown},
		260151: {Name: "Hoarfrost Revenant", Affiliation: types.AffiliationHostile},
		260152: {Name: "Frost Elemental", Affiliation: types.AffiliationHostile},
		260154: {Name: "Frost Giant", Affiliation: types.AffiliationHostile},
		260433: {Name: "Fungal Abomination", Affiliation: types.AffiliationHostile},
		260451: {Name: "Forlorn Sentinel", Affiliation: types.AffiliationHostile},
		260452: {Name: "Phantom Druid", Affiliation: types.AffiliationHostile},
		260455: {Name: "Doomed Naturalist", Affiliation: types.AffiliationHostile},
		260456: {Name: "Spectral Wildkin", Affiliation: types.AffiliationHostile},
		264891: {Name: "Corrupted Tear", Affiliation: types.AffiliationHostile},
		265648: {Name: "Blistering Carbuncle", Affiliation: types.AffiliationHostile},
		265713: {Name: "Fungal Brute", Affiliation: types.AffiliationHostile},
		266590: {Name: "Deepscar Yeti", Affiliation: types.AffiliationHostile},
		266592: {Name: "Deepscar Wendigo", Affiliation: types.AffiliationHostile},
		266595: {Name: "Deepscar Seer", Affiliation: types.AffiliationHostile},
		266598: {Name: "Deepscar Brute", Affiliation: types.AffiliationHostile},
		266749: {Name: "Ice Elemental", Affiliation: types.AffiliationHostile},
		271356: {Name: "Stone Giant", Affiliation: types.AffiliationHostile},
		271381: {Name: "Rime Elemental", Affiliation: types.AffiliationHostile},
		271408: {Name: "Fel Pollutant", Affiliation: types.AffiliationHostile},
		271410: {Name: "Cosmetic Pure Tear", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown},
		271414: {Name: "Cosmetic Tear", Category: unitdb.CategoryScriptedObject, Affiliation: types.AffiliationUnknown},
		266345: {Name: "Spider", Category: unitdb.CategoryCritter, Affiliation: types.AffiliationUnknown},
	}
	for _, flavor := range []database.WoWFlavor{{database.FlavorWoWForever}, {database.FlavorVanilla, database.FlavorWoWForever}, {database.FlavorVanilla}, {database.FlavorTurtle}, {database.FlavorNightmareOfUrsol}, {database.FlavorWrath}} {
		for _, factory := range []*CommonFactory{BarrowDeepsFactory, HyjalSummitFactory, MoltenCoreFactory} {
			units := unitdb.New(flavor)
			idf := factory.Hostiles(flavor)
			h := &Hookable{units: units, Identifier: idf}
			matched := func(entry uint32) bool {
				return flavor.Has(database.FlavorWoWForever) && (factory == BarrowDeepsFactory || (entry == 14337 && factory == HyjalSummitFactory))
			}
			owners := map[uint32]guid.GUID{14337: creatureGUID(259867, 2), 257480: creatureGUID(259867, 2), 264341: creatureGUID(259867, 2), 264891: creatureGUID(259866, 1), 271410: creatureGUID(271408, 1), 271414: creatureGUID(271408, 1)}
			for entry, registered := range entries {
				for _, high := range []uint64{0xF130000000000000, 0xF150000000000000, 0xF110000000000000, 0xF140000000000000} {
					id := guid.GUID(high | uint64(entry)<<24 | 1)
					want := Identity{Affiliation: types.AffiliationUnknown}
					category := unitdb.CategoryUnknown
					if matched(entry) && (id.IsCreature() || id.IsVehicle()) {
						want = registered
						category = registered.Category
						if category == "" {
							category = unitdb.CategoryOrdinary
						}
					}
					require.Equal(t, want, idf.IdentifyUnit(id), "%s %v entry %d", factory.Name, flavor, entry)
					require.Equal(t, category, idf.UnitCategory(id))
					require.Equal(t, want.Affiliation == types.AffiliationHostile, idf.IdentifyUnit(id).CanBattle())
					require.False(t, idf.IdentifyUnit(id).Boss)
					require.Empty(t, idf.IdentifyUnit(id).EncounterName)
					outside := unitdb.CategoryUnknown
					if id.IsPet() {
						outside = unitdb.CategoryPet
					}
					require.Equal(t, outside, units.Category(id), "must not leak into global categories")
				}
				info := unitinfo.Info{Guid: creatureGUID(entry, 1)}
				if owner, ok := owners[entry]; ok {
					info.Owner = &owner
				}
				units.Update(info)
				h.ObserveUnits(&messages.Unit{Info: info})
				h.ObserveUnits(&messages.Unit{Info: info})
			}
			result, err := h.Finalize(t.Context())
			require.NoError(t, err)
			for entry, registered := range entries {
				id := creatureGUID(entry, 1)
				category := unitdb.CategoryUnknown
				if matched(entry) {
					category = registered.Category
					if category == "" {
						category = unitdb.CategoryOrdinary
					}
				}
				require.Contains(t, result.PersistedUnits, id)
				require.Equal(t, category, result.UnitCategories[id])
				if matched(entry) {
					require.NotContains(t, result.UnknownUnits, entry)
				} else {
					require.Equal(t, 1, result.UnknownUnits[entry].Count)
				}
				if owner, ok := owners[entry]; ok {
					info, exists := units.Get(id)
					require.True(t, exists)
					require.Equal(t, &owner, info.Owner, "classification must preserve recorded summon ownership")
				}
			}
		}
	}
}
