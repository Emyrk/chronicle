package wotlk

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/combatlog/parser/wotlk/creatures"
	"github.com/Emyrk/chronicle/combatlog/parser/wotlk/instances"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/database/gamedb/dbcdb"
	"github.com/Gophercraft/core/format/dbc"
)

// These excerpts cover false Algalon kills in ZUS76IC-diG0cM8s and
// EybpISL85eXIm4tX. The latter evades before Ascend, without health metadata;
// the others cast Ascend before lingering DoTs and mass debuff cleanup.
func TestAlgalonAscendWipeLog(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct{ file, boss string }{
		{"wipe-2234.log", "0xF13000806700107E"},
		{"wipe-2247.log", "0xF130008067001147"},
		{"wipe-2243-evade.log", "0xF130008067001B59"},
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

type algalonSpellTestDB struct {
	auraTestDB
	spells *chrondbc.SpellsDBC
}

func (db algalonSpellTestDB) Spell(_ context.Context, id chrondbc.SpellID) (*chrondbc.Spell, error) {
	return db.spells.ID(int(id))
}

// Real spell metadata and the client format are essential here: the synthetic
// pipeline infers the hunter's class and converts UNIT_DIED to Feign Death.
// Missing-spell stubs leave a real death, masking the false-kill regression.
func TestAlgalonFeignDeathWipeWithoutAscend(t *testing.T) {
	t.Parallel()
	for _, fixture := range []string{"wipe-2234-feign.log", "wipe-2247-feign.log"} {
		t.Run(fixture, func(t *testing.T) {
			t.Parallel()
			data, err := os.ReadFile("testdata/algalon/" + fixture)
			require.NoError(t, err)
			require.NotContains(t, string(data), "Ascend to the Heavens")
			spellData, err := os.ReadFile("../../../assets/azerothcore/Spell.dbc")
			require.NoError(t, err)
			table, err := dbc.NewDB(dbcdb.ExtendedSpellBuild).Open("Spell", bytes.NewReader(spellData))
			require.NoError(t, err)
			db := algalonSpellTestDB{spells: chrondbc.NewSpells(table)}
			flavor := database.WoWFlavor{database.FlavorWrath, database.FlavorAzerothcore}
			ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: flavor, Format: database.LogFormat335aCcAddon})
			logger := slog.New(slog.NewTextHandler(io.Discard, nil))
			parser, err := New(ctx, logger, bytes.NewReader(data), db, db, nil)
			require.NoError(t, err)
			inst := instances.UlduarFactory.New(ctx, logger, unitdb.New(flavor), zone.Zone{Name: "Ulduar", MapID: 603}, flavor)
			inferredFeigns := 0
			for {
				msgs, err := parser.Advance(ctx)
				if err == io.EOF {
					break
				}
				require.NoError(t, err)
				for _, msg := range msgs {
					if cast, ok := msg.(*messages.SpellGo); ok && cast.IsSynthetic() && cast.SpellData != nil && cast.SpellData.ID == 28728 {
						inferredFeigns++
					}
					require.NoError(t, inst.Process(msg))
				}
			}
			require.Positive(t, inferredFeigns, "the reproduction must exercise inferred Feign Death")
			result, err := inst.Finalize(ctx)
			require.NoError(t, err)
			algalonAttempts := 0
			for _, fight := range result.Encounters {
				if strings.Contains(fight.Name, "Algalon") {
					algalonAttempts++
					require.Equal(t, encounter.KillTypeWipe, fight.KillType)
				}
			}
			require.Equal(t, 1, algalonAttempts)
		})
	}
}
