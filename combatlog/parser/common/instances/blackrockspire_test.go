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

func TestEmberseerFalseStartDuringIncarcerators(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: flavor, Format: database.LogFormatV22Cleu})
	h := BlackrockSpireFactory.NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{Name: "Blackrock Spire", MapID: 229}, flavor)
	base := time.Date(2026, time.December, 12, 18, 27, 52, 0, time.UTC)
	player := guid.GUID(1)
	jailer := creatureGUID(10316, 1)
	boss := creatureGUID(9816, 2)
	failed, killed := false, true
	for _, msg := range []messages.Message{
		&messages.Damage{MessageBase: messages.Base(base), Caster: &jailer, Target: player, Amount: 1},
		&messages.EncounterBoundary{MessageBase: messages.Base(base.Add(3 * time.Second)), EncounterID: 3062, Name: "Pyroguard Emberseer", Active: true},
		&messages.EncounterBoundary{MessageBase: messages.Base(base.Add(4 * time.Second)), EncounterID: 3062, Name: "Pyroguard Emberseer", Success: &failed},
		&messages.Slain{MessageBase: messages.Base(base.Add(28 * time.Second)), Victim: jailer, Killer: &player},
		&messages.EncounterBoundary{MessageBase: messages.Base(base.Add(30 * time.Second)), EncounterID: 3062, Name: "Pyroguard Emberseer", Active: true},
		&messages.Damage{MessageBase: messages.Base(base.Add(30 * time.Second)), Caster: &boss, Target: player, Amount: 1},
		&messages.EncounterBoundary{MessageBase: messages.Base(base.Add(47 * time.Second)), EncounterID: 3062, Name: "Pyroguard Emberseer", Success: &killed},
		&messages.Slain{MessageBase: messages.Base(base.Add(47*time.Second + 33*time.Millisecond)), Victim: boss, Killer: &player},
	} {
		require.NoError(t, h.Process(msg))
	}
	result, err := h.Finalize(ctx)
	require.NoError(t, err)
	require.Len(t, result.Encounters, 2)
	require.False(t, result.Encounters[0].Boss)
	require.Equal(t, "Blackhand Incarcerator", result.Encounters[0].Name)
	require.Equal(t, "Pyroguard Emberseer", result.Encounters[1].Name)
	require.True(t, result.Encounters[1].Boss)
	require.Equal(t, encounter.KillTypeClean, result.Encounters[1].KillType)
}
