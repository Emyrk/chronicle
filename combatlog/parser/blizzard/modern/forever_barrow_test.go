package modern

import (
	"bytes"
	"errors"
	"io"
	"log/slog"
	"os"
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/registry"
	"github.com/Emyrk/chronicle/combatlog/parser/reorder"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

// Khalith can die while Arrax survives. A failed END after that death is still
// a wipe, not a kill followed by trash. Both actors belong to the same encounter.
func TestForeverBarrowKhalithLog(t *testing.T) {
	t.Parallel()
	// Anonymized boundaries, sampled damage, and both boss deaths from
	// combatlog-8757fa8b-609e-415a-aaf5-0f6aa72546d4.txt.
	checkForeverBarrowKhalithLog(t, "testdata/forever_barrow_khalith.log")
}

func TestForeverBarrowKhalithFullLog(t *testing.T) {
	t.Parallel()
	path := os.Getenv("CHRONICLE_BARROW_LOG")
	if path == "" {
		t.Skip("set CHRONICLE_BARROW_LOG to the original Barrow Deeps combat log")
	}
	checkForeverBarrowKhalithLog(t, path)
}

func checkForeverBarrowKhalithLog(t *testing.T, path string) {
	t.Helper()
	raw, err := os.ReadFile(path)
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
	var khalith []encounter.Encounter
	for _, instance := range state.Instances {
		if instance.Name() != "The Barrow Deeps" {
			continue
		}
		result, err := instance.Finalize(ctx)
		require.NoError(t, err)
		for _, enc := range result.Encounters {
			if enc.Name == "Khalith the Dreadspinner" {
				khalith = append(khalith, enc)
			}
		}
	}
	require.Len(t, khalith, 5, "one Khalith encounter per pull")
	for i, enc := range khalith {
		require.True(t, enc.Boss)
		require.Equal(t, "Khalith the Dreadspinner", enc.Name)
		want := encounter.KillTypeWipe
		if i == 4 {
			want = encounter.KillTypeClean
		}
		require.Equal(t, want, enc.KillType, "attempt %d", i+1)
	}
	for _, enc := range khalith {
		entries := make(map[uint32]bool)
		for id := range enc.Combat.Hostiles {
			entry, _ := id.GetEntry()
			entries[entry] = true
		}
		require.True(t, entries[259902], "Khalith must participate")
		require.True(t, entries[271308], "Arrax must participate in the same encounter")
	}
}

func TestForeverBarrowLogWipes(t *testing.T) {
	t.Parallel()
	// Raw-derived excerpts preserve every failed boundary and sampled boss damage.
	// No player deaths are included: the failed END must still produce a wipe.
	for _, tc := range []struct {
		file, name  string
		entry       uint32
		attempts    int
		encounterID int32
	}{
		{"well", "Well of Sorrow", 259866, 4, 3483},
		{"chillhowl", "Chillhowl", 259867, 5, 3491},
	} {
		t.Run(tc.file, func(t *testing.T) {
			t.Parallel()
			raw, err := os.ReadFile("testdata/forever_barrow_" + tc.file + "_wipes.log")
			require.NoError(t, err)
			logger := slog.New(slog.NewTextHandler(io.Discard, nil))
			reg := registry.RegistryForFlavor(logger, database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever})
			p, err := New(t.Context(), logger, bytes.NewReader(raw), hermesProxyTestDB{}, hermesProxyTestDB{}, reg, database.LogFormatV22Cleu)
			require.NoError(t, err)
			state := encounters.New(t.Context(), logger, reg)
			advancer := reorder.New(p, ReorderWindow)
			starts, ends := 0, 0
			for {
				msgs, err := advancer.Advance(t.Context())
				if errors.Is(err, io.EOF) {
					break
				}
				require.NoError(t, err)
				for _, m := range msgs {
					if boundary, ok := m.(*messages.EncounterBoundary); ok {
						require.Equal(t, tc.encounterID, boundary.EncounterID)
						require.EqualValues(t, 243, boundary.Difficulty)
						require.EqualValues(t, 10, boundary.GroupSize)
						if boundary.Active {
							starts++
						} else {
							ends++
							require.NotNil(t, boundary.Success)
							require.False(t, *boundary.Success)
						}
					}
					require.NoError(t, state.Process(m))
				}
			}
			require.Equal(t, tc.attempts, starts)
			require.Equal(t, tc.attempts, ends)
			require.Len(t, state.Instances, 1)
			require.Equal(t, "The Barrow Deeps", state.Instances[0].Name())
			require.EqualValues(t, 3052, state.Instances[0].CurrentZone.MapID)
			require.Equal(t, "243", state.Instances[0].CurrentZone.InstanceType)
			result, err := state.Instances[0].Finalize(t.Context())
			require.NoError(t, err)
			require.Len(t, result.Encounters, tc.attempts)
			for _, enc := range result.Encounters {
				require.Equal(t, tc.name, enc.Name)
				require.True(t, enc.Boss)
				require.Equal(t, encounter.KillTypeWipe, enc.KillType)
				found := false
				for id := range enc.Combat.Hostiles {
					entry, ok := id.GetEntry()
					if ok && entry == tc.entry {
						found = true
					}
				}
				require.True(t, found, "boss creature entry must survive raw GUID normalization")
			}
		})
	}
}
