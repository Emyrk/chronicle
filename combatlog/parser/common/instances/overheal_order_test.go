package instances

import (
	"context"
	"log/slog"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
)

// TestOverhealingHookRunsBeforeTrackers pins the hook registration order for
// formats without recorded overhealing: the Overhealing hook derives
// msg.Overheal from health deficits, and the DPS tracker subtracts Overheal to
// accumulate effective healing. Hooks execute in slice order, so Overhealing
// must come first. Otherwise the tracker silently records total healing,
// causing healing parses to use total healing instead of effective healing plus
// absorbs.
func TestOverhealingHookRunsBeforeTrackers(t *testing.T) {
	t.Parallel()

	for _, format := range []database.LogFormat{
		database.LogFormat112aCcAddon,
		database.LogFormat112aSuperwowAddon,
		database.LogFormat243CcAddon,
		database.LogFormatCrusader253Cc,
	} {
		t.Run(string(format), func(t *testing.T) {
			t.Parallel()

			ctx := parsectx.With(context.Background(), parsectx.Context{Format: format})
			db := unitdb.New(database.WoWFlavor{})
			h := NewHookable(ctx, slog.Default(), db, zone.Zone{Name: "molten core"}, InstanceParams{
				Name:     "Molten Core",
				Rankings: &rankings.Rankings{},
			})

			overhealIdx, trackerIdx := -1, -1
			for i, hook := range h.hooks {
				switch hook.(type) {
				case *Overhealing:
					overhealIdx = i
				case *rankings.DPSTracker:
					trackerIdx = i
				}
			}
			require.NotEqual(t, -1, overhealIdx, "Overhealing hook must be registered for formats without recorded overhealing")
			require.NotEqual(t, -1, trackerIdx, "DPS tracker must be registered when Rankings are set")
			require.Less(t, overhealIdx, trackerIdx,
				"Overhealing must run before the DPS tracker so effective healing sees msg.Overheal")

			// The registered estimator derives overheal from the damage deficit,
			// not from any overheal value supplied on the incoming message.
			hook := h.hooks[overhealIdx]
			target := guid.GUID(1)
			require.NoError(t, hook.ProcessMessage(true, uuid.Nil, &messages.Damage{Target: target, Amount: 300}))
			heal := &messages.Heal{Target: target, Amount: 800, Overheal: 123}
			require.NoError(t, hook.ProcessMessage(true, uuid.Nil, heal))
			require.Equal(t, int32(500), heal.Overheal)
			heal = &messages.Heal{Target: target, Amount: 200}
			require.NoError(t, hook.ProcessMessage(true, uuid.Nil, heal))
			require.Equal(t, int32(200), heal.Overheal)
		})
	}
}
