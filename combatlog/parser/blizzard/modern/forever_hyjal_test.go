package modern

import (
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

func TestForeverHyjalBandalarLog(t *testing.T) {
	t.Parallel()
	// Anonymized raw-derived boundaries, sampled damage, and boss death from
	// combatlog-2a68f70d-db5a-4063-947d-04c2d31739d8.txt.
	checkForeverHyjalLog(t, "testdata/forever_hyjal_bandalar.log", map[string][2]int{
		"Bandalar": {2, 1},
	}, map[string][2]int{"Bandalar, Summit Guardian": {2, 1}})
}

func TestForeverHyjalFullLog(t *testing.T) {
	t.Parallel()
	path := os.Getenv("CHRONICLE_HYJAL_LOG")
	if path == "" {
		t.Skip("set CHRONICLE_HYJAL_LOG to the original Hyjal combat log")
	}
	// Six short Gloomlurker boundary pairs currently produce no boss fight.
	// Three contain landed-only melee, which the adapter drops; the others
	// contain only a cast, a dodge, or no boss activity. Keep boundary coverage
	// separate rather than treating these missing attempts as resolved.
	checkForeverHyjalLog(t, path, map[string][2]int{
		"Bandalar":             {2, 1},
		"Old Gloomlurker":      {11, 1},
		"Ancient of Decay":     {2, 0},
		"Gharalis the Abyssal": {3, 0},
	}, map[string][2]int{
		"Bandalar, Summit Guardian": {2, 1},
		"Old Gloomlurker":           {17, 1},
		"Ancient of Decay":          {2, 0},
		"Gharalis the Abyssal":      {3, 0},
	})
}

func checkForeverHyjalLog(t *testing.T, path string, want, wantBoundaries map[string][2]int) {
	t.Helper()
	raw, err := os.Open(path)
	require.NoError(t, err)
	t.Cleanup(func() { _ = raw.Close() })
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: flavor, Format: database.LogFormatV22Cleu})
	reg := registry.RegistryForFlavor(logger, flavor)
	p, err := New(ctx, logger, raw, hermesProxyTestDB{}, hermesProxyTestDB{}, reg, database.LogFormatV22Cleu)
	require.NoError(t, err)
	state := encounters.New(ctx, logger, reg)
	advancer := reorder.New(p, ReorderWindow)
	boundaries := make(map[string][2]int)
	for {
		msgs, err := advancer.Advance(ctx)
		if errors.Is(err, io.EOF) {
			break
		}
		require.NoError(t, err)
		for _, m := range msgs {
			if b, ok := m.(*messages.EncounterBoundary); ok && !b.Active {
				require.NotNil(t, b.Success)
				counts := boundaries[b.Name]
				if *b.Success {
					counts[1]++
				} else {
					counts[0]++
				}
				boundaries[b.Name] = counts
			}
			require.NoError(t, state.Process(m))
		}
	}
	require.Equal(t, wantBoundaries, boundaries, "raw boundary outcomes [wipes, kills]")
	require.NotEmpty(t, state.Instances)
	got := make(map[string][2]int)
	for _, instance := range state.Instances {
		require.Equal(t, "Hyjal Summit", instance.Name())
		result, err := instance.Finalize(ctx)
		require.NoError(t, err)
		require.NotNil(t, result.RankingRules)
		require.NotNil(t, result.Rankings)
		require.NotEmpty(t, result.Rankings.DPS, "Hyjal must emit performance evidence")
		require.NotNil(t, result.Rankings.Speedrun)
		require.False(t, result.Rankings.Speedrun.Qualified, "partial log must not qualify as a full clear")
		require.Len(t, result.Rankings.Speedrun.Proof, 16)
		for _, proof := range result.Rankings.Speedrun.Proof {
			expectedKill := proof.Requirement.Name == "Bandalar" || (proof.Requirement.Name == "Old Gloomlurker" && want["Old Gloomlurker"][1] > 0)
			require.Equal(t, expectedKill, proof.Satisfied, proof.Requirement.Name)
		}
		for _, enc := range result.Encounters {
			if !enc.Boss {
				continue
			}
			t.Logf("boss encounter: %s outcome=%s start=%v end=%v", enc.Name, enc.KillType, enc.Combat.Start, enc.Combat.End)
			counts := got[enc.Name]
			switch enc.KillType {
			case encounter.KillTypeWipe:
				counts[0]++
			case encounter.KillTypeClean, encounter.KillTypePartial:
				counts[1]++
			default:
				t.Errorf("unexpected outcome for %s: %v", enc.Name, enc.KillType)
			}
			got[enc.Name] = counts
		}
	}
	require.Equal(t, want, got, "boss outcomes [wipes, kills]")
}
