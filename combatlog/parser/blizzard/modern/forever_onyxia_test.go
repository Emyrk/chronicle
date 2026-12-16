package modern

import (
	"bytes"
	"errors"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/registry"
	"github.com/Emyrk/chronicle/combatlog/parser/reorder"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestForeverOnyxiaMissingEnd(t *testing.T) {
	t.Parallel()
	// Raw-derived excerpt from combatlog-167c5ce6-c845-4d84-8bc8-ba6b80642fa9.
	// Retain boundaries and first damage per 20-second bucket, each spawn's last
	// damage, and the kill. The second attempt deliberately has no END.
	raw, err := os.ReadFile("testdata/forever_onyxia_missing_end.log")
	require.NoError(t, err)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: flavor, Format: database.LogFormatV22Cleu})
	reg := registry.RegistryForFlavor(logger, flavor)
	p, err := New(ctx, logger, bytes.NewReader(raw), hermesProxyTestDB{}, hermesProxyTestDB{}, reg, database.LogFormatV22Cleu)
	require.NoError(t, err)
	state := encounters.New(ctx, logger, reg)
	advancer := reorder.New(p, ReorderWindow)
	for {
		msgs, err := advancer.Advance(t.Context())
		if errors.Is(err, io.EOF) {
			break
		}
		require.NoError(t, err)
		for _, m := range msgs {
			require.NoError(t, state.Process(m))
		}
	}
	require.Len(t, state.Instances, 1)
	result, err := state.Instances[0].Finalize(t.Context())
	require.NoError(t, err)
	var bosses []encounter.Encounter
	for _, e := range result.Encounters {
		if e.Boss {
			bosses = append(bosses, e)
		}
	}
	require.Len(t, bosses, 3)
	parse := func(s string) time.Time {
		t.Helper()
		at, err := time.Parse(time.RFC3339Nano, "2026-12-10T"+s+"Z")
		require.NoError(t, err)
		return at
	}
	require.Equal(t, encounter.KillTypeWipe, bosses[0].KillType)
	require.Equal(t, parse("01:22:32.979"), bosses[0].Combat.Start)
	require.Equal(t, parse("01:33:00.540"), bosses[0].Combat.End)
	require.NotEqual(t, encounter.KillTypeClean, bosses[1].KillType)
	require.Equal(t, parse("01:46:58.801"), bosses[1].Combat.Start)
	require.Equal(t, parse("01:53:10.123"), bosses[1].Combat.End)
	require.Equal(t, encounter.KillTypeClean, bosses[2].KillType)
	require.Equal(t, parse("02:19:25.523"), bosses[2].Combat.Start)
	require.Equal(t, parse("02:29:35.936"), bosses[2].Combat.End)
}
