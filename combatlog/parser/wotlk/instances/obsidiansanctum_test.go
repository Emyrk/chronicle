package instances

import (
	"fmt"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestSartharionEncounterVariant(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorWrath}
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for count := 0; count <= 3; count++ {
		t.Run(fmt.Sprint(count), func(t *testing.T) {
			t.Parallel()
			boss := creatureGUID(28860)
			e := encounter.Encounter{Name: "Sartharion", Boss: true, KillType: encounter.KillTypeClean,
				Combat: encounter.Fight{MapID: 615, Start: start, End: start.Add(time.Minute),
					Hostiles: map[guid.GUID]encounter.CharacterFight{boss: {ID: boss}}}}
			for _, entry := range []uint32{30449, 30451, 30452}[:count] {
				id := creatureGUID(entry)
				e.Combat.Hostiles[id] = encounter.CharacterFight{ID: id}
				// Multiple GUIDs of one drake entry cannot push us into an adjacent tier.
				duplicate := id + 1
				e.Combat.Hostiles[duplicate] = encounter.CharacterFight{ID: duplicate}
			}
			want := fmt.Sprintf("drakes_%d", count)
			require.Equal(t, want, sartharionEncounterVariant(&e, flavor, nil))
			e.KillType = encounter.KillTypePartial
			require.Equal(t, want, sartharionEncounterVariant(&e, flavor, nil))
			require.Empty(t, sartharionEncounterVariant(&e, database.WoWFlavor{}, nil))
			for _, outcome := range []encounter.KillType{"", encounter.KillTypeWipe, encounter.KillTypeReset} {
				e.KillType = outcome
				require.Empty(t, sartharionEncounterVariant(&e, flavor, nil))
			}
			e.KillType = encounter.KillTypeClean
			e.Combat.End = start
			require.Empty(t, sartharionEncounterVariant(&e, flavor, nil))
			e.Combat.End = start.Add(time.Minute)
			e.Combat.MapID = 603
			require.Empty(t, sartharionEncounterVariant(&e, flavor, nil))
			e.Combat.MapID = 615
			e.Boss = false
			require.Empty(t, sartharionEncounterVariant(&e, flavor, nil))
			e.Boss = true
			e.Name = "Tenebron"
			require.Empty(t, sartharionEncounterVariant(&e, flavor, nil))
			e.Name = "Sartharion"
			delete(e.Combat.Hostiles, boss)
			require.Empty(t, sartharionEncounterVariant(&e, flavor, nil))
		})
	}
}
