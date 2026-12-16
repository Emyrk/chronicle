package modern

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

// Madok's proxy and legacy Kronos V IDs must resolve to the same character.
func TestHermesProxyPlayerRealmPolicy(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		flavor database.WoWFlavor
		want   guid.GUID
	}{
		{"kronos", database.WoWFlavor{database.FlavorVanilla, database.FlavorKronos}, 0x19890},
		{"crusader", database.WoWFlavor{database.FlavorTBC, database.FlavorCrusaderStorm}, 0x19890},
		{"other_server", database.WoWFlavor{database.FlavorVanilla}, 0x100019890},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			for _, raw := range []string{"Player-1-00019890", "0x0000000100019890"} {
				t.Run(raw, func(t *testing.T) {
					t.Parallel()
					ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: tc.flavor})
					input := `9/9 22:45:28.337  SPELL_CAST_SUCCESS,Player-1-00019890,"Madok-",0x511,0x0,0000000000000000,nil,0x80000000,0x80000000,1,"Spell",0x1` + "\n" +
						`9/9 22:45:28.338  SPELL_CAST_FAILED,Player-1-00019890,"Madok-",0x511,0x0,0000000000000000,nil,0x80000000,0x80000000,1,"Spell",0x1,"[1P` + raw + `;IMadok,WARRIOR,Orc,2,60]"` + "\n"
					p, err := NewHermesProxy(ctx, slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
					require.NoError(t, err)
					var casts, players int
					for {
						batch, err := p.Advance(ctx)
						for _, msg := range batch {
							switch m := msg.(type) {
							case *messages.SpellGo:
								casts++
								assert.Equal(t, tc.want, m.Caster)
							case *messages.Combatant:
								players++
								assert.Equal(t, tc.want, m.Guid)
							case *messages.UnparsedLine:
								t.Errorf("unparsed proxy line: %+v", m)
							}
						}
						if err == io.EOF {
							break
						}
						require.NoError(t, err)
					}
					assert.Equal(t, 1, casts)
					assert.Equal(t, 2, players)
					legacy, err := p.guids.normalize("0x0000000000019890")
					require.NoError(t, err)
					assert.Equal(t, "0x0000000000019890", legacy)
					// A server flavor must not change normal Blizzard modern formats.
					modern, err := New(ctx, slog.Default(), strings.NewReader("9/9/2026 22:45:28.337  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,1"), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV9Cleu)
					require.NoError(t, err)
					preserved, err := modern.guids.normalize("Player-1-00019890")
					require.NoError(t, err)
					assert.Equal(t, "0x0000000100019890", preserved)
				})
			}
		})
	}
}
