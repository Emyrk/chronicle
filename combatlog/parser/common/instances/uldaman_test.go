package instances

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestLostDwarvesIgnoreEarlyEncounterEnd(t *testing.T) {
	t.Parallel()

	for _, order := range [][3]uint32{
		{6908, 6906, 6907}, // Recorded pull: Olaf, Baelog, Eric.
		{6906, 6907, 6908},
		{6907, 6908, 6906},
	} {
		t.Run(UldamanHostiles()[order[0]].Name+" first", func(t *testing.T) {
			t.Parallel()
			flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
			ctx := parsectx.With(context.Background(), parsectx.Context{
				Flavor: flavor,
				Format: database.LogFormatV22Cleu,
			})
			h := UldamanFactory.NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{Name: "Uldaman", MapID: 70}, flavor)
			base := time.Date(2026, time.November, 27, 22, 13, 57, 0, time.UTC)
			player := guid.GUID(1)
			require.NoError(t, h.Process(&messages.EncounterBoundary{
				MessageBase: messages.Base(base.Add(-time.Second)),
				EncounterID: 548,
				Name:        "The Lost Dwarves",
				Active:      true,
			}))
			require.False(t, h.Characters.ExplicitEncounterActive())
			for _, entry := range order {
				dwarf := creatureGUID(entry, 1)
				require.NoError(t, h.Process(&messages.Damage{
					MessageBase: messages.Base(base),
					Caster:      &dwarf,
					Target:      player,
					Amount:      1,
				}))
			}
			for i, entry := range order {
				at := base.Add(time.Duration(20+i*10) * time.Second)
				require.NoError(t, h.Process(&messages.Slain{
					MessageBase: messages.Base(at),
					Victim:      creatureGUID(entry, 1),
					Killer:      &player,
				}))
				if i == 0 {
					success := true
					require.NoError(t, h.Process(&messages.EncounterBoundary{
						MessageBase: messages.Base(at.Add(17 * time.Millisecond)),
						EncounterID: 548,
						Name:        "The Lost Dwarves",
						Success:     &success,
					}))
				}
				if i < 2 {
					require.True(t, h.FightActive(), "surviving dwarves must keep the fight active")
					require.Empty(t, h.completedFights)
				}
			}
			require.False(t, h.FightActive())
			require.Len(t, h.completedFights, 1)
			require.Equal(t, base, h.completedFights[0].Start)
			require.Equal(t, base.Add(40*time.Second), h.completedFights[0].End)
			result, err := h.Finalize(ctx)
			require.NoError(t, err)
			require.Len(t, result.Encounters, 1)
			fight := result.Encounters[0]
			require.Equal(t, "The Lost Dwarves", fight.Name)
			require.True(t, fight.Boss)
			require.Equal(t, encounter.KillTypeClean, fight.KillType)
			require.Len(t, fight.Combat.Hostiles, 3)
			for id := range fight.Combat.Hostiles {
				require.True(t, h.IdentifyUnit(id).Boss)
			}
		})
	}
}

func TestLostDwarvesEarlySuccessDoesNotTurnResetIntoKill(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	ctx := parsectx.With(context.Background(), parsectx.Context{
		Flavor: flavor,
		Format: database.LogFormatV22Cleu,
	})
	h := UldamanFactory.NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{Name: "Uldaman", MapID: 70}, flavor)
	base := time.Date(2026, time.November, 27, 22, 13, 57, 0, time.UTC)
	player := guid.GUID(1)
	for _, entry := range []uint32{6906, 6907, 6908} {
		dwarf := creatureGUID(entry, 1)
		require.NoError(t, h.Process(&messages.Damage{
			MessageBase: messages.Base(base),
			Caster:      &dwarf,
			Target:      player,
			Amount:      1,
		}))
	}
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(20 * time.Second)),
		Victim:      creatureGUID(6908, 1),
		Killer:      &player,
	}))
	success := true
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base.Add(20*time.Second + 17*time.Millisecond)),
		EncounterID: 548,
		Name:        "The Lost Dwarves",
		Success:     &success,
	}))
	result, err := h.Finalize(ctx)
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Equal(t, "The Lost Dwarves", result.Encounters[0].Name)
	require.Equal(t, encounter.KillTypeReset, result.Encounters[0].KillType)
}
