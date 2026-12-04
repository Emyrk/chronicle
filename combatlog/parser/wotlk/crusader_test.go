package wotlk

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Community converters wrote modern player identities into 2.4.3-shaped CLEU.
// Normalize typed GUIDs, not names or arbitrary text, before attribution/state.
func TestCrusaderConvertedTBCPlayerIDs(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name          string
		crusader, tbc bool
		want          guid.GUID
	}{
		{"crusader_hybrid", true, true, 0x7F5},
		{"other_tbc_server", false, true, 0x1000007F5},
		{"other_format", true, false, 0x1000007F5},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			format := database.LogFormat335aCcAddon
			if tc.tbc {
				format = database.LogFormat243CcAddon
			}
			flavor := database.WoWFlavor{database.FlavorTBC}
			if tc.crusader {
				flavor = append(flavor, database.FlavorCrusaderStorm)
			}
			ctx := parsectx.With(context.Background(), parsectx.Context{Format: format, Flavor: flavor})
			const failed = `5/20 15:52:12.000  SPELL_CAST_FAILED,0x00000001000007F5,"Player",0x511,0x0000000000000000,nil,0x80000000,1,"Spell",0x1,`
			input := strings.Join([]string{
				`5/20 15:52:10.000  SPELL_CAST_SUCCESS,0x00000001000007F5,"Player",0x511,0x00000001000007F6,"Target",0x511,1,"Spell",0x1`,
				failed + `"[1P0x00000001"`,
				failed + `"~000007F5;IPlayer,WARRIOR,Human,2,70]"`,
				failed + `"[2P0x00000001000007F5;EPet,0xF140000001000001]"`,
				failed + `"[3P0x00000000000007F5;IPlayer,WARRIOR,Human,2,70]"`,
			}, "\n")
			constructor := New
			if tc.tbc {
				constructor = NewTBC
			}
			p, err := constructor(ctx, slog.Default(), strings.NewReader(input), auraTestDB{}, auraTestDB{}, nil)
			require.NoError(t, err)
			p.SetSynthetics(passthroughSynthetics{})
			var casts, players, owners int
			for {
				batch, err := p.Advance(ctx)
				for _, message := range batch {
					switch m := message.(type) {
					case *messages.SpellGo:
						casts++
						assert.Equal(t, tc.want, m.Caster)
						require.NotNil(t, m.Target)
						assert.Equal(t, tc.want+1, *m.Target)
					case *messages.Combatant:
						players++
						if players <= 2 {
							assert.Equal(t, tc.want, m.Guid)
						} else {
							assert.Equal(t, guid.GUID(0x7F5), m.Guid)
						}
					case *messages.NewOwner:
						owners++
						assert.Equal(t, tc.want, m.NewOwner)
						assert.Equal(t, guid.GUID(0xF140000001000001), m.Target)
					case *messages.UnparsedLine:
						t.Errorf("unparsed hybrid line: %+v", m)
					}
				}
				if err == io.EOF {
					break
				}
				require.NoError(t, err)
			}
			assert.Equal(t, 1, casts)
			assert.Equal(t, 3, players)
			assert.Equal(t, 1, owners)
		})
	}
}
