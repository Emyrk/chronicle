package chronicle

import (
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestScanCompanionHeaderClock(t *testing.T) {
	t.Parallel()

	data := []byte(`5/23 17:00:00.250  SPELL_CAST_FAILED,0x000000000008DCCC,"Rhyd",0x10511,0x0000000000000000,nil,0x80000000,26992,"Thorns",0x8,"[2H:0.1,Icecrown,enUS,3.3.5a,12340,0d31,1716508800,-420]"`)
	clock := scanCompanionHeaderClock(data)
	require.NotNil(t, clock)
	assert.Equal(t, time.Date(2024, 5, 23, 17, 0, 0, 0, time.UTC), clock.LocalTime)
	assert.Equal(t, time.Date(2024, 5, 24, 0, 0, 0, 0, time.UTC), clock.UTCTime)
	assert.Equal(t, 7*time.Hour, clock.Offset)
}

func TestScanCompanionHeaderClockSkipsLegacyAndMalformedHeaders(t *testing.T) {
	t.Parallel()

	data := []byte("5/23 17:00:00.000  EVENT,\"[1H:0.1,Icecrown,enUS,3.3.5a,12340,old1]\"\n" +
		"5/23 17:00:01.000  EVENT,\"[2H:0.1,Icecrown,enUS,3.3.5a,12340,bad1,not-an-epoch,-420]\"")
	assert.Nil(t, scanCompanionHeaderClock(data))
}

func TestResolveRealmByNamePrefersExplicitRealmID(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitMedium)

	store, _ := dbtestutil.NewDB(t)
	db := authz.NewDatabaseOnly(slog.Default(), store)

	serverID := uuid.New()
	_, err := db.InsertWoWServer(ctx, database.InsertWoWServerParams{
		ID:   serverID,
		Name: "Example Server",
	})
	require.NoError(t, err)

	original, err := db.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{
		ID:       uuid.New(),
		ServerID: serverID,
		Name:     "Example",
	})
	require.NoError(t, err)
	mirror, err := db.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{
		ID:       uuid.New(),
		ServerID: serverID,
		Name:     "Example - Serverside",
	})
	require.NoError(t, err)

	resolved := resolveRealmByName(ctx, db, original.Name, mirror.ID)
	assert.Equal(t, mirror.ID, resolved.ID)
	assert.Equal(t, mirror.Name, resolved.Name)

	resolved = resolveRealmByName(ctx, db, original.Name, uuid.Nil)
	assert.Equal(t, original.ID, resolved.ID)
	assert.Equal(t, original.Name, resolved.Name)
}

func TestResolveRealmByAlias(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitMedium)

	store, _ := dbtestutil.NewDB(t)
	db := authz.NewDatabaseOnly(slog.Default(), store)

	serverID := uuid.New()
	_, err := db.InsertWoWServer(ctx, database.InsertWoWServerParams{
		ID:   serverID,
		Name: "Localized Realm Server",
	})
	require.NoError(t, err)

	canonical, err := db.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{
		ID:       uuid.New(),
		ServerID: serverID,
		Name:     "Normal-US",
		Aliases:  []string{"普通-US"},
	})
	require.NoError(t, err)

	resolved := resolveRealmByName(ctx, db, "普通-us", uuid.Nil)
	assert.Equal(t, canonical.ID, resolved.ID)
	assert.Equal(t, canonical.Name, resolved.Name)

	_, err = db.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{
		ID:       uuid.New(),
		ServerID: serverID,
		Name:     "普通-US",
	})
	require.Error(t, err)
	assert.True(t, database.IsUniqueViolation(err))
}

func TestNormalizeRealmNameForFlavor(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name     string
		flavor   database.WoWFlavor
		realm    string
		expected string
	}{
		{name: "forever single digit", flavor: database.WoWFlavor{database.FlavorWoWForever}, realm: "ClassicBetaPvE2", expected: "ClassicBetaPvE"},
		{name: "forever multiple digits", flavor: database.WoWFlavor{database.FlavorWoWForever}, realm: "Realm27", expected: "Realm"},
		{name: "forever no digits", flavor: database.WoWFlavor{database.FlavorWoWForever}, realm: "Nightslayer-US", expected: "Nightslayer-US"},
		{name: "other flavor", flavor: database.WoWFlavor{database.FlavorVanilla}, realm: "Realm27", expected: "Realm27"},
		{name: "no flavor", realm: "Realm27", expected: "Realm27"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			assert.Equal(t, tc.expected, normalizeRealmNameForFlavor(tc.flavor, tc.realm))
		})
	}
}

func TestScanRealmName(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name      string
		logFormat database.LogFormat
		flavor    database.WoWFlavor
		input     string
		expected  string
	}{
		// ── V1 SuperWoW ──────────────────────────────────────────────
		{
			name:      "v1/realm_info_with_timestamp",
			logFormat: database.LogFormat112aSuperwowAddon,
			input:     "2/11 12:30:48.404  REALM_INFO: 11.02.26 12:30:48&1.18.0&7234&Dec 19 2025&Nordanaar",
			expected:  "Nordanaar",
		},
		{
			name:      "v1/realm_info_no_timestamp",
			logFormat: database.LogFormat112aSuperwowAddon,
			input:     "REALM_INFO: 21.01.26 22:30:49&1.18.0&7234&Dec 19 2025&Ambershire",
			expected:  "Ambershire",
		},
		{
			name:      "v1/realm_info_after_other_lines",
			logFormat: database.LogFormat112aSuperwowAddon,
			input: `2/11 12:30:47.000  COMBAT_LOG_VERSION something
2/11 12:30:48.404  REALM_INFO: 11.02.26 12:30:48&1.18.0&7234&Dec 19 2025&Nordanaar`,
			expected: "Nordanaar",
		},
		{
			name:      "v1/no_realm_info",
			logFormat: database.LogFormat112aSuperwowAddon,
			input:     "2/11 12:30:48.404  SWING_DAMAGE some combat data",
			expected:  "",
		},

		// ── V2 CC Addon ──────────────────────────────────────────────
		{
			name:      "v2/header_line",
			logFormat: database.LogFormat112aCcAddon,
			input:     "0|HEADER|0x00000000005DBA66|Nordanaar|Caverns of Time|0.5|1.5||1771083771|1.18.0|7234|Dec 19 2025|24.02.26 23:29:11|24.02.26 21:29:11|40",
			expected:  "Nordanaar",
		},
		{
			name:      "v2/header_after_other_lines",
			logFormat: database.LogFormat112aCcAddon,
			input: `1234|SOME_EVENT|data
0|HEADER|0x0000000000432A74|Turtle Bay|Ragefire Chasm|0.5|1.5||1771083771|1.18.0|7234|Dec 19 2025|23.02.26 19:17:05|23.02.26 18:17:05|200`,
			expected: "Turtle Bay",
		},
		{
			name:      "v2/no_header",
			logFormat: database.LogFormat112aCcAddon,
			input:     "1234|DAMAGE|data|more",
			expected:  "",
		},

		// ── TBC companion ────────────────────────────────────────────
		{
			name:      "tbc/companion_header",
			logFormat: database.LogFormat243CcAddon,
			input:     `5/20 15:52:10.073  SPELL_CAST_FAILED,0x000000000008DCCC,"Rhyd",0x10511,0x0000000000000000,nil,0x80000000,26992,"Thorns",0x8,"[1Z:Karazhan,raid,1,10 Player,10,0,0,0,0,Deadwind Pass][2H:0.1,Netherwing,enUS,2.4.3,8606,0d31]"`,
			expected:  "Netherwing",
		},

		// ── WoTLK companion ──────────────────────────────────────────
		{
			name:      "wotlk/companion_header",
			logFormat: database.LogFormat335aCcAddon,
			input:     `5/20 15:52:10.073  SPELL_CAST_FAILED,0x000000000008DCCC,"Rhyd",0x10511,0x0000000000000000,nil,0x80000000,26992,"Thorns",0x8,"[1Z:Hellfire Citadel: The Blood Furnace,party,1,5 Player,5,0,0,0,0,Stormwind Keep][2H:0.1,ChromieCraft,enUS,3.3.5,12340,0d31][3P0x000000000008DCCC;IRhyd,DRUID,NightElf,2,65]"`,
			expected:  "ChromieCraft",
		},
		{
			name:      "wotlk/companion_header_multiline_truncated",
			logFormat: database.LogFormat335aCcAddon,
			// Real logs truncate long companion payloads across lines.
			// The H: frame appears early and is always complete.
			input: `5/20 15:52:10.073  SPELL_CAST_FAILED,0x000000000008DCCC,"Rhyd",0x10511,0x0000000000000000,nil,0x80000000,26992,"Thorns",0x8,"[1Z:Hellfire Citadel: The Blood Furnace,party,1,5 Player,5,0,0,0,0,Stormwind Keep][2H:0.1,Icecrown,enUS,3.3.5,12340,0d31][3P0x000000000008DCCC;IRhyd,DRUID,NightElf,2,65][4P0x000000000008DCCC;G1.29940.0.0.0.0.0.0.65:2.25919.0.0.0.0.0.0.65:3.2
continuation line that doesn't have framing`,
			expected: "Icecrown",
		},
		{
			name:      "wotlk/companion_header_after_combat",
			logFormat: database.LogFormat335aCcAddon,
			input: `6/15 18:00:00.000  SWING_DAMAGE,0x01,0x02,100,1,0,0,0,nil,nil
5/20 15:52:10.073  SPELL_CAST_FAILED,0x01,"P",0x10511,0x0,0x0,nil,0x0,1,"S",0x0,"[1Z:Zone,mode,1,5P,5,0,0,0,0,Keep][2H:0.1,Nordanaar,enUS,3.3.5,12340,abc1]"`,
			expected: "Nordanaar",
		},
		{
			name:      "wotlk/no_companion",
			logFormat: database.LogFormat335aCcAddon,
			input:     `6/15 18:00:00.000  SWING_DAMAGE,0x01,0x02,100,1,0,0,0,nil,nil`,
			expected:  "",
		},

		// ── HermesProxy 1.14.2 companion ─────────────────────────────
		{
			name:      "hermesproxy/companion_header",
			logFormat: database.LogFormatHermesproxy1142Cc,
			input:     `9/9 22:45:47.545  SPELL_CAST_FAILED,Player-1-00004AAF,"Brainfever-",0x511,0x0,0000000000000000,nil,0x80000000,0x80000000,10161,"Cone of Cold",0x10,"[5Z:Blackrock Spire,party,0,,0,0,0,229,0,][6H:0.8,Kronos V,enUS,1.14.2,42597,da29,1788986746,120]"`,
			expected:  "Kronos V",
		},

		{
			name:      "crusader/companion_header",
			logFormat: database.LogFormatCrusader253Cc,
			input:     `12/3 20:18:06.000  SPELL_CAST_FAILED,Player-1-00000001,"Player-",0x511,0x0,0000000000000000,nil,0x80000000,0x80000000,1,"Spell",0x1,"[1H:0.3-tbc253-test4,Crusader Storm,enUS,2.5.3,42328,abcd,1796329086,60]"`,
			expected:  "Crusader Storm",
		},
		{
			name:      "crusader/native_without_realm",
			logFormat: database.LogFormatCrusader253Cc,
			input:     `12/3 20:18:06.000  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,2.5.3,PROJECT_ID,5`,
			expected:  "",
		},

		// ── Blizzard combat log v9 ───────────────────────────────────
		{
			name:      "v9/dominant_engaged_realm",
			logFormat: database.LogFormatV9Cleu,
			input: `9/3/2026 18:57:03.000-6  SPELL_CAST_SUCCESS,Player-1-00000001,"Visitor-Dreamscythe-US",0x514,0,0000000000000000,nil,0,0,1,"Spell",0x1
9/3/2026 18:58:00.000-6  ENCOUNTER_START,601,"Boss",4,25,564,5
9/3/2026 18:58:01.000-6  SPELL_DAMAGE,Player-2-00000001,"One-Nightslayer-US",0x514,0,Creature-0-1-564-1-1-1,"Boss",0,0,1,"Spell",0x1,1,1,-1,1,0,0,0,nil,nil,nil
9/3/2026 18:58:02.000-6  SPELL_HEAL,Player-2-00000002,"Two-Nightslayer-US",0x514,0,Player-2-00000001,"One-Nightslayer-US",0x514,0,1,"Heal",0x2,1,1,0,0,nil
9/3/2026 18:59:00.000-6  ENCOUNTER_END,601,"Boss",4,25,1`,
			expected: "Nightslayer-US",
		},

		// ── WoW Forever Blizzard combat log v22 ──────────────────────
		{
			name:      "v22/dominant_engaged_realm",
			logFormat: database.LogFormatV22Cleu,
			flavor:    database.WoWFlavor{database.FlavorWoWForever},
			input: `9/29/2026 09:29:17.000-4  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18
9/29/2026 09:29:18.000-4  ENCOUNTER_START,601,"Boss",1,5,43,0
9/29/2026 09:29:19.000-4  SPELL_DAMAGE,Player-4620-006422B6,"Thaddeus-ClassicBetaPvE2-",0x511,0x80000001,Creature-0-4621-43-147523-3640-00013BBCF1,"Boss",0x10a48,0x80000000,1280345,"Consecration",0x2,11,10,-1,2,0,0,0,nil,nil,nil,AOE
9/29/2026 09:29:20.000-4  ENCOUNTER_END,601,"Boss",1,5,1`,
			expected: "ClassicBetaPvE",
		},

		// ── AzerothCore server-side ──────────────────────────────────
		{
			name:      "azerothcore/chronicle_header_with_realm",
			logFormat: database.LogFormatAzerothcoreMod,
			input:     `1777340510851  CHRONICLE_HEADER,"Icecrown","3.3.5a",12340`,
			expected:  "Icecrown",
		},
		{
			name:      "azerothcore/chronicle_header_empty_realm",
			logFormat: database.LogFormatAzerothcoreMod,
			input:     `1777340510851  CHRONICLE_HEADER,"","3.3.5a",12340`,
			expected:  "",
		},
		{
			name:      "azerothcore/no_header",
			logFormat: database.LogFormatAzerothcoreMod,
			input:     `1777340510851  SWING_DAMAGE,0x01,0x02,100`,
			expected:  "",
		},

		// ── Unknown format ───────────────────────────────────────────
		{
			name:      "unknown_format",
			logFormat: "nonexistent-format",
			input:     "REALM_INFO: 21.01.26 22:30:49&1.18.0&7234&Dec 19 2025&Ambershire",
			expected:  "",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			result := scanRealmName(tc.logFormat, tc.flavor, []byte(tc.input))
			assert.Equal(t, tc.expected, result)
		})
	}
}

func TestV22SharedClientRealm(t *testing.T) {
	t.Parallel()

	const header = "12/1/2026 12:00:00.000-8  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18\n"
	const cast = `12/1/2026 12:00:01.000-8  SPELL_CAST_SUCCESS,Player-4618-00000001,"First-Last-Normal-US",0x518,0,0000000000000000,nil,0,0,686,"Shadow Bolt",0x20`
	const heal = `12/1/2026 12:00:02.000-8  SPELL_HEAL,0000000000000000,nil,0,0,Player-57-00000002,"Tester--Normal-US",0x518,0,2050,"Lesser Heal",0x2,40,52,12,0,nil`
	const yshaarjSolo = `12/1/2026 12:00:01.000-8  SWING_DAMAGE,Player-58-00000001,"Tester--Normal-US",0x511,0,Creature-0-58-0-0-705-0000000001,"Ragged Young Wolf",0x10a28,0,10,10,-1,1,0,0,0,nil,nil,nil`
	forever := database.WoWFlavor{database.FlavorWoWForever}
	require.Equal(t, "Normal-US", scanRealmName(database.LogFormatV22Cleu, forever, []byte(header+cast)))
	require.Empty(t, scanRealmName(database.LogFormatV22Cleu, database.WoWFlavor{database.FlavorOctoWoW}, []byte(header+cast)))
	const emote = `12/1/2026 12:00:03.000-8  EMOTE,"text,Player-57-00000002",nil`
	require.Equal(t, "Normal-US", scanRealmName(database.LogFormatV22Cleu, forever, []byte(header+cast+"\n"+emote)))
	for _, flavor := range []database.WoWFlavor{nil, forever, {database.FlavorOctoWoW}} {
		require.Empty(t, scanRealmName(database.LogFormatV22Cleu, flavor, []byte(header+yshaarjSolo)))
		require.Empty(t, scanRealmName(database.LogFormatV22Cleu, flavor, []byte(header+heal)))
		require.Empty(t, scanRealmName(database.LogFormatV22Cleu, flavor, []byte(header+cast+"\n"+heal)))
	}
}
