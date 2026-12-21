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

// Samples from report 3ik82vQvIpLyk_RL, backed by
// combatlog-2a68f70d-db5a-4063-947d-04c2d31739d8 (1).txt (modern wowf 1.60.1).
func TestForeverHyjalLogIdentities(t *testing.T) {
	t.Parallel()
	samples := []struct {
		raw, name string
		category  unitdb.Category
		zoneOnly  bool
	}{
		{"0xF1300002D12B0C0D", "Rabbit", unitdb.CategoryCritter, false},
		{"0xF130003801B50BE4", "Field Repair Bot 74A", unitdb.CategoryScriptedObject, false},
		{"0xF130001726021963", "Frost Resistance Totem", unitdb.CategoryTotem, false},
		{"0xF130001CF50B6DE2", "Frost Resistance Totem III", unitdb.CategoryTotem, false},
		{"0xF130001D2D26353F", "Nature Resistance Totem III", unitdb.CategoryTotem, false},
		{"0xF1300029DE003D96", "Shahram", unitdb.CategoryGuardian, false},
		{"0xF130002B5C2634C1", "Mana Tide Totem II", unitdb.CategoryTotem, false},
		{"0xF130002BBF01D363", "Crimson Cannon", unitdb.CategoryGuardian, false},
		{"0xF130002FE14E1FC7", "Mechanical Yeti", unitdb.CategoryGuardian, false},
		{"0xF130003C7341F20D", "Beetle", unitdb.CategoryCritter, false},
		{"0xF13003CFDF024654", "Treant", unitdb.CategoryOrdinary, true},
		{"0xF13003D0E3310C66", "Lady Starsong", unitdb.CategoryOrdinary, true},
		{"0xF13003D0E4EB2DED", "Baelin Ashleaf", unitdb.CategoryOrdinary, true},
		{"0xF13003D0E5F6447C", "Mave Whisperwind", unitdb.CategoryOrdinary, true},
		{"0xF13003DF310345C9", "Steelbark Ancient", unitdb.CategoryOrdinary, true},
		{"0xF13003E2083CFC85", "Kathris", unitdb.CategoryOrdinary, true},
		{"0xF13003E9DE1C219D", "Druid of the Claw", unitdb.CategoryOrdinary, true},
		{"0xF13003EDD702C417", "Mist-Forgotten Horror", unitdb.CategoryOrdinary, true},
		{"0xF13004012B053311", "Underdusk Frenzy", unitdb.CategoryOrdinary, true},
		{"0xF13004012DF79086", "Ancient Crocolisk", unitdb.CategoryOrdinary, true},
		{"0xF1300404AA016B1B", "Rotting Keeper", unitdb.CategoryOrdinary, true},
		{"0xF1300404EF1410DB", "Spectral Mauler", unitdb.CategoryOrdinary, true},
		{"0xF13004051A074E9A", "Mistborn Ravager", unitdb.CategoryOrdinary, true},
		{"0xF130040B38285C03", "Seeping Wretch", unitdb.CategoryOrdinary, true},
		{"0xF130040B3A5A88DA", "Sunless Atrocity", unitdb.CategoryOrdinary, true},
		{"0xF130040B9938680D", "Foglurker", unitdb.CategoryOrdinary, true},
		{"0xF130042FEB0814EB", "Fungus", unitdb.CategoryOrdinary, true},
		{"0xF13004392D4027F7", "Abomination", unitdb.CategoryOrdinary, true},
	}
	for _, flavor := range []database.WoWFlavor{{database.FlavorWoWForever}, {database.FlavorVanilla, database.FlavorWoWForever}, {database.FlavorVanilla}, {database.FlavorTurtle}, {database.FlavorWrath}} {
		for _, factory := range []*CommonFactory{HyjalSummitFactory, BarrowDeepsFactory, MoltenCoreFactory} {
			units := unitdb.New(flavor)
			idf := factory.Hostiles(flavor)
			h := &Hookable{units: units, Identifier: idf}
			owner := guid.GUID(1)
			for _, sample := range samples {
				id, err := guid.FromString(sample.raw)
				require.NoError(t, err)
				require.True(t, id.IsCreature())
				require.False(t, id.IsObject())
				require.False(t, id.IsVehicle())
				require.False(t, id.IsPet())
				entry, ok := id.GetEntry()
				require.True(t, ok)
				provisionalCouncil := entry == 250083 || entry == 250084 || entry == 250085
				matched := flavor.Has(database.FlavorWoWForever) && (!sample.zoneOnly || factory == HyjalSummitFactory)
				for _, high := range []uint64{0xF130000000000000, 0xF150000000000000, 0xF110000000000000, 0xF140000000000000} {
					probe := guid.GUID(high | uint64(entry)<<24 | 1)
					category := unitdb.CategoryUnknown
					identity := Identity{Affiliation: types.AffiliationUnknown}
					creature := probe.IsCreature() || probe.IsVehicle()
					if probe.IsPet() {
						category = unitdb.CategoryPet
					}
					if matched && creature {
						category = sample.category
						if sample.zoneOnly {
							identity = Identity{Name: sample.name, Category: unitdb.CategoryOrdinary, Affiliation: types.AffiliationHostile}
							if provisionalCouncil {
								// Preserve the observed ordinary category while applying the approved trial boss role.
								identity.Category = ""
								identity.EncounterName = "Council of Thorns"
								identity.Boss = true
								identity.BossDeathDoesNotEndEncounter = true
							}
						}
					}
					// Shared totem and critter templates are recognized in every flavor, but only
					// for creature GUIDs, not vehicles, objects, or pets.
					if sample.category == unitdb.CategoryTotem || sample.category == unitdb.CategoryCritter {
						category = unitdb.CategoryUnknown
						if probe.IsCreature() {
							category = sample.category
						}
						if probe.IsPet() {
							category = unitdb.CategoryPet
						}
					}
					require.Equal(t, category, units.Category(probe, idf), "%s %v %s", factory.Name, flavor, sample.name)
					require.Equal(t, identity, idf.IdentifyUnit(probe))
					require.Equal(t, matched && creature && sample.zoneOnly, identity.CanBattle())
					require.Equal(t, matched && creature && provisionalCouncil, identity.Boss)
					direct := unitdb.CategoryUnknown
					if matched && creature && sample.zoneOnly {
						direct = sample.category
					}
					require.Equal(t, direct, idf.UnitCategory(probe))
				}
				info := unitinfo.Info{Guid: id}
				if sample.category == unitdb.CategoryGuardian || sample.category == unitdb.CategoryTotem || entry == 14337 {
					info.Owner = &owner
				}
				units.Update(info)
				h.ObserveUnits(&messages.Unit{Info: info})
				h.ObserveUnits(&messages.Unit{Info: info})
			}
			result, err := h.Finalize(t.Context())
			require.NoError(t, err)
			for _, sample := range samples {
				id, err := guid.FromString(sample.raw)
				require.NoError(t, err)
				entry, ok := id.GetEntry()
				require.True(t, ok)
				category := unitdb.CategoryUnknown
				if flavor.Has(database.FlavorWoWForever) && (!sample.zoneOnly || factory == HyjalSummitFactory) {
					category = sample.category
				}
				if sample.category == unitdb.CategoryTotem || sample.category == unitdb.CategoryCritter {
					category = sample.category
				}
				require.Contains(t, result.PersistedUnits, id)
				require.Equal(t, category, result.UnitCategories[id])
				if category == unitdb.CategoryUnknown {
					require.Equal(t, 1, result.UnknownUnits[entry].Count)
				} else {
					require.NotContains(t, result.UnknownUnits, entry)
				}
				if sample.category == unitdb.CategoryGuardian || sample.category == unitdb.CategoryTotem || entry == 14337 {
					info, ok := units.Get(id)
					require.True(t, ok)
					require.Equal(t, &owner, info.Owner)
				}
			}
		}
	}
}
