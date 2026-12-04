package chronicle

import (
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/armory"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/common/vehicles"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/database"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestInstanceVehicleControllerRoster(t *testing.T) {
	t.Parallel()
	for _, directParticipant := range []bool{false, true} {
		name := "vehicle_only"
		if directParticipant {
			name = "also_direct_participant"
		}
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			const controller guid.GUID = 1
			const unknown guid.GUID = 2
			const nonPlayer guid.GUID = 0xF130000000000003
			units := unitdb.New(nil)
			units.UpdatePlayer(combatant.Combatant{Guid: controller, Name: "Known controller", HeroClass: types.HeroClassesMAGE})
			// Even an unexpected Combatant record must not admit a non-player GUID.
			units.UpdatePlayer(combatant.Combatant{Guid: nonPlayer, Name: "Not a player"})
			finalized := &instances.FinalizedInstance{
				Guilds: &armory.Tracker{Participant: map[guid.GUID]struct{}{}},
				VehicleMetadata: vehicles.Metadata{Intervals: []vehicles.ControlInterval{
					{ControllerGUID: controller, ControllerName: "Not authoritative"},
					{ControllerGUID: controller},
					{ControllerGUID: unknown, ControllerName: "Unknown controller"},
					{ControllerGUID: nonPlayer},
					{ControllerGUID: 0},
				}},
			}
			if directParticipant {
				finalized.Guilds.Participant[controller] = struct{}{}
			}
			builder := newInstanceBuilder(units, uuid.New())
			builder.participateFinalized(finalized)
			require.Len(t, builder.participants, 1)
			player := builder.participants[0]
			require.Equal(t, controller, player.UnitGuid)
			require.Equal(t, builder.instanceID, player.InstanceID)
			require.Equal(t, "Known controller", player.Name)
			require.Equal(t, database.WowPlayableClassMAGE, player.Class)
			// Roster expansion must not change armory participation/ranking inputs.
			if directParticipant {
				require.Len(t, finalized.Guilds.Participant, 1)
			} else {
				require.Empty(t, finalized.Guilds.Participant)
			}
		})
	}
}
