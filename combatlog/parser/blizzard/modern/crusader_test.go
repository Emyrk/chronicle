package modern

import (
	"context"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/wotlk/companion"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The fixture retains the native layout from a Crusader 2.5.3 log, including
// blank lines, yearless timestamps, and advanced placeholders while disabled.
func TestCrusader253Native(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("testdata/crusader_2_5_3.log")
	require.NoError(t, err)
	// The previous normal-v9 route rejects this actual client layout before
	// producing any messages. Keep that failure explicit alongside the fix.
	_, err = New(context.Background(), slog.Default(), strings.NewReader(string(data)), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV9Cleu)
	require.ErrorContains(t, err, "parse modern Blizzard CLEU timestamp")
	p, err := NewCrusader253(context.Background(), slog.Default(), strings.NewReader(string(data)), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
	require.NoError(t, err)

	counts := make(map[string]int)
	for {
		batch, err := p.Advance(context.Background())
		for _, msg := range batch {
			switch m := msg.(type) {
			case *messages.Damage:
				counts["damage"]++
				if m.SpellID == 27065 {
					assert.Equal(t, int32(1043), m.Amount)
				} else {
					assert.Equal(t, int32(2716), m.Amount)
					require.Len(t, m.Trailer, 1)
					require.NotNil(t, m.Trailer[0].Amount)
					assert.Equal(t, uint32(482), *m.Trailer[0].Amount)
				}
			case *messages.Heal:
				counts["heal"]++
				assert.Equal(t, int32(2351), m.Amount)
				assert.Zero(t, m.Overheal)
			case *messages.ResourceChange:
				counts["resource"]++
				assert.Equal(t, int32(125), m.Amount)
			case *messages.SpellGo:
				counts["cast"]++
			case *messages.Aura:
				counts["aura"]++
			case *messages.Slain:
				counts["death"]++
			case *messages.Dispel:
				counts["dispel"]++
			case *messages.Realm:
				t.Error("native log should not fabricate a realm identity")
			case *messages.UnparsedLine:
				t.Errorf("unparsed native event: %+v", m)
			}
		}
		if err == io.EOF {
			break
		}
		require.NoError(t, err)
	}
	assert.Equal(t, map[string]int{"damage": 2, "heal": 1, "resource": 1, "cast": 1, "aura": 1, "death": 1, "dispel": 1}, counts)
}

// Crusader's raw overhealing is unreliable. Preserve total healing, but clear
// overhealing before the instance hook estimates it from health deficits.
func TestCrusader253DiscardsRawOverhealing(t *testing.T) {
	t.Parallel()
	const unit = `Player-1-00000001,"Healer-",0x514,0x0,`
	const advanced = `0000000000000000,0000000000000000,0,0,0,0,0,-1,0,0,0,0.00,0.00,332,0.0000,0,`
	for _, event := range []string{"SPELL_HEAL", "SPELL_PERIODIC_HEAL"} {
		t.Run(event, func(t *testing.T) {
			t.Parallel()
			input := strings.Join([]string{
				`12/3 20:00:00.000  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,2.5.3,PROJECT_ID,5`,
				`12/3 20:00:01.000  ` + event + `,` + unit + unit + `2061,"Flash Heal",0x2,` + advanced + `800,300,500,0,nil`,
			}, "\n")
			for _, crusader := range []bool{true, false} {
				newParser := NewHermesProxy
				wantOverheal := int32(500)
				if crusader {
					newParser = NewCrusader253
					wantOverheal = 0
				}
				p, err := newParser(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
				require.NoError(t, err)
				heals := 0
				for {
					batch, err := p.Advance(context.Background())
					for _, msg := range batch {
						if heal, ok := msg.(*messages.Heal); ok {
							heals++
							assert.Equal(t, int32(800), heal.Amount)
							assert.Equal(t, wantOverheal, heal.Overheal, "crusader=%t", crusader)
						}
					}
					if err == io.EOF {
						break
					}
					require.NoError(t, err)
				}
				assert.Equal(t, 1, heals)
			}
		})
	}
}

type crusaderShieldTestDB struct{ hermesProxyTestDB }

func (crusaderShieldTestDB) Spell(_ context.Context, id chrondbc.SpellID) (*chrondbc.Spell, error) {
	spell := &chrondbc.Spell{ID: id}
	if id == 25218 {
		spell.Effects = []chrondbc.SpellEffect{{
			EffectIndex: 0, EffectAura: chrondbc.AuraEffectSchoolAbsorb,
			EffectBasePoints: 999, EffectDieSides: 1, EffectMiscValue: []int32{127},
		}}
	}
	return spell, nil
}

func TestCrusader253Attribution(t *testing.T) {
	t.Parallel()
	const healer = `Player-1-00000001,"Healer-",0x514,0x0,`
	const target = `Player-1-00000002,"Tank-",0x514,0x0,`
	const advanced = `0000000000000000,0000000000000000,0,0,0,0,0,-1,0,0,0,0.00,0.00,332,0.0000,0,`
	for _, tc := range []struct {
		name, application, heal string
	}{
		{"earth_shield", `32594,"Earth Shield",0x8`, `379,"Earth Shield",0x8`},
		{"lifebloom", `33763,"Lifebloom",0x8`, `33778,"Lifebloom",0x8`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			input := strings.Join([]string{
				`12/3 20:00:00.000  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,2.5.3,PROJECT_ID,5`,
				`12/3 20:00:00.000  ZONE_CHANGE,548,"Serpentshrine Cavern",1`,
				`12/3 20:00:01.000  SPELL_AURA_APPLIED,` + healer + target + tc.application + `,BUFF`,
				`12/3 20:00:08.000  SPELL_HEAL,` + target + target + tc.heal + `,` + advanced + `800,800,0,0,nil`,
			}, "\n")
			p, err := NewCrusader253(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
			require.NoError(t, err)
			var heals, zones int
			for {
				batch, err := p.Advance(context.Background())
				for _, msg := range batch {
					switch m := msg.(type) {
					case *messages.Heal:
						heals++
						assert.Equal(t, uint64(0x0000000000000001), uint64(m.Caster))
						assert.Equal(t, int32(800), m.Amount)
					case *messages.Zone:
						zones++
						assert.False(t, m.IsSynthetic())
					case *messages.UnparsedLine:
						t.Errorf("unparsed attribution event: %+v", m)
					}
				}
				if err == io.EOF {
					break
				}
				require.NoError(t, err)
			}
			assert.Equal(t, 1, heals)
			assert.Equal(t, 1, zones)
		})
	}
}

func TestCrusader253ShieldAttribution(t *testing.T) {
	t.Parallel()
	input := strings.Join([]string{
		`12/3 20:00:00.000  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,2.5.3,PROJECT_ID,5`,
		`12/3 20:00:01.000  SPELL_AURA_APPLIED,Player-1-00000001,"Priest-",0x514,0x0,Player-1-00000002,"Tank-",0x514,0x0,25218,"Power Word: Shield",0x2,BUFF`,
		`12/3 20:00:02.000  SWING_DAMAGE,Creature-0-1-0-0-21221-0000539E7C,"Enemy",0xa48,0x0,Player-1-00000002,"Tank-",0x514,0x0,0000000000000000,0000000000000000,0,0,0,0,0,-1,0,0,0,0.00,0.00,332,0.0000,0,200,200,-1,1,0,0,100,nil,nil,nil`,
	}, "\n")
	p, err := NewCrusader253(context.Background(), slog.Default(), strings.NewReader(input), crusaderShieldTestDB{}, crusaderShieldTestDB{}, nil)
	require.NoError(t, err)
	var absorbed int
	for {
		batch, err := p.Advance(context.Background())
		for _, msg := range batch {
			if m, ok := msg.(*messages.Absorbed); ok {
				absorbed++
				assert.Equal(t, uint64(0x0000000000000001), uint64(m.Caster))
				assert.Equal(t, uint64(0x0000000000000002), uint64(m.Target))
				assert.Equal(t, int32(100), m.Amount)
				require.NotNil(t, m.AbsorbSpell)
				assert.Equal(t, chrondbc.SpellID(25218), m.AbsorbSpell.ID)
				assert.True(t, m.IsSynthetic(), "shield ownership is estimated, not native evidence")
			}
		}
		if err == io.EOF {
			break
		}
		require.NoError(t, err)
	}
	assert.Equal(t, 1, absorbed, "native absorbed totals must gain shield-caster attribution")
}

// Crusader must share character identity with its 2.4.3 client without changing
// unconfigured HermesProxy or the other modern formats sharing the adapter.
func TestCrusader253PlayerIdentity(t *testing.T) {
	t.Parallel()
	crusader, err := NewCrusader253(context.Background(), slog.Default(), strings.NewReader(""), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
	require.NoError(t, err)
	hermes, err := NewHermesProxy(context.Background(), slog.Default(), strings.NewReader(""), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
	require.NoError(t, err)
	for _, tc := range []struct {
		raw, crusader, modern string
	}{
		{"Player-1-000007F5", "0x00000000000007F5", "0x00000001000007F5"},
		{"Player-42-FFFFFFFF", "0x00000000FFFFFFFF", "0x0000002AFFFFFFFF"},
		{"0x00000001000007F5", "0x00000000000007F5", "0x00000001000007F5"},
		{"0x00000000000007F5", "0x00000000000007F5", "0x00000000000007F5"},
		{"0000000000000000", "0x0000000000000000", "0x0000000000000000"},
	} {
		got, err := crusader.guids.normalize(tc.raw)
		require.NoError(t, err)
		assert.Equal(t, tc.crusader, got)
		got, err = hermes.guids.normalize(tc.raw)
		require.NoError(t, err)
		assert.Equal(t, tc.modern, got)
		got, err = newGUIDNormalizer().normalize(tc.raw)
		require.NoError(t, err)
		assert.Equal(t, tc.modern, got)
	}
	// Removing the server component must never silently alias two modern IDs.
	_, err = crusader.guids.normalize("Player-2-000007F5")
	require.ErrorContains(t, err, "conflicts")
	for _, raw := range []string{"Creature-0-1-0-0-21221-0000539E7C", "Pet-0-1-0-0-416-0000539E7C"} {
		want, err := hermes.guids.normalize(raw)
		require.NoError(t, err)
		got, err := crusader.guids.normalize(raw)
		require.NoError(t, err)
		assert.Equal(t, want, got, "world identities must not change")
	}
}

func TestCrusader253Companion(t *testing.T) {
	t.Parallel()
	for _, raw := range []string{"Player-1-000041AF", "0x00000001000041AF"} {
		t.Run(raw, func(t *testing.T) {
			t.Parallel()
			testCrusader253Companion(t, raw)
		})
	}
}

func testCrusader253Companion(t *testing.T, raw string) {
	t.Helper()
	const header = "0.3-tbc253-test4,Crusader-Storm TBC,enUS,2.5.3,42328,c176,1796322623,120"
	const failed = `12/3 20:35:15.948  SPELL_CAST_FAILED,Player-1-000041AF,"Berennock-",0x511,0x0,0000000000000000,nil,0x80000000,0x80000000,27215,"Immolate",0x4,`
	input := "12/3 20:18:05.361  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,2.5.3,PROJECT_ID,5\n" +
		failed + `"[2H:` + header + `][3P` + raw + `;IBerennock,WARLOCK,Gnome,3,70]"` + "\n"
	p, err := NewCrusader253(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
	require.NoError(t, err)
	clock, err := companion.ParseHeaderClock(header)
	require.NoError(t, err)
	// Production pre-scans the header so records before it use the same clock.
	p.SetRealmClockInfo(clock)
	var sawRealm, sawPlayer bool
	for {
		batch, err := p.Advance(context.Background())
		for _, msg := range batch {
			switch m := msg.(type) {
			case *messages.Realm:
				sawRealm = true
				assert.Equal(t, "Crusader-Storm TBC", m.RealmName)
				assert.Equal(t, "2.5.3", m.Version)
				assert.Equal(t, 42328, m.Build)
			case *messages.Combatant:
				sawPlayer = true
				assert.Equal(t, "Berennock", m.Name)
				require.NotNil(t, m.Level)
				assert.Equal(t, int32(70), *m.Level)
				assert.Equal(t, uint64(0x00000000000041AF), uint64(m.Guid))
			case *messages.UnparsedLine:
				t.Errorf("unparsed addon event: %+v", m)
			}
		}
		if err == io.EOF {
			break
		}
		require.NoError(t, err)
	}
	assert.True(t, sawRealm)
	assert.True(t, sawPlayer)
}
