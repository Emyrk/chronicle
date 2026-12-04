package parserv2

import (
	"context"
	"log/slog"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/ptr"
	"github.com/Gophercraft/core/i18n"
	"github.com/google/go-cmp/cmp"
	"github.com/google/go-cmp/cmp/cmpopts"
	"github.com/google/uuid"
	"github.com/rs/zerolog"
	slogzerolog "github.com/samber/slog-zerolog/v2"
	"github.com/stretchr/testify/require"
)

// testCase parses line and asserts result matches expected message
func testCase[T messages.Message](t *testing.T, wowDB gamedb.GameDB, line string, expected T) {
	t.Helper()
	testCaseWithDB(t, line, expected, wowDB)
}

// testCaseWithDB parses line with a GameDB and asserts result matches expected
func testCaseWithDB[T messages.Message](t *testing.T, line string, expected T, wowDB gamedb.GameDB) {
	t.Helper()
	ctx := context.Background()

	zerologLogger := zerolog.New(zerolog.ConsoleWriter{Out: os.Stderr})
	logger := slog.New(slogzerolog.Option{Level: slog.LevelDebug, Logger: &zerologLogger}.NewZerologHandler())

	p, err := New(context.Background(), logger, strings.NewReader(line), wowDB, nil)
	require.NoError(t, err)
	msgs, err := p.Advance(ctx)
	require.NoError(t, err)

	x := reflect.ValueOf(expected)
	if x.IsZero() || x.IsNil() {
		require.Len(t, msgs, 0, "expected no message, got %d", len(msgs))
		return
	}

	require.Len(t, msgs, 1, "expected single message, got %d", len(msgs))
	got, ok := msgs[0].(T)
	require.True(t, ok, "expected %T, got %T", expected, msgs[0])

	// Compare with cmp.Diff, ignoring:
	// - *chrondbc.Spell: spell data from DBC is large and not meaningful to compare
	// - unexported fields in MessageBase (activity map used for debugging)
	diff := cmp.Diff(expected, got,
		cmpopts.IgnoreTypes(&chrondbc.Spell{}),
		cmpopts.IgnoreUnexported(messages.MessageBase{}),
	)
	if diff != "" {
		t.Errorf("message mismatch (-expected +got):\n%s", diff)
	}
}

// Headers can recur when logging restarts. Each must replace the compatibility
// decision, including headers with missing or invalid version metadata.
func TestLegacyClassicAPIPositionOrder(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name    string
		addon   string
		classic string
		flip    bool
	}{
		{name: "affected report", addon: "1.1", classic: "1.24.1", flip: true},
		{name: "fixed addon", addon: "1.2", classic: "1.24.1"},
		{name: "older addon", addon: "0.38.4", classic: "1.24.0", flip: true},
		{name: "older ClassicAPI", addon: "1.1", classic: "1.19.3"},
		{name: "inclusive addon boundary", addon: "1.1.0", classic: "1.24.0", flip: true},
		{name: "newer addon patch", addon: "1.1.1", classic: "1.24.0"},
		{name: "last old ClassicAPI", addon: "1.1", classic: "1.23.99"},
		{name: "future ClassicAPI", addon: "1.1", classic: "2.0.0", flip: true},
		{name: "missing ClassicAPI", addon: "1.1"},
		{name: "affected before unknown ClassicAPI", addon: "1.1", classic: "1.24.1", flip: true},
		{name: "unknown ClassicAPI", addon: "1.1", classic: "unknown"},
		{name: "affected before unknown addon", addon: "1.1", classic: "1.24.1", flip: true},
		{name: "unknown addon", addon: "unknown", classic: "1.24.1"},
		{name: "missing addon", classic: "1.24.1"},
	}

	var lines []string
	for _, tc := range cases {
		lines = append(lines,
			"0|HEADER|0x0000000000019C30|Nordanaar|Blackwing Lair|"+tc.addon+"|2.2|||1.18.1|7272|Nov 24 2026|29.11.26 18:59:05|29.11.26 18:59:05|200|"+tc.classic+"|query",
			"1795978745606|UNIT_STATE|0x0000000000019C30|2345|3117|72|100|3|469|-1046.8|-7644.7|408.5",
		)
	}
	ctx := context.Background()
	parser, err := New(ctx, slog.Default(), strings.NewReader(strings.Join(lines, "\n")), &stubGameDB{}, nil)
	require.NoError(t, err)
	for _, tc := range cases {
		// Deliberately sequential: verify repeated headers reset parser state.
		_, err := parser.Advance(ctx)
		require.NoError(t, err, tc.name)
		parsed, err := parser.Advance(ctx)
		require.NoError(t, err, tc.name)
		require.Len(t, parsed, 2, tc.name)
		resources, ok := parsed[0].(*messages.UnitResources)
		require.True(t, ok, tc.name)
		require.Equal(t, int64(2345), resources.CurrentHealth, tc.name)
		require.Equal(t, int64(3117), resources.MaximumHealth, tc.name)
		position, ok := parsed[1].(*messages.UnitPosition)
		require.True(t, ok, tc.name)
		x, y := -1046.8, -7644.7
		if tc.flip {
			x, y = y, x
		}
		require.Equal(t, x, position.X, tc.name)
		require.Equal(t, y, position.Y, tc.name)
		require.Equal(t, ptr.Ref(408.5), position.Z, tc.name)
		require.Equal(t, int32(469), position.MapID, tc.name)
		require.Equal(t, guid.GUID(0x0000000000019C30), position.Unit, tc.name)
		require.Equal(t, time.UnixMilli(1795978745606), position.Date(), tc.name)
	}
}

func TestParserMessages(t *testing.T) {
	t.Parallel()

	wowDB := &stubGameDB{}

	t.Run("Death", func(t *testing.T) {
		t.Parallel()

		testCase(t, wowDB,
			"1771959313535|DEATH|0xF130002D9900DE15",
			&messages.Slain{
				MessageBase: messages.Base(time.UnixMilli(1771959313535)),
				Victim:      guid.GUID(0xF130002D9900DE15),
				Attribution: (*messages.Damage)(nil),
			})
	})

	t.Run("Header", func(t *testing.T) {
		t.Parallel()

		for _, tt := range []struct {
			name              string
			line              string
			classicAPIVersion string
		}{
			{
				name: "legacy",
				line: "0|HEADER|0x0000000000432A74|Nordanaar|Ragefire Chasm|0.5|1.5||1771083771|1.18.0|7234|Dec 19 2025|23.02.26 19:17:05|23.02.26 18:17:05|200",
			},
			{
				name:              "classic api and threat mode",
				line:              "0|HEADER|0x0000000000432A74|Nordanaar|Zul'Gurub|0.38.4|1.5|2.0||1.18.0|7234|Dec 19 2025|23.02.26 19:17:05|23.02.26 18:17:05|200|1.2.3|query",
				classicAPIVersion: "1.2.3",
			},
		} {
			t.Run(tt.name, func(t *testing.T) {
				t.Parallel()

				parser, err := New(context.Background(), slog.Default(), strings.NewReader(tt.line), wowDB, nil)
				require.NoError(t, err)
				parsed, err := parser.Advance(context.Background())
				require.NoError(t, err)
				require.Len(t, parsed, 2)

				realmMessage, ok := parsed[0].(*messages.Realm)
				require.True(t, ok)
				require.Equal(t, "Nordanaar", realmMessage.RealmName)

				versionsMessage, ok := parsed[1].(*messages.Versions)
				require.True(t, ok)
				if tt.classicAPIVersion == "" {
					require.NotContains(t, versionsMessage.Versions, "classicapi")
				} else {
					require.Equal(t, tt.classicAPIVersion, versionsMessage.Versions["classicapi"])
				}
			})
		}
	})

	t.Run("Hemorrhage", func(t *testing.T) {
		t.Parallel()

		testCaseWithDB(t,
			"1772303384280|AURA_CAST|16511|0x0000000000060A11|0xF130003E76015AED|6|87|0|1|15000|2",
			&messages.AuraCast{
				MessageBase:     messages.Base(time.UnixMilli(1772303384280)),
				Spell:           nil,
				Caster:          0x0000000000060A11,
				Target:          ptr.Ref(guid.GUID(0xF130003E76015AED)),
				Effect:          chrondbc.EffectApplyAura,
				Amplitude:       0,
				EffectAuraName:  87,
				DurationMS:      15000,
				AuraCapStatus:   2,
				EffectMiscValue: 1,
			},
			wowDB,
		)

		testCaseWithDB(t,
			"1771958131349|AURA_CAST|29166|0x0000000000356F4A|0x00000000005542BE|6|110|0|0|20000|0",
			&messages.AuraCast{
				MessageBase:    messages.Base(time.UnixMilli(1771958131349)),
				Caster:         0x0000000000356F4A,
				Target:         ptr.Ref(guid.GUID(0x00000000005542BE)),
				Effect:         chrondbc.EffectApplyAura,
				Amplitude:      0,
				EffectAuraName: 110,
				DurationMS:     20000,
				AuraCapStatus:  0,
			},
			wowDB,
		)
	})

	t.Run("SwingMiss", func(t *testing.T) {
		t.Parallel()

		testCase(t, wowDB,
			"1771564197000|SWING|0x000000000001C7AC|0xF130002C3800949C|194|2|1|1|0|0|0   ",
			&messages.Damage{
				MessageBase: messages.Base(time.UnixMilli(1771564197000)),
				SpellName:   ptr.Ref("Auto Attack"),
				Caster:      ptr.Ref(guid.GUID(0x000000000001C7AC)),
				Target:      guid.GUID(0xF130002C3800949C),
				Amount:      194, // subDamage adds to amount
				HitType:     types.HitTypeHit | types.HitTypeMainHand,
				School:      types.PhysicalSchool,
				Trailer:     nil,
			},
		)
	})

	t.Run("SwingCrit", func(t *testing.T) {
		t.Parallel()
		// SwingHitInfo=130 (HITINFO_AFFECTS_VICTIM | HITINFO_CRITICALHIT) + VictimState=1 = Crit
		testCase(t, wowDB,
			"1771542038|SWING|0xF130002C3600BE05|0x000000000001C80A|100|130|1|0|0|0|0",
			&messages.Damage{
				MessageBase: messages.Base(time.UnixMilli(1771542038)),
				SpellName:   ptr.Ref("Auto Attack"),
				Caster:      ptr.Ref(guid.GUID(0xF130002C3600BE05)),
				Target:      guid.GUID(0x000000000001C80A),
				Amount:      100,
				HitType:     types.HitTypeCrit | types.HitTypeMainHand,
				School:      types.PhysicalSchool,
				Trailer:     nil,
			},
		)
	})

	t.Run("UnitInfo", func(t *testing.T) {
		t.Parallel()

		// Format: timestamp|UNIT_INFO|guid|isPlayer|name|canCooperate|owner|buffs|level|challenges|maxHealth
		testCase(t, wowDB,
			"1771563953000|UNIT_INFO|0x000000000001C80A|1|Priests|1|||60||3117",
			&messages.Unit{
				MessageBase: messages.Base(time.UnixMilli(1771563953000)),
				Info: unitinfo.Info{
					Seen:         time.UnixMilli(1771563953000),
					Guid:         guid.GUID(0x000000000001C80A),
					IsPlayer:     true,
					Name:         "Priests",
					CanCooperate: true,
					Owner:        nil,
					MaxHealth:    3117,
					Buffs:        []unitinfo.Buff{},
					Level:        60,
					Challenges:   []string{},
				},
			},
		)
	})

	t.Run("UnitState", func(t *testing.T) {
		t.Parallel()

		const timestamp = int64(1771563953000)
		unit := guid.GUID(0x000000000001C80A)
		parser, err := New(
			context.Background(),
			slog.Default(),
			strings.NewReader("1771563953000|UNIT_STATE|0x000000000001C80A|2345|3117|72|100|3|309|12.5|34.75|8.25"),
			&stubGameDB{},
			nil,
		)
		require.NoError(t, err)

		parsed, err := parser.Advance(context.Background())
		require.NoError(t, err)
		require.Len(t, parsed, 2)
		require.Equal(t, &messages.UnitResources{
			MessageBase:   messages.Base(time.UnixMilli(timestamp)),
			Unit:          unit,
			CurrentHealth: 2345,
			MaximumHealth: 3117,
			PowerType:     types.ResourceEnergy,
			CurrentPower:  72,
			MaximumPower:  100,
		}, parsed[0])
		require.Equal(t, &messages.UnitPosition{
			MessageBase: messages.Base(time.UnixMilli(timestamp)),
			Unit:        unit,
			X:           12.5,
			Y:           34.75,
			Z:           ptr.Ref(8.25),
			MapID:       309,
		}, parsed[1])
		require.True(t, parser.SawUnitResources())
		require.True(t, parser.SawUnitPosition())
	})

	t.Run("UnitStateWithoutZ", func(t *testing.T) {
		t.Parallel()

		parser, err := New(
			context.Background(),
			slog.Default(),
			strings.NewReader("1771563953000|UNIT_STATE|0x000000000001C80A|2345|3117|72|100|3|309|12.5|34.75|"),
			&stubGameDB{},
			nil,
		)
		require.NoError(t, err)

		parsed, err := parser.Advance(context.Background())
		require.NoError(t, err)
		require.Len(t, parsed, 2)
		position, ok := parsed[1].(*messages.UnitPosition)
		require.True(t, ok)
		require.Nil(t, position.Z)
		require.False(t, position.HasFacing)
	})

	t.Run("UnitStateWithoutPosition", func(t *testing.T) {
		t.Parallel()

		parser, err := New(
			context.Background(),
			slog.Default(),
			strings.NewReader("1771563953000|UNIT_STATE|0x000000000001C80A|2345|3117|||||||"),
			&stubGameDB{},
			nil,
		)
		require.NoError(t, err)

		parsed, err := parser.Advance(context.Background())
		require.NoError(t, err)
		require.Len(t, parsed, 1)
		resources, ok := parsed[0].(*messages.UnitResources)
		require.True(t, ok)
		require.Equal(t, types.ResourceUnknown, resources.PowerType)
		require.True(t, parser.SawUnitResources())
		require.False(t, parser.SawUnitPosition())
	})

	t.Run("UnitStateRejectsMalformedPosition", func(t *testing.T) {
		t.Parallel()

		parser, err := New(
			context.Background(),
			slog.Default(),
			strings.NewReader("1771563953000|UNIT_STATE|0x000000000001C80A|2345|3117|72|100|3|309|north|34.75|8.25"),
			&stubGameDB{},
			nil,
		)
		require.NoError(t, err)

		_, err = parser.Advance(context.Background())
		require.ErrorContains(t, err, `unit state: parse x "north"`)
	})

	t.Run("UrsolEvents", func(t *testing.T) {
		t.Parallel()

		const timestamp = int64(1771563953000)
		ts := time.UnixMilli(timestamp)
		mob := guid.GUID(0xF130002D9900DE15)
		player := guid.GUID(0x000000000001C80A)

		t.Run("unit target", func(t *testing.T) {
			t.Parallel()
			testCase(t, wowDB,
				"1771563953000|UNIT_TARGET|0xF130002D9900DE15|0x000000000001C80A",
				&messages.UnitTarget{MessageBase: messages.Base(ts), Unit: mob, Target: ptr.Ref(player)},
			)
		})

		t.Run("unit target cleared", func(t *testing.T) {
			t.Parallel()
			testCase(t, wowDB,
				"1771563953000|UNIT_TARGET|0xF130002D9900DE15|",
				&messages.UnitTarget{MessageBase: messages.Base(ts), Unit: mob},
			)
		})

		t.Run("unit combat reset", func(t *testing.T) {
			t.Parallel()
			testCase(t, wowDB,
				"1771563953000|UNIT_COMBAT|0xF130002D9900DE15|0",
				&messages.UnitCombatState{MessageBase: messages.Base(ts), Unit: mob, InCombat: false},
			)
		})

		t.Run("raid mark", func(t *testing.T) {
			t.Parallel()
			testCase(t, wowDB,
				"1771563953000|RAID_MARK|0xF130002D9900DE15|8",
				&messages.RaidMark{MessageBase: messages.Base(ts), Unit: mob, Index: 8},
			)
		})

		t.Run("threat", func(t *testing.T) {
			t.Parallel()
			testCase(t, wowDB,
				"1771563953000|THREAT|0xF130002D9900DE15|Onyxia|self|Koniz:1:157:100:0;Mage:0:80:50.5:1;",
				&messages.Threat{
					MessageBase: messages.Base(ts),
					Mob:         ptr.Ref(mob),
					MobName:     "Onyxia",
					Source:      "self",
					Entries: []messages.ThreatEntry{
						{Player: "Koniz", Tank: true, Threat: 157, Percentage: 100},
						{Player: "Mage", Threat: 80, Percentage: 50.5, Melee: true},
					},
				},
			)
		})

		t.Run("relayed threat without guid", func(t *testing.T) {
			t.Parallel()
			testCase(t, wowDB,
				"1771563953000|THREAT||Onyxia|relay:Tank|Koniz:1:157:100:0",
				&messages.Threat{
					MessageBase: messages.Base(ts),
					MobName:     "Onyxia",
					Source:      "relay:Tank",
					Entries:     []messages.ThreatEntry{{Player: "Koniz", Tank: true, Threat: 157, Percentage: 100}},
				},
			)
		})

		t.Run("threat tank", func(t *testing.T) {
			t.Parallel()
			testCase(t, wowDB,
				"1771563953000|THREAT_TANK|self|Onyxia:123456:Koniz:100;",
				&messages.ThreatTank{
					MessageBase: messages.Base(ts),
					Source:      "self",
					Entries: []messages.ThreatTankEntry{{
						Creature:   "Onyxia",
						ServerGUID: "123456",
						NextPlayer: "Koniz",
						Percentage: 100,
					}},
				},
			)
		})
	})

	t.Run("UrsolEventsRejectMalformedFields", func(t *testing.T) {
		t.Parallel()

		for _, tt := range []struct {
			name string
			line string
			err  string
		}{
			{name: "combat state", line: "1771563953000|UNIT_COMBAT|0xF130002D9900DE15|2", err: "invalid combat state"},
			{name: "raid mark", line: "1771563953000|RAID_MARK|0xF130002D9900DE15|9", err: "invalid index"},
			{name: "threat arity", line: "1771563953000|THREAT|0xF130002D9900DE15|Onyxia|self|Koniz:1:157", err: "expected 5 fields"},
			{name: "threat flag", line: "1771563953000|THREAT|0xF130002D9900DE15|Onyxia|self|Koniz:yes:157:100:0", err: "invalid tank flag"},
			{name: "threat number", line: "1771563953000|THREAT|0xF130002D9900DE15|Onyxia|self|Koniz:1:many:100:0", err: "parse threat"},
			{name: "threat tank arity", line: "1771563953000|THREAT_TANK|self|Onyxia:123456", err: "expected 4 fields"},
		} {
			t.Run(tt.name, func(t *testing.T) {
				t.Parallel()
				parser, err := New(context.Background(), slog.Default(), strings.NewReader(tt.line), wowDB, nil)
				require.NoError(t, err)
				_, err = parser.Advance(context.Background())
				require.ErrorContains(t, err, tt.err)
			})
		}
	})

	t.Run("ZoneInfoEmptyInstanceID", func(t *testing.T) {
		t.Parallel()

		testCase(t, wowDB,
			"1778208220441|ZONE_INFO|Tower of Karazhan||1|raid|0",
			&messages.Zone{
				MessageBase: messages.Base(time.UnixMilli(1778208220441)),
				Zone: zone.Zone{
					Seen:         time.UnixMilli(1778208220441),
					Name:         "tower of karazhan",
					InstanceID:   0,
					Ghost:        false,
					InstanceType: "raid",
					IsInstance:   true,
				},
			},
		)
	})

	t.Run("ZoneInfoMapID", func(t *testing.T) {
		t.Parallel()

		testCase(t, wowDB,
			"1778208220441|ZONE_INFO|Zul'Gurub||1|raid|0|309",
			&messages.Zone{
				MessageBase: messages.Base(time.UnixMilli(1778208220441)),
				Zone: zone.Zone{
					Seen:         time.UnixMilli(1778208220441),
					Name:         "zul'gurub",
					MapID:        309,
					InstanceID:   0,
					Ghost:        false,
					InstanceType: "raid",
					IsInstance:   true,
				},
			},
		)
	})

	t.Run("Spell Go", func(t *testing.T) {
		t.Parallel()

		testCase(t, wowDB,
			"1771770885937|SPELL_GO|0|15237|0x000000000001C80A|0x0000000000000000|256|0|1",
			&messages.SpellGo{
				MessageBase:      messages.Base(time.UnixMilli(1771770885937)),
				ItemID:           nil, // 0 means no item
				SpellData:        nil, // ignored in comparison
				Caster:           guid.GUID(0x000000000001C80A),
				Target:           nil, // 0x0000000000000000 means no target
				Flags:            types.CastFlags(256),
				NumTargetsHit:    0,
				NumTargetsMissed: 1,
				CorpseOwner:      nil,
			},
		)
	})

	t.Run("Spell Fail", func(t *testing.T) {
		t.Parallel()

		testCase(t, wowDB,
			"1771770885937|SPELL_FAIL|0x000000000001C80A|15237",
			&messages.SpellFail{
				MessageBase:    messages.Base(time.UnixMilli(1771770885937)),
				SpellData:      nil, // ignored in comparison
				Caster:         guid.GUID(0x000000000001C80A),
				FailedByServer: true,
			},
		)

		testCase(t, wowDB,
			"1771770885937|SPELL_FAIL|0x000000000001C80A|15237|true",
			&messages.SpellFail{
				MessageBase:    messages.Base(time.UnixMilli(1771770885937)),
				SpellData:      nil, // ignored in comparison
				Caster:         guid.GUID(0x000000000001C80A),
				FailedByServer: true,
			},
		)

		testCase(t, wowDB,
			"1771770885937|SPELL_FAIL|0x000000000001C80A|15237|false|97",
			&messages.SpellFail{
				MessageBase:    messages.Base(time.UnixMilli(1771770885937)),
				SpellData:      nil, // ignored in comparison
				Caster:         guid.GUID(0x000000000001C80A),
				FailedByServer: false,
			},
		)
		testCase[*messages.SpellFail](t, wowDB,
			"1771770885937|SPELL_FAIL|15237|false|35",
			nil,
		)
	})

	t.Run("Loot", func(t *testing.T) {
		testCase(t, wowDB,
			"1775358110340|LOOT|Cielcin||cffffffff|Hitem:61760:0:0:0|h[Burnt Copy of \"Vorgendor\"]|h|r\n",
			&messages.Loot{
				MessageBase:  messages.Base(time.UnixMilli(1775358110340)),
				PlayerName:   "Cielcin",
				ItemName:     `Burnt Copy of "Vorgendor"`,
				ItemID:       61760,
				ItemSuffixID: 0,
				Quantity:     1,
			},
		)

		testCase(t, wowDB,
			"1775355374273|LOOT|Defen||cffffffff|Hitem:14047:0:0:0|h[Runecloth]|h|rx3",
			&messages.Loot{
				MessageBase:  messages.Base(time.UnixMilli(1775355374273)),
				PlayerName:   "Defen",
				ItemName:     `Runecloth`,
				ItemID:       14047,
				ItemSuffixID: 0,
				Quantity:     3,
			})

		testCase(t, wowDB,
			"1775356811498|LOOT_TRADE|Jimmythehand trades item Bloodfang Spaulders to Eithinis.",
			&messages.LootTrade{
				MessageBase:    messages.Base(time.UnixMilli(1775356811498)),
				FromPlayerName: "Jimmythehand",
				ToPlayerName:   "Eithinis",
				ItemName:       "Bloodfang Spaulders",
			})
	})

	//t.Run("MissPeriodicAoE", func(t *testing.T) {
	//	t.Parallel()
	//
	//	testCase(t, wowDB,
	//		"1775497576300|MISS|0xF1300030B40BA62E|0x00000000005DCB3F|22275|2",
	//		&messages.Damage{
	//			MessageBase:     messages.Base(time.UnixMilli(1775497574472)),
	//			SpellName:       ptr.Ref("Flamestrike"),
	//			Caster:          ptr.Ref(guid.GUID(0xF140095BCD00000F)),
	//			Target:          0xF1300030B40BA62E,
	//			HitType:         0,
	//			Amount:          0,
	//			School:          0,
	//			Trailer:         nil,
	//			EnvironmentType: nil,
	//		})
	//})

	// 1775497574472|SPELL_DMG|0xF140095BCD00000F|0xF1300030B40BA62E|22275|69|0,0,0|0|2|2,27,0,3

	t.Run("SpellDmgPartialResist", func(t *testing.T) {
		t.Parallel()
		t.Skip("spell name")

		// 1083 damage dealt, 1082 resisted → ~50% resist
		// Format: ts|SPELL_DMG|target|caster|spellID|amount|blocked,absorbed,resisted|hitInfo|school|effects
		testCase(t, wowDB,
			"1778212906931|SPELL_DMG|0x0000000000099515|0xF13000F1FF276A34|51099|1083|0,0,1082|0|6|2,0,0,0",
			&messages.Damage{
				MessageBase: messages.Base(time.UnixMilli(1778212906931)),
				SpellName:   ptr.Ref("Arcane Bomb"),
				SpellData:   nil, // ignored (compared via cmpopts)
				Caster:      ptr.Ref(guid.GUID(0xF13000F1FF276A34)),
				Target:      guid.GUID(0x0000000000099515),
				HitType:     types.HitTypeHit,
				Amount:      1083,
				School:      types.ArcaneSchool, // school=6 → Arcane
				Trailer: types.Trailer{
					{Amount: ptr.Ref(uint32(1082)), HitType: types.HitTypePartialResist},
				},
			},
		)
	})

	t.Run("ManaBurn", func(t *testing.T) {
		t.Parallel()

		// Mana Burn (SPELL_EFFECT_POWER_BURN, effect 62) drains the target's
		// mana and deals 0.5 damage per mana drained (EffectAmplitude). The
		// server never logs the mana drained, so the parser synthesizes a
		// ResourceChange from the pre-mitigation damage. Here the damage was
		// fully absorbed by a shield (458 absorbed, 0 dealt) — 458 / 0.5 =
		// 916 mana was still burned.
		//
		// Uses a stub GameDB instead of the real Spell.dbc so the test works
		// regardless of build tags (the azerothcore DBC has different spell
		// data for this ID).
		ctx := context.Background()
		zerologLogger := zerolog.New(zerolog.ConsoleWriter{Out: os.Stderr})
		logger := slog.New(slogzerolog.Option{Level: slog.LevelDebug, Logger: &zerologLogger}.NewZerologHandler())

		manaBurnSpell := manaBurnSpell()
		db := &stubGameDB{spells: map[chrondbc.SpellID]*chrondbc.Spell{
			10876: manaBurnSpell,
		}}

		p, err := New(ctx, logger,
			strings.NewReader("1784050453916|SPELL_DMG|0xF130006287017F8B|0x000000000001D795|10876|0|458,0,0|0|5|62,0,0,0"),
			db, nil)
		require.NoError(t, err)
		msgs, err := p.Advance(ctx)
		require.NoError(t, err)
		require.Len(t, msgs, 2, "expected Damage + synthetic ResourceChange")

		dmg, ok := msgs[0].(*messages.Damage)
		require.True(t, ok, "expected *messages.Damage, got %T", msgs[0])
		require.Equal(t, int32(0), dmg.Amount)
		require.Equal(t, types.Trailer{
			{Amount: ptr.Ref(uint32(458)), HitType: types.HitTypePartialAbsorb},
		}, dmg.Trailer)

		rc, ok := msgs[1].(*messages.ResourceChange)
		require.True(t, ok, "expected *messages.ResourceChange, got %T", msgs[1])
		require.True(t, rc.IsSynthetic())
		require.Equal(t, guid.GUID(0xF130006287017F8B), rc.Target)
		require.Equal(t, ptr.Ref(guid.GUID(0x000000000001D795)), rc.Caster)
		require.Equal(t, int32(916), rc.Amount)
		require.Equal(t, types.ResourceMana, rc.Resource)
		require.Equal(t, types.ChangeDirectionLoss, rc.Direction)
		require.Equal(t, ptr.Ref("Mana Burn"), rc.SpellName)
	})

	// Add more test cases:
	// t.Run("Heal", func(t *testing.T) {
	// 	t.Parallel()
	// 	testCaseWithDB(t,
	// 		"1771542037|HEAL|0x000000000001C80A|0x000000000001C80A|27805|507|0|0",
	// 		&messages.Heal{...},
	// 		wowDB,
	// 	)
	// })
}

func TestParseRaidGroupLegacy(t *testing.T) {
	t.Parallel()

	fields := make([]string, messages.RaidGroupCount*messages.RaidGroupSize)
	fields[0] = "B"
	fields[4] = "C"
	fields[5] = "D"
	fields[39] = "60000000008DCCC"
	line := "1778208220441|RG|" + strings.Join(fields, ",")

	ctx := context.Background()
	p, err := New(ctx, slog.Default(), strings.NewReader(line), &stubGameDB{}, nil)
	require.NoError(t, err)

	msgs, err := p.Advance(ctx)
	require.NoError(t, err)
	require.Len(t, msgs, 1)

	raidGroup, ok := msgs[0].(*messages.RaidGroup)
	require.True(t, ok)
	require.Equal(t, time.UnixMilli(1778208220441), raidGroup.Date())
	require.Equal(t, guid.GUID(0xB), raidGroup.Groups[0][0])
	require.Equal(t, guid.GUID(0xC), raidGroup.Groups[0][4])
	require.Equal(t, guid.GUID(0xD), raidGroup.Groups[1][0])
	require.Equal(t, guid.GUID(0x060000000008DCCC), raidGroup.Groups[7][4])
	require.Equal(t, []guid.GUID{0xB, 0xC, 0xD, 0x060000000008DCCC}, raidGroup.Affects())
	require.True(t, p.SawRaidGroup())
}

func TestParseRaidComposition(t *testing.T) {
	t.Parallel()

	const line = "1778208220441|RAID_COMPOSITION|RAID_ROSTER_UPDATE|4|0x000000000000000B,1,1,2;0x000000000000000C,2,3,0;0x000000000000000D,5,1,0;0x060000000008DCCC,6,2,1"
	ctx := context.Background()
	p, err := New(ctx, slog.Default(), strings.NewReader(line), &stubGameDB{}, nil)
	require.NoError(t, err)

	msgs, err := p.Advance(ctx)
	require.NoError(t, err)
	require.Len(t, msgs, 1)

	raidGroup, ok := msgs[0].(*messages.RaidGroup)
	require.True(t, ok)
	require.Equal(t, guid.GUID(0xB), raidGroup.Groups[0][0])
	require.Equal(t, guid.GUID(0xD), raidGroup.Groups[0][1])
	require.Equal(t, guid.GUID(0x060000000008DCCC), raidGroup.Groups[1][0])
	require.Equal(t, guid.GUID(0xC), raidGroup.Groups[2][0])
	require.Equal(t, []guid.GUID{0xB, 0xD, 0x060000000008DCCC, 0xC}, raidGroup.Affects())
	require.True(t, p.SawRaidGroup())
}

func TestParseRaidCompositionDisband(t *testing.T) {
	t.Parallel()

	const line = "1778208220441|RAID_COMPOSITION|PARTY_MEMBERS_CHANGED|0|"
	ctx := context.Background()
	p, err := New(ctx, slog.Default(), strings.NewReader(line), &stubGameDB{}, nil)
	require.NoError(t, err)

	msgs, err := p.Advance(ctx)
	require.NoError(t, err)
	require.Len(t, msgs, 1)
	require.Empty(t, msgs[0].(*messages.RaidGroup).Affects())
	require.True(t, p.SawRaidGroup())
}

func TestParseRaidGroupRejectsMalformedPayloads(t *testing.T) {
	t.Parallel()

	validFields := make([]string, messages.RaidGroupCount*messages.RaidGroupSize)
	validFields[0] = "B"

	tests := []string{
		strings.Join(validFields[:len(validFields)-1], ","),
		strings.Join(append([]string{"not-a-guid"}, validFields[1:]...), ","),
		strings.Join(append([]string{"0"}, validFields[1:]...), ","),
	}
	for _, payload := range tests {
		p := &Parser{}
		_, err := p.raidGroup(context.Background(), time.UnixMilli(1778208220441), &Matched{parts: []string{payload}})
		require.Error(t, err, payload)
		require.False(t, p.SawRaidGroup())
	}
}

func TestParseRaidCompositionRejectsMalformedPayloads(t *testing.T) {
	t.Parallel()

	tests := [][]string{
		{"RAID_ROSTER_UPDATE", "41", ""},
		{"RAID_ROSTER_UPDATE", "2", "0x000000000000000B,1,1,2"},
		{"RAID_ROSTER_UPDATE", "1", "not-a-guid,1,1,2"},
		{"RAID_ROSTER_UPDATE", "1", "0x000000000000000B,0,1,2"},
		{"RAID_ROSTER_UPDATE", "1", "0x000000000000000B,41,1,2"},
		{"RAID_ROSTER_UPDATE", "1", "0x000000000000000B,1,0,2"},
		{"RAID_ROSTER_UPDATE", "1", "0x000000000000000B,1,9,2"},
		{"RAID_ROSTER_UPDATE", "1", "0x000000000000000B,1,1,3"},
		{"RAID_ROSTER_UPDATE", "2", "0x000000000000000B,1,1,2;0x000000000000000C,1,1,0"},
		{"RAID_ROSTER_UPDATE", "2", "0x000000000000000B,2,1,2;0x000000000000000C,1,1,0"},
		{"RAID_ROSTER_UPDATE", "6", "0x0000000000000001,1,1,0;0x0000000000000002,2,1,0;0x0000000000000003,3,1,0;0x0000000000000004,4,1,0;0x0000000000000005,5,1,0;0x0000000000000006,6,1,0"},
	}
	for _, parts := range tests {
		p := &Parser{}
		_, err := p.raidComposition(context.Background(), time.UnixMilli(1778208220441), &Matched{parts: parts})
		require.Error(t, err, parts)
		require.False(t, p.SawRaidGroup())
	}
}

func TestJudgementOfLightCreditsTarget(t *testing.T) {
	t.Parallel()

	const spellID chrondbc.SpellID = 20343
	db := &stubGameDB{spells: map[chrondbc.SpellID]*chrondbc.Spell{
		spellID: {
			ID:        spellID,
			Name_lang: i18n.Text{i18n.English: "Localized spell name"},
		},
	}}
	line := `1771542037|HEAL|0x0000000000000002|0x0000000000000001|20343|61|0|0`

	ctx := context.Background()
	p, err := New(ctx, slog.Default(), strings.NewReader(line), db, nil)
	require.NoError(t, err)

	msgs, err := p.Advance(ctx)
	require.NoError(t, err)
	require.Len(t, msgs, 1)

	heal, ok := msgs[0].(*messages.Heal)
	require.True(t, ok)
	require.Equal(t, guid.GUID(0x0000000000000002), heal.Target)
	require.Equal(t, heal.Target, heal.Caster)
}

func TestCanonicalTalentTabsReordersLocalizedDruidTrees(t *testing.T) {
	t.Parallel()

	input := [3]messages.CombatantTalentTab{
		{TabName: "야성", TalentCount: 18, RankDigits: "503030213232021521"},
		{TabName: "복원", TalentCount: 16, RankDigits: "0500000000000000"},
		{TabName: "조화", TalentCount: 20, RankDigits: "01400032010000000000"},
	}
	treeData := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{
		11: {Tabs: []talents.TalentTabData{
			{Name: "Restoration", OrderIndex: 2, Talents: make([]talents.TalentEntry, 16)},
			{Name: "Balance", OrderIndex: 0, Talents: make([]talents.TalentEntry, 20)},
			{Name: "Feral Combat", OrderIndex: 1, Talents: make([]talents.TalentEntry, 18)},
		}},
	}}

	got := canonicalTalentTabs(input, treeData)
	require.Equal(t, [3]messages.CombatantTalentTab{
		{TabName: "Balance", TalentCount: 20, RankDigits: "01400032010000000000"},
		{TabName: "Feral Combat", TalentCount: 18, RankDigits: "503030213232021521"},
		{TabName: "Restoration", TalentCount: 16, RankDigits: "0500000000000000"},
	}, got)
}

func TestCanonicalCombatantTalentsReordersUnnamedDruidTrees(t *testing.T) {
	t.Parallel()

	input := &combatant.Talents{
		Summary: [3]uint8{35, 5, 11},
		Trees: [3][]uint8{
			make([]uint8, 18),
			make([]uint8, 16),
			make([]uint8, 20),
		},
	}
	treeData := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{
		11: {Tabs: []talents.TalentTabData{
			{Name: "Restoration", OrderIndex: 2, Talents: make([]talents.TalentEntry, 16)},
			{Name: "Balance", OrderIndex: 0, Talents: make([]talents.TalentEntry, 20)},
			{Name: "Feral Combat", OrderIndex: 1, Talents: make([]talents.TalentEntry, 18)},
		}},
	}}

	got := canonicalCombatantTalents(input, types.HeroClassesDRUID, treeData)
	require.Equal(t, [3]uint8{11, 35, 5}, got.Summary)
	require.Equal(t, [3]string{"Balance", "Feral Combat", "Restoration"}, got.TabNames)
	require.Len(t, got.Trees[0], 20)
	require.Len(t, got.Trees[1], 18)
	require.Len(t, got.Trees[2], 16)
}

func TestCanonicalTalentTabsLeavesAmbiguousSizesUnchanged(t *testing.T) {
	t.Parallel()

	input := [3]messages.CombatantTalentTab{
		{TabName: "로컬1", TalentCount: 17, RankDigits: strings.Repeat("0", 17)},
		{TabName: "로컬2", TalentCount: 16, RankDigits: strings.Repeat("0", 16)},
		{TabName: "로컬3", TalentCount: 16, RankDigits: strings.Repeat("0", 16)},
	}
	treeData := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{
		2: {Tabs: []talents.TalentTabData{
			{Name: "Holy", OrderIndex: 0, Talents: make([]talents.TalentEntry, 17)},
			{Name: "Protection", OrderIndex: 1, Talents: make([]talents.TalentEntry, 16)},
			{Name: "Retribution", OrderIndex: 2, Talents: make([]talents.TalentEntry, 16)},
		}},
	}}

	require.Equal(t, input, canonicalTalentTabs(input, treeData))
}

func TestAuraCastCorrelation(t *testing.T) {
	t.Parallel()

	spell := &chrondbc.Spell{ID: 6077}
	spell.Name_lang = i18n.Text{i18n.English: "Power Word: Fortitude"}
	db := &stubGameDB{spells: map[chrondbc.SpellID]*chrondbc.Spell{spell.ID: spell}}
	input := strings.Join([]string{
		"1771872293684|AURA_CAST|6077|0x00000000005DBA66|0x00000000005542BE|6|8|3000|0|15000|0",
		"1771872293687|BUFF_ADD|0x00000000005542BE|1|6077|1|60|0|0",
	}, "\n")

	parser, err := New(context.Background(), slog.Default(), strings.NewReader(input), db, nil)
	require.NoError(t, err)

	castMessages, err := parser.Advance(context.Background())
	require.NoError(t, err)
	require.Len(t, castMessages, 1)
	_, ok := castMessages[0].(*messages.AuraCast)
	require.True(t, ok)

	auraMessages, err := parser.Advance(context.Background())
	require.NoError(t, err)
	require.Len(t, auraMessages, 1)
	aura, ok := auraMessages[0].(*messages.Aura)
	require.True(t, ok)
	require.NotNil(t, aura.Source)
	require.Equal(t, guid.GUID(0x00000000005DBA66), *aura.Source)
	require.Equal(t, messages.AuraTransitionApplied, aura.Transition)
}

// stubGameDB is a minimal gamedb.GameDB for tests that need specific spell data
// without loading a real Spell.dbc (which varies by build tag / server).
type stubGameDB struct {
	spells map[chrondbc.SpellID]*chrondbc.Spell
}

func (s *stubGameDB) Spell(_ context.Context, id chrondbc.SpellID) (*chrondbc.Spell, error) {
	if sp, ok := s.spells[id]; ok {
		return sp, nil
	}
	return nil, chrondbc.SpellNotFound(id)
}

func (s *stubGameDB) SpellsByName(context.Context, string) ([]*chrondbc.Spell, error) {
	return nil, nil
}

func (s *stubGameDB) ResolveGear(_ []combatant.GearItem) {}

func (s *stubGameDB) Creature(int32) (*database.WorldCreatureTemplate, bool) {
	return nil, false
}

func (s *stubGameDB) TalentTrees(context.Context, uuid.UUID) (*talents.TalentTreeData, error) {
	return nil, nil
}

func (s *stubGameDB) ExtraAttackSpell(context.Context, int32) (chrondbc.ExtraAttackSpell, bool) {
	return chrondbc.ExtraAttackSpell{}, false
}

func (s *stubGameDB) DurationModifiers(context.Context) (*chrondbc.DurationModifierSet, error) {
	return &chrondbc.DurationModifierSet{}, nil
}

func (s *stubGameDB) PeriodicSpells(context.Context) (map[int32]chrondbc.PeriodicSpell, error) {
	return nil, nil
}

func TestPowerBurnResourceChangeUsesDefaultDifficultyEffect(t *testing.T) {
	t.Parallel()

	spell := &chrondbc.Spell{
		Effects: []chrondbc.SpellEffect{
			{
				DifficultyID:    198,
				EffectIndex:     0,
				Effect:          chrondbc.EffectPowerBurn,
				EffectAmplitude: 2,
				EffectMiscValue: []int32{3},
			},
			{
				DifficultyID:    0,
				EffectIndex:     0,
				Effect:          chrondbc.EffectPowerBurn,
				EffectAmplitude: 1,
				EffectMiscValue: []int32{0, 3},
			},
		},
	}

	msg := powerBurnResourceChange(
		time.UnixMilli(1000),
		spell,
		guid.GUID(1),
		guid.GUID(2),
		100,
		[]int32{0, 0, 0},
		[]int32{int32(chrondbc.EffectPowerBurn), 0, 0, 0},
		false,
	)

	change, ok := msg.(*messages.ResourceChange)
	require.True(t, ok)
	require.Equal(t, types.ResourceMana, change.Resource)
	require.Equal(t, int32(100), change.Amount)
	require.Len(t, spell.Effects, 2, "synthesis must preserve canonical effect rows")
}

// manaBurnSpell returns a hand-crafted Mana Burn Rank 5 (ID 10876) with the
// fields required by powerBurnResourceChange: EffectPowerBurn in effect slot 0,
// EffectAmplitude 0.5, and EffectMiscValue 0 (mana).
func manaBurnSpell() *chrondbc.Spell {
	sp := &chrondbc.Spell{
		ID: 10876,
	}
	sp.Name_lang = i18n.Text{i18n.English: "Mana Burn"}
	sp.Effects = []chrondbc.SpellEffect{
		{EffectIndex: 0, Effect: chrondbc.EffectPowerBurn, EffectAmplitude: 0.5, EffectMiscValue: []int32{0}}, // mana
		{EffectIndex: 1},
		{EffectIndex: 2},
	}
	return sp
}
