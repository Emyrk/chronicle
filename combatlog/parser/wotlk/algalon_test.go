package wotlk

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/wotlk/creatures"
	"github.com/Emyrk/chronicle/database"
)

// These excerpts are the endings of the two false Algalon kills in
// ZUS76IC-diG0cM8s. Ascend starts before lingering DoTs and mass debuff cleanup.
func TestAlgalonAscendWipeLog(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct{ file, boss string }{
		{"wipe-2234.log", "0xF13000806700107E"},
		{"wipe-2247.log", "0xF130008067001147"},
	} {
		t.Run(tc.file, func(t *testing.T) {
			t.Parallel()
			data, err := os.ReadFile("testdata/algalon/" + tc.file)
			require.NoError(t, err)
			db := missingSpellTestDB{}
			ctx := context.Background()
			parser, err := New(ctx, slog.Default(), bytes.NewReader(data), db, db, nil)
			require.NoError(t, err)
			flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}
			all := characters.NewCharacters(unitdb.New(flavor), creatures.NewCharacterFactories(flavor), identifier.NewIdentifier(nil))
			var last time.Time
			var ascends int
			for {
				msgs, err := parser.Advance(ctx)
				if err == io.EOF {
					break
				}
				require.NoError(t, err)
				for _, msg := range msgs {
					last = msg.Date()
					if cast, ok := msg.(*messages.SpellStart); ok && cast.SpellID == 64487 {
						ascends++
					}
					_, err = all.Process(msg)
					require.NoError(t, err)
				}
			}
			require.Equal(t, 1, ascends)
			_, err = all.Process(messages.TimedOut(last.Add(2 * time.Minute)))
			require.NoError(t, err)
			id, err := guid.FromString(tc.boss)
			require.NoError(t, err)
			boss, ok := all.Get(id)
			require.True(t, ok)
			require.False(t, boss.IsActive())
			require.NotEmpty(t, boss.Periods())
			for _, p := range boss.Periods() {
				require.NotEqual(t, period.EndStateSlain, p.EndState)
			}
		})
	}
}
