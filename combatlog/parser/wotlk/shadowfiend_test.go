package wotlk

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestShadowfiendOwnershipWithoutSummon(t *testing.T) {
	t.Parallel()

	// Pfent's fiend on High King Maulgar. The log has no SPELL_SUMMON.
	const raw = `11/30 19:36:54.305  SPELL_CAST_SUCCESS,0x00000000000041CE,"Pfent",0x514,0xF13000498F89572C,"High King Maulgar",0x400a48,34433,"Shadowfiend",0x20
11/30 19:36:55.988  SWING_DAMAGE,0xF1401AEE5900000B,"Shadowfiend",0x1114,0xF13000498F89572C,"High King Maulgar",0x400a48,236,32,0,0,0,nil,nil,nil
11/30 19:36:55.988  SPELL_ENERGIZE,0xF1401AEE5900000B,"Shadowfiend",0x1114,0x00000000000041CE,"Pfent",0x514,34650,"Mana Leech",0x20,590,0`
	ctx := context.Background()
	parser, err := NewTBC(tbcTestContext(), slog.Default(), strings.NewReader(raw), auraTestDB{}, auraTestDB{}, nil)
	require.NoError(t, err)

	var damage *messages.Damage
	var owner *messages.NewOwner
	for {
		parsed, err := parser.Advance(ctx)
		if err == io.EOF {
			break
		}
		require.NoError(t, err)
		for _, msg := range parsed {
			switch m := msg.(type) {
			case *messages.Damage:
				damage = m
			case *messages.NewOwner:
				owner = m
			}
		}
	}
	require.NotNil(t, damage)
	assert.Equal(t, int32(236), damage.Amount)
	assert.Equal(t, "Auto Attack", damage.SourceName())
	require.NotNil(t, owner, "Mana Leech should identify the fiend's owner without a summon event")
	require.NotNil(t, damage.Caster)
	assert.Equal(t, *damage.Caster, owner.Target)
	assert.Equal(t, guid.GUID(0x00000000000041CE), owner.NewOwner)
}
