package modern

import (
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/combatlog/parser/wotlk"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/ptr"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var _ gamedb.GameDB = hermesProxyTestDB{}

type hermesProxyTestDB struct{}

func (hermesProxyTestDB) ResolveGear([]combatant.GearItem) {}
func (hermesProxyTestDB) Creature(int32) (*database.WorldCreatureTemplate, bool) {
	return nil, false
}
func (hermesProxyTestDB) Spell(_ context.Context, id chrondbc.SpellID) (*chrondbc.Spell, error) {
	return &chrondbc.Spell{ID: id}, nil
}
func (hermesProxyTestDB) SpellsByName(context.Context, string) ([]*chrondbc.Spell, error) {
	return nil, nil
}
func (hermesProxyTestDB) TalentTrees(context.Context, uuid.UUID) (*talents.TalentTreeData, error) {
	return nil, nil
}
func (hermesProxyTestDB) ExtraAttackSpell(context.Context, int32) (chrondbc.ExtraAttackSpell, bool) {
	return chrondbc.ExtraAttackSpell{}, false
}
func (hermesProxyTestDB) DurationModifiers(context.Context) (*chrondbc.DurationModifierSet, error) {
	return &chrondbc.DurationModifierSet{}, nil
}
func (hermesProxyTestDB) PeriodicSpells(context.Context) (map[int32]chrondbc.PeriodicSpell, error) {
	return nil, nil
}

func TestParseTimestamp(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		raw  string
		want time.Time
	}{
		{
			name: "UTC offset",
			raw:  "9/3/2025 18:57:03.000-6",
			want: time.Date(2025, time.September, 4, 0, 57, 3, 0, time.UTC),
		},
		{
			name: "no UTC offset and four fractional digits",
			raw:  "10/7/2026 22:00:47.3491",
			want: time.Date(2026, time.October, 7, 22, 0, 47, 349100000, time.UTC),
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			got, err := parseTimestamp(tt.raw)
			require.NoError(t, err)
			assert.Equal(t, tt.want, got.UTC())
		})
	}
}

func TestParseV22TimestampWithoutOffset(t *testing.T) {
	t.Parallel()

	input := `10/7/2026 22:00:47.3491  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`
	p, err := New(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)

	batch, err := p.Advance(context.Background())
	require.NoError(t, err)
	require.Len(t, batch, 1)
	assert.Equal(t, time.Date(2026, time.October, 7, 22, 0, 47, 349000000, time.UTC), batch[0].Date())
}

func TestParserAllowsTimestampRegressionWithinReorderWindow(t *testing.T) {
	t.Parallel()

	input := strings.Join([]string{
		`10/7/2026 22:00:40.0000  COMBAT_LOG_VERSION,22`,
		`10/7/2026 22:00:47.0000  ZONE_CHANGE,389,"Ragefire Chasm",1`,
		`10/7/2026 22:00:45.0000  ZONE_CHANGE,389,"Ragefire Chasm",1`,
	}, "\n")
	p, err := New(t.Context(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)

	_, err = p.Advance(t.Context())
	require.NoError(t, err)
	_, err = p.Advance(t.Context())
	require.NoError(t, err)
	batch, err := p.Advance(t.Context())
	require.NoError(t, err)
	require.Len(t, batch, 1)
	require.Equal(t, time.Date(2026, time.October, 7, 22, 0, 45, 0, time.UTC), batch[0].Date())
}

func TestParserIgnoresCombatLogVersionTimestampSpike(t *testing.T) {
	t.Parallel()

	input := strings.Join([]string{
		`11/6/2026 20:29:18.112-6  ZONE_CHANGE,389,"Ragefire Chasm",1`,
		`11/6/2026 20:29:47.175-6  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`,
		`11/6/2026 20:29:19.420-6  ZONE_CHANGE,389,"Ragefire Chasm",1`,
	}, "\n")
	p, err := New(t.Context(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)

	for range 3 {
		_, err = p.Advance(t.Context())
		require.NoError(t, err)
	}
}

func TestParserRejectsTimestampRegressionBeyondReorderWindow(t *testing.T) {
	t.Parallel()

	input := strings.Join([]string{
		`10/7/2026 22:00:40.0000  COMBAT_LOG_VERSION,22`,
		`10/7/2026 22:00:47.0000  ZONE_CHANGE,389,"Ragefire Chasm",1`,
		`10/7/2026 22:00:45.0000  ZONE_CHANGE,389,"Ragefire Chasm",1`,
		`10/7/2026 22:00:43.0000  ZONE_CHANGE,389,"Ragefire Chasm",1`,
	}, "\n")
	p, err := New(t.Context(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)

	for range 3 {
		_, err = p.Advance(t.Context())
		require.NoError(t, err)
	}
	_, err = p.Advance(t.Context())
	require.ErrorContains(t, err, "log dates went backwards by 4s")
	require.ErrorContains(t, err, "line 4")
	require.ErrorContains(t, err, "duplicate or out-of-order")

	damaged := strings.Replace(input, "10/7/2026 22:00:43", "0,434,434,0\n10/7/2026 22:00:43", 1)
	p, err = New(t.Context(), slog.Default(), strings.NewReader(damaged), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)
	for range 3 {
		_, err = p.Advance(t.Context())
		require.NoError(t, err)
	}
	_, err = p.Advance(t.Context())
	require.ErrorContains(t, err, "line 5")
	require.ErrorContains(t, err, "Line 4 is damaged")
	require.ErrorContains(t, err, "multiple game clients")
}

func TestReadBaseYearPreservesInput(t *testing.T) {
	t.Parallel()

	input := "\n9/3/2025 18:57:03.000-6  COMBAT_LOG_VERSION,9\n"
	reader, year, err := readBaseYear(strings.NewReader(input))
	require.NoError(t, err)
	assert.Equal(t, 2025, year)
	preserved, err := io.ReadAll(reader)
	require.NoError(t, err)
	assert.Equal(t, input, string(preserved))
}

func TestTransformReaderSkipsMalformedPhysicalLines(t *testing.T) {
	t.Parallel()

	input := strings.Join([]string{
		`11/8/2026 11:34:26.689-3  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.18.0,PROJECT_ID,2`,
		"11/8/2026 15:51:43.543-3  SPELL_AURA_APPLIED,Player-6932-015E9274,\"Grigori- B\x86R\xa2\xc5",
		"\xb0\x1cB\t\xe8\xeeBEo\xa0\xc5\xcbzkB-JxJ-US\",0x518,0x80000000",
		`11/8/2026 15:51:44.000-3  SPELL_AURA_APPLIED,Player-1,"truncated`,
		`continuation without a timestamp"`,
		`11/8/2026 15:51:45.000-3  ZONE_CHANGE,389,"Ragefire Chasm",1`,
	}, "\n")

	converted, err := io.ReadAll(newTransformReader(strings.NewReader(input)))
	require.NoError(t, err)
	assert.Contains(t, string(converted), "BLIZZARD_COMBAT_LOG_VERSION")
	assert.Contains(t, string(converted), "BLIZZARD_ZONE_CHANGE")
	assert.NotContains(t, string(converted), "SPELL_AURA_APPLIED")
	assert.Len(t, strings.Split(strings.TrimSpace(string(converted)), "\n"), 2)
}

func TestGUIDNormalizer(t *testing.T) {
	t.Parallel()

	n := newGUIDNormalizer()
	player, err := n.normalize("Player-6065-037BA400")
	require.NoError(t, err)
	assert.Equal(t, "0x000017B1037BA400", player)

	creatureRaw := "Creature-0-6263-564-439599-15479-00001E1033"
	creature, err := n.normalize(creatureRaw)
	require.NoError(t, err)
	assert.Equal(t, fmt.Sprintf("0xF130003C77%06X", hash24(creatureRaw)), creature)

	petRaw := "Pet-0-6263-564-439599-19189-0200CFB18D"
	pet, err := n.normalize(petRaw)
	require.NoError(t, err)
	assert.Equal(t, fmt.Sprintf("0xF140004AF5%06X", hash24(petRaw)), pet)
}

func TestGUIDNormalizerRetainsCanonicalMappings(t *testing.T) {
	t.Parallel()

	n := newGUIDNormalizer()
	playerRaw := "Player-6065-037BA400"
	player, err := n.normalize(playerRaw)
	require.NoError(t, err)
	creatureRaw := "Creature-0-6783-0-16021-1512-0001303730"
	creature, err := n.normalize(creatureRaw)
	require.NoError(t, err)

	playerGUID, err := guid.FromString(player)
	require.NoError(t, err)
	creatureGUID, err := guid.FromString(creature)
	require.NoError(t, err)
	assert.Equal(t, []GUIDMapping{
		{Canonical: creatureRaw, Compatibility: creatureGUID},
		{Canonical: playerRaw, Compatibility: playerGUID},
	}, n.mappings())
}

func TestGUIDNormalizerUsesCompleteWorldGUID(t *testing.T) {
	t.Parallel()

	n := newGUIDNormalizer()
	first, err := n.normalize("Creature-0-1-564-1-15479-01001E1033")
	require.NoError(t, err)
	second, err := n.normalize("Creature-0-1-564-1-15479-02001E1033")
	require.NoError(t, err)
	assert.NotEqual(t, first, second)
}

func TestGUIDNormalizerResolvesWorldGUIDCollision(t *testing.T) {
	t.Parallel()

	n := newGUIDNormalizer()
	raw := "Creature-0-1-564-1-15479-01001E1033"
	prefix := legacyCreatureHigh<<48 | uint64(15479)<<24
	initial := prefix | uint64(hash24(raw))
	n.valueToRaw[initial] = "Creature-0-1-564-1-15479-0000000001"

	normalized, err := n.normalize(raw)
	require.NoError(t, err)
	expected := prefix | uint64((hash24(raw)+1)&0xFFFFFF)
	assert.Equal(t, fmt.Sprintf("0x%016X", expected), normalized)
	assert.Equal(t, raw, n.valueToRaw[expected])
	assert.Equal(t, expected, n.rawToValue[raw])

	again, err := n.normalize(raw)
	require.NoError(t, err)
	assert.Equal(t, normalized, again, "repeated GUIDs must keep their allocated identity")
}

func TestGUIDNormalizerPlayerGUIDsAreLossless(t *testing.T) {
	t.Parallel()

	n := newGUIDNormalizer()
	first, err := n.normalize("Player-6065-037BA400")
	require.NoError(t, err)
	second, err := n.normalize("Player-6066-037BA400")
	require.NoError(t, err)
	third, err := n.normalize("Player-6065-037BA401")
	require.NoError(t, err)

	assert.Equal(t, "0x000017B1037BA400", first)
	assert.Equal(t, "0x000017B2037BA400", second)
	assert.Equal(t, "0x000017B1037BA401", third)
	assert.NotEqual(t, first, second)
	assert.NotEqual(t, first, third)
}

func TestCombatLogVersionSetsParserVersion(t *testing.T) {
	t.Parallel()

	ts, _, matched, err := wotlk.ParseLine(`9/20 20:02:05.988  BLIZZARD_COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1`)
	require.NoError(t, err)

	p := &Parser{}
	_, err = p.combatLogVersion(ts, matched, "")
	require.NoError(t, err)
	assert.Equal(t, 22, p.version)
}

func TestTransformV22Damage(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`9/20/2026 15:02:05.988-5  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `9/20/2026 15:02:08.135-5  SPELL_DAMAGE,Player-4618-00C7EC79,"Tester-ClassicBetaPvE-",0x518,0x80000000,Creature-0-6783-0-16021-1512-0000B03B52,"Duskbat",0xa28,0x80000000,686,"Shadow Bolt",0x20,Creature-0-6783-0-16021-1512-0000B03B52,0000000000000000,18,42,3,0,20,0,0,0,1,0,0,0,1751.67,1697.84,1420,4.4674,1,15,15,-1,32,0,0,0,nil,nil,nil,ST`
	converted, err := r.transform(line)
	require.NoError(t, err)
	assert.Contains(t, converted, `"Tester"`)
	assert.Contains(t, converted, `686,"Shadow Bolt",0x20,15,-1,32,0,0,0,nil,nil,nil`)
}

func TestTransformV22PreservesForeverFirstAndLastName(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`11/4/2026 22:11:30.732-6  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `11/4/2026 22:11:32.683-6  SPELL_CAST_START,Player-7055-00C190F4,"Yah-Shi-Roleplay-US",0x518,0x80000000,0000000000000000,nil,0x80000000,0x80000000,403,"Lightning Bolt",0x8`
	converted, err := r.transform(line)
	require.NoError(t, err)
	assert.Contains(t, converted, `"Yah Shi"`)
	assert.NotContains(t, converted, `"Yah"`)
}

func TestTransformV22UnitDissipates(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`9/20/2026 15:02:05.988-5  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	converted, err := r.transform(`9/20/2026 15:02:08.135-5  UNIT_DISSIPATES,0000000000000000,nil,0x80000000,0x80000000,Creature-0-6783-0-16021-1512-0000B03B52,"Duskbat",0xa28,0x80000000,0,-1`)
	require.NoError(t, err)
	assert.Contains(t, converted, `UNIT_DISSIPATES,0x0000000000000000,nil,0x80000000,`)
	assert.Contains(t, converted, `,"Duskbat",0xa28,0,-1`)
}

func TestTransformV22EmitsUnitTelemetry(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`9/20/2026 15:02:05.988-5  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `9/20/2026 15:02:08.135-5  SPELL_DAMAGE,Player-4618-00C7EC79,"Tester-ClassicBetaPvE-",0x518,0x80000000,Creature-0-6783-0-16021-1512-0000B03B52,"Duskbat",0xa28,0x80000000,686,"Shadow Bolt",0x20,Creature-0-6783-0-16021-1512-0000B03B52,0000000000000000,18,42,3,4,20,5,0,0,0,20,40,0,1751.67,1697.84,1420,4.4674,1,15,15,-1,32,0,0,0,nil,nil,nil,ST`
	converted, err := r.transform(line)
	require.NoError(t, err)
	lines := strings.Split(converted, "\n")
	require.Len(t, lines, 3)
	timestamp := strings.SplitN(lines[0], "  ", 2)[0]
	assert.Equal(t, timestamp, strings.SplitN(lines[1], "  ", 2)[0])
	assert.Equal(t, timestamp, strings.SplitN(lines[2], "  ", 2)[0])
	assert.Contains(t, lines[0], `SPELL_DAMAGE`)
	assert.Contains(t, lines[1], `BLIZZARD_UNIT_POSITION,`)
	assert.Contains(t, lines[1], `,1751.67,1697.84,1420,4.4674`)
	assert.Contains(t, lines[2], `BLIZZARD_UNIT_RESOURCES,`)
	assert.Contains(t, lines[2], `,18,42,5,0,20,40,3,4,20,1`)
}

func TestTransformV22EmitsUnitOwnerTelemetry(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`11/10/2026 10:22:18.000-1  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `11/10/2026 10:22:18.314-1  SPELL_CAST_SUCCESS,Pet-0-6843-0-35-165189-010005B69C,"Peter",0x1112,0x80000000,Creature-0-7095-189-17992-4287-000672FD03,"Scarlet Gallant",0x10a48,0x80000000,14918,"Growl",0x1,Pet-0-6843-0-35-165189-010005B69C,Player-6945-007CBF9A,1988,1988,153,0,2204,0,0,0,2,100,100,15,272.74,-228.20,0,4.8638,30`
	converted, err := r.transform(line)
	require.NoError(t, err)
	lines := strings.Split(converted, "\n")
	require.Len(t, lines, 4)
	assert.Contains(t, lines[1], `BLIZZARD_UNIT_POSITION,`)
	assert.Contains(t, lines[2], `BLIZZARD_UNIT_RESOURCES,`)
	assert.Contains(t, lines[3], `BLIZZARD_UNIT_OWNER,0xF14002854567D297,0x00001B21007CBF9A`)
}

func TestTransformV22EmitsTelemetryForAnonymousEventUnits(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`11/8/2026 20:36:59.970-1  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `11/8/2026 21:33:02.148-1  SPELL_CAST_SUCCESS,0000000000000000,nil,0x10a48,0x80000000,0000000000000000,nil,0x80000000,0x80000000,11523,"Activate Bomb 03",0x1,Creature-0-6843-90-14082-7800-000070EB68,0000000000000000,6054,12095,138,0,2421,0,0,0,1,0,0,0,-529.45,670.99,0,0.7777,34`
	converted, err := r.transform(line)
	require.NoError(t, err)
	lines := strings.Split(converted, "\n")
	require.Len(t, lines, 3)
	assert.Contains(t, lines[0], `SPELL_CAST_SUCCESS`)
	assert.Contains(t, lines[1], `BLIZZARD_UNIT_POSITION,`)
	assert.Contains(t, lines[2], `BLIZZARD_UNIT_RESOURCES,`)
}

func TestTransformV22EmitsTelemetryForMissingEventSource(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`11/9/2026 21:53:52.497-1  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `11/9/2026 22:48:37.705-1  SPELL_CAST_SUCCESS,0000000000000000,nil,0x10a48,0x80000000,Player-6841-001E1F13,"Mostly-Harmless-Normal-EU",0x511,0x80000000,1263985,"Fel Timbers",0x8,Creature-0-7096-2959-1665-246003-0000724F5F,0000000000000000,12033,15251,131,0,743,0,0,0,1,0,0,0,246.06,329.15,1416,1.2742,32`
	converted, err := r.transform(line)
	require.NoError(t, err)
	lines := strings.Split(converted, "\n")
	require.Len(t, lines, 3)
	assert.Contains(t, lines[0], `SPELL_CAST_SUCCESS`)
	assert.Contains(t, lines[1], `BLIZZARD_UNIT_POSITION,`)
	assert.Contains(t, lines[2], `BLIZZARD_UNIT_RESOURCES,`)
}

func TestTransformV22SwingDamageLandedKeepsUnitTelemetry(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`9/20/2026 15:02:05.988-5  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `9/20/2026 15:02:08.135-5  SWING_DAMAGE_LANDED,Player-4618-00C7EC79,"Tester-ClassicBetaPvE-",0x518,0x80000000,Creature-0-6783-0-16021-1512-0000B03B52,"Duskbat",0xa28,0x80000000,Creature-0-6783-0-16021-1512-0000B03B52,0000000000000000,18,42,3,4,20,5,0,0,0,20,40,0,1751.67,1697.84,1420,4.4674,1,15,15,-1,32,0,0,0,nil,nil,nil,ST`
	converted, err := r.transform(line)
	require.NoError(t, err)
	lines := strings.Split(converted, "\n")
	require.Len(t, lines, 2)
	assert.Contains(t, lines[0], `BLIZZARD_UNIT_POSITION,`)
	assert.Contains(t, lines[1], `BLIZZARD_UNIT_RESOURCES,`)
}

func TestUnitResourcesDistinguishesUnitLevelFromAverageItemLevel(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name             string
		unit             string
		value            int32
		wantUnitLevel    *int32
		wantAverageLevel *int32
	}{
		{name: "player", unit: "0x0000120A00C7EC79", value: 42, wantAverageLevel: ptr.Ref(int32(42))},
		{name: "creature", unit: "0xF1300005E8000001", value: 22, wantUnitLevel: ptr.Ref(int32(22))},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			ts, _, matched, err := wotlk.ParseLine(fmt.Sprintf(
				`9/20 20:02:05.988  BLIZZARD_UNIT_RESOURCES,%s,100,120,0,0,20,40,3,4,20,%d`,
				tt.unit, tt.value,
			))
			require.NoError(t, err)

			parsed, err := (&Parser{}).unitResources(ts, matched, "")
			require.NoError(t, err)
			require.Len(t, parsed, 1)
			resources := parsed[0].(*messages.UnitResources)
			assert.Equal(t, tt.wantUnitLevel, resources.UnitLevel)
			assert.Equal(t, tt.wantAverageLevel, resources.AverageItemLevel)
		})
	}
}

func TestParseV22AdvancedCombatOwnerIsAuthoritative(t *testing.T) {
	t.Parallel()

	const peterEvent = `SPELL_CAST_SUCCESS,Pet-0-6843-0-35-165189-010005B69C,"Peter",0x1112,0x80000000,Creature-0-7095-189-17992-4287-000672FD03,"Scarlet Gallant",0x10a48,0x80000000,14918,"Growl",0x1,Pet-0-6843-0-35-165189-010005B69C,Player-6945-007CBF9A,1988,1988,153,0,2204,0,0,0,2,100,100,15,272.74,-228.20,0,4.8638,30`
	input := strings.Join([]string{
		`11/10/2026 10:22:18.000-1  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`,
		`11/10/2026 10:22:18.314-1  ` + peterEvent,
		`11/10/2026 10:22:19.314-1  ` + peterEvent,
	}, "\n")
	p, err := New(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)

	units := unitdb.New(database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever})
	var owners []*messages.NewOwner
	for {
		batch, advanceErr := p.Advance(context.Background())
		for _, msg := range batch {
			require.NoError(t, units.ProcessMessage(msg))
			if owner, ok := msg.(*messages.NewOwner); ok {
				owners = append(owners, owner)
			}
		}
		if advanceErr == io.EOF {
			break
		}
		require.NoError(t, advanceErr)
	}

	require.Len(t, owners, 1, "repeated advanced snapshots must not duplicate ownership changes")
	assert.Equal(t, guid.GUID(0xF14002854567D297), owners[0].Target)
	assert.Equal(t, guid.GUID(0x00001B21007CBF9A), owners[0].NewOwner)
	pet, ok := units.Get(owners[0].Target)
	require.True(t, ok)
	require.NotNil(t, pet.Owner)
	assert.Equal(t, owners[0].NewOwner, *pet.Owner)
}

func TestV22AdvancedCombatOwnerDoesNotPersistCreatureControl(t *testing.T) {
	t.Parallel()

	parser := &Parser{}
	ts, _, matched, err := wotlk.ParseLine(`11/10 10:22:18.314  BLIZZARD_UNIT_OWNER,0xF13002854567D297,0x00001B21007CBF9A`)
	require.NoError(t, err)
	parsed, err := parser.unitOwner(ts, matched, "")
	require.NoError(t, err)
	assert.Empty(t, parsed, "creature ownership may represent temporary control such as Mind Control")
}

func TestParseV22UnitTelemetry(t *testing.T) {
	t.Parallel()

	input, err := os.ReadFile("testdata/wow_forever_v22_advanced.log")
	require.NoError(t, err)
	p, err := New(context.Background(), slog.Default(), strings.NewReader(string(input)), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)

	var position *messages.UnitPosition
	var resources *messages.UnitResources
	positionUnits := make(map[guid.GUID]int)
	resourceUnits := make(map[guid.GUID]int)
	for {
		batch, advanceErr := p.Advance(context.Background())
		for _, msg := range batch {
			switch typed := msg.(type) {
			case *messages.UnitPosition:
				position = typed
				positionUnits[typed.Unit]++
			case *messages.UnitResources:
				resources = typed
				resourceUnits[typed.Unit]++
			}
		}
		if advanceErr == io.EOF {
			break
		}
		require.NoError(t, advanceErr)
	}

	require.Len(t, positionUnits, 2, "source-side cast and target-side landed events must use infoGUID")
	require.Len(t, resourceUnits, 2, "source-side cast and target-side landed events must use infoGUID")
	var positionCount, resourceCount int
	for _, count := range positionUnits {
		positionCount += count
	}
	for _, count := range resourceUnits {
		resourceCount += count
	}
	require.Equal(t, 3, positionCount, "parser must preserve snapshots for encounter-scoped deduplication")
	require.Equal(t, 3, resourceCount, "parser must preserve snapshots for encounter-scoped deduplication")
	require.NotNil(t, position)
	assert.Equal(t, 1751.67, position.X)
	assert.Equal(t, 1697.84, position.Y)
	assert.Equal(t, int32(1420), position.MapID)
	assert.Equal(t, 4.4674, position.Facing)
	assert.True(t, position.HasFacing)
	require.NotNil(t, resources)
	assert.Equal(t, int64(18), resources.CurrentHealth)
	assert.Equal(t, int64(42), resources.MaximumHealth)
	assert.Equal(t, int32(5), resources.Absorb)
	assert.Equal(t, types.ResourceMana, resources.PowerType)
	assert.Equal(t, int32(20), resources.CurrentPower)
	assert.Equal(t, int32(40), resources.MaximumPower)
	assert.Equal(t, int32(3), resources.AttackPower)
	assert.Equal(t, int32(4), resources.SpellPower)
	assert.Equal(t, int32(20), resources.Armor)
	assert.Equal(t, position.Unit, resources.Unit)
}

func TestParseV22CompoundResourceSnapshotUsesPrimaryResource(t *testing.T) {
	t.Parallel()

	input, err := os.ReadFile("testdata/wow_forever_v22_compound_resources.log")
	require.NoError(t, err)
	p, err := New(context.Background(), slog.Default(), strings.NewReader(string(input)), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, database.LogFormatV22Cleu)
	require.NoError(t, err)

	var resources *messages.UnitResources
	for {
		batch, advanceErr := p.Advance(context.Background())
		for _, msg := range batch {
			if typed, ok := msg.(*messages.UnitResources); ok {
				resources = typed
			}
		}
		if advanceErr == io.EOF {
			break
		}
		require.NoError(t, advanceErr)
	}

	require.NotNil(t, resources)
	assert.Equal(t, types.ResourceRage, resources.PowerType)
	assert.Equal(t, int32(345), resources.CurrentPower)
	assert.Equal(t, int32(1000), resources.MaximumPower)
}

func TestTransformV22HealUsesTotalAmount(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`9/20/2026 15:02:05.988-5  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)

	line := `9/20/2026 15:02:14.039-5  SPELL_HEAL,Player-4620-00C80D47,"Healer-ClassicBetaPvE2-",0x518,0x80000000,Player-4620-00C80D47,"Healer-ClassicBetaPvE2-",0x518,0x80000000,2050,"Lesser Heal",0x2,Player-4620-00C80D47,0000000000000000,62,62,22,0,43,0,0,0,0,130,130,0,1696.47,1669.13,1420,5.8493,0,40,52,12,0,nil`
	converted, err := r.transform(line)
	require.NoError(t, err)
	assert.Contains(t, converted, `2050,"Lesser Heal",0x2,52,12,0,nil`)
}

func TestTransformDamage(t *testing.T) {
	t.Parallel()

	line := `9/3/2026 18:57:03.000-6  SPELL_DAMAGE,Player-6065-049DF19A,"Toptier-Nightslayer-US",0x514,0x80000000,Creature-0-6263-564-204635-22875-00021A0E65,"Coilskar Sea-Caller",0xa48,0x80000040,27157,"Judgement of Righteousness",0x2,Creature-0-6263-564-204635-22875-00021A0E65,0000000000000000,170803,172320,0,0,0,0,0,-1,0,0,0,230.18,946.42,339,3.0830,71,1012,1012,-1,2,0,0,0,nil,nil,nil,ST`
	r := newTransformReader(strings.NewReader(line))
	converted, err := r.transform(line)
	require.NoError(t, err)
	targetRaw := "Creature-0-6263-564-204635-22875-00021A0E65"
	expectedTarget := fmt.Sprintf("0xF13000595B%06X", hash24(targetRaw))
	assert.Equal(t, `9/4 00:57:03.000  SPELL_DAMAGE,0x000017B1049DF19A,"Toptier-Nightslayer-US",0x514,`+expectedTarget+`,"Coilskar Sea-Caller",0xa48,27157,"Judgement of Righteousness",0x2,1012,-1,2,0,0,0,nil,nil,nil`, converted)
}

func TestTransformDamageShield(t *testing.T) {
	t.Parallel()

	line := `9/6/2026 19:17:33.739-6  DAMAGE_SHIELD,Player-6065-047EBC96,"Aeliz-Nightslayer-US",0x40514,0x80000000,Creature-0-6263-564-439599-22952-00001E05CE,"Veras Darkshadow",0xa48,0x80000040,26992,"Thorns",0x8,Creature-0-6263-564-439599-22952-00001E05CE,0000000000000000,1742798,1746500,0,0,0,0,0,-1,0,0,0,679.25,313.82,339,3.5511,73,46,46,-1,8,0,0,0,nil,nil,nil,ST`
	converted, err := newTransformReader(strings.NewReader(line)).transform(line)
	require.NoError(t, err)
	assert.Contains(t, converted, `26992,"Thorns",0x8,46,-1,8,0,0,0,nil,nil,nil`)
}

func TestTransformAbsorbedVariants(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		version  int
		line     string
		expected string
	}{
		{9, `9/3/2026 18:58:00.398-6  SPELL_ABSORBED,Creature-0-6263-564-204635-22878-00019A0E65,"Aqueous Lord",0x10a48,0x80000080,Player-6065-03CAC527,"Rewben-Nightslayer-US",0x40511,0x80000000,Player-6065-0432F380,"Robzumbie-Nightslayer-US",0x514,0x80000000,25218,"Power Word: Shield",0x2,2140,6661`, `25218,"Power Word: Shield",0x2,2140`},
		{9, `9/3/2026 18:58:06.299-6  SPELL_ABSORBED,Creature-0-6263-564-204635-22875-00021A0E65,"Coilskar Sea-Caller",0xa48,0x80000040,Player-6065-048F48CE,"Bradleyzeal-Nightslayer-US",0x514,0x80000000,40090,"Hurricane",0x8,Player-6065-0432F380,"Robzumbie-Nightslayer-US",0x514,0x80000000,25218,"Power Word: Shield",0x2,1852,1852`, `25218,"Power Word: Shield",0x2,1852`},
		{22, `9/23/2026 11:12:20.602-4  SPELL_ABSORBED,Creature-0-4615-0-10340-267006-0000B3EC43,"Dark Neophyte",0xa28,0x80000000,Player-4620-00D5496D,"Brother-ClassicBetaPvE2-",0x518,0x80000000,9613,"Shadow Bolt",0x20,Player-4620-00D5496D,"Brother-ClassicBetaPvE2-",0x518,0x80000000,1310927,"Light's Fury",0x2,4,38,nil`, `1310927,"Light's Fury",0x2,4`},
		{22, `9/23/2026 11:12:27.557-4  SPELL_ABSORBED,Creature-0-4615-0-10340-267006-0000B3EC43,"Dark Neophyte",0xa28,0x80000000,Player-4620-00D5496D,"Brother-ClassicBetaPvE2-",0x518,0x80000000,Player-4620-00D5496D,"Brother-ClassicBetaPvE2-",0x518,0x80000000,1310927,"Light's Fury",0x2,4,16,nil`, `1310927,"Light's Fury",0x2,4`},
	} {
		r := newTransformReader(strings.NewReader(tc.line))
		r.combatLogVersion = tc.version
		converted, err := r.transform(tc.line)
		require.NoError(t, err)
		assert.Contains(t, converted, "BLIZZARD_SPELL_ABSORBED")
		assert.Contains(t, converted, tc.expected)
	}
}

func TestDominantEngagedRealm(t *testing.T) {
	t.Parallel()

	base := `9/3/2026 18:57:03.000-6  %s`
	log := strings.Join([]string{
		fmt.Sprintf(base, `SPELL_CAST_SUCCESS,Player-1-00000001,"Visitor-Dreamscythe-US",0x514,0,0000000000000000,nil,0,0,1,"Spell",0x1`),
		fmt.Sprintf(base, `ENCOUNTER_START,601,"Boss",4,25,564,5`),
		fmt.Sprintf(base, `SPELL_DAMAGE,Player-2-00000001,"One-Nightslayer-US",0x514,0,Creature-0-1-564-1-1-1,"Boss",0,0,1,"Spell",0x1,1,1,-1,1,0,0,0,nil,nil,nil`),
		fmt.Sprintf(base, `SPELL_HEAL,Player-2-00000002,"Two-Nightslayer-US",0x514,0,Player-2-00000001,"One-Nightslayer-US",0x514,0,1,"Heal",0x2,1,1,0,0,nil`),
		fmt.Sprintf(base, `ENCOUNTER_END,601,"Boss",4,25,1`),
	}, "\n")
	assert.Equal(t, "Nightslayer-US", DominantEngagedRealm([]byte(log)))
}

func TestDominantEngagedRealmV22TrailingRegionSeparator(t *testing.T) {
	t.Parallel()

	log := strings.Join([]string{
		`9/20/2026 15:02:05.988-5  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,1.60.1,PROJECT_ID,18`,
		`9/20/2026 15:02:08.135-5  SPELL_DAMAGE,Player-4618-00C7EC79,"Tester-ClassicBetaPvE-",0x518,0x80000000,Creature-0-6783-0-16021-1512-0000B03B52,"Duskbat",0xa28,0x80000000,686,"Shadow Bolt",0x20,15,-1,32,0,0,0,nil,nil,nil`,
	}, "\n")
	assert.Equal(t, "ClassicBetaPvE", DominantEngagedRealm([]byte(log)))
}

func TestStripRealmPreservesForeverFirstAndLastNames(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name string
		want string
	}{
		{name: "Yah-Shi-Roleplay-US", want: "Yah Shi"},
		{name: "Blackgoku-Ssj-Roleplay PvP-US", want: "Blackgoku Ssj"},
		{name: "Tester-ClassicBetaPvE-", want: "Tester"},
		{name: "Brother-ClassicBetaPvE2-", want: "Brother"},
		{name: "Bootie-ClassicBetaPvE", want: "Bootie"},
	} {
		assert.Equal(t, tc.want, stripRealm(tc.name))
	}
}

func TestParseCombatantMetadata(t *testing.T) {
	t.Parallel()

	talents, err := parseTalentSummary("(8,0,53)")
	require.NoError(t, err)
	assert.Equal(t, [3]uint8{8, 0, 53}, talents.Summary)

	gear := parseGear(`[(29028,120,(3009,2623,0),(6652,10356),(25897,70,24057,70)),(0,0,(),(),())]`)
	require.Len(t, gear, 2)
	assert.Equal(t, 29028, gear[0].ItemID)
	assert.Equal(t, 120, gear[0].ItemLevel)
	require.NotNil(t, gear[0].EnchantID)
	assert.Equal(t, 3009, *gear[0].EnchantID)
	require.NotNil(t, gear[0].TempEnchantID)
	assert.Equal(t, 2623, *gear[0].TempEnchantID)
	assert.Equal(t, []int{6652, 10356}, gear[0].BonusIDs)
	assert.Equal(t, []combatant.GearGem{
		{ItemID: 25897, ItemLevel: 70},
		{ItemID: 24057, ItemLevel: 70},
	}, gear[0].Gems)
	assert.Zero(t, gear[1].ItemID)
	assert.Nil(t, gear[1].BonusIDs)
	assert.Nil(t, gear[1].Gems)
}

func TestCombatantInfoV22ResolvesClassTalentsAndGear(t *testing.T) {
	t.Parallel()
	for _, auraList := range []string{
		"[(Player-4618-00C7EC79,1126,[])]",
		"[Player-4618-00C7EC79,1126,1]",
	} {
		t.Run(auraList, func(t *testing.T) {
			t.Parallel()
			testCombatantInfoV22ResolvesClassTalentsAndGear(t, auraList)
		})
	}
}

func testCombatantInfoV22ResolvesClassTalentsAndGear(t *testing.T, auraList string) {
	t.Helper()

	fields := make([]string, 34)
	for index := 1; index <= 25; index++ {
		fields[index] = fmt.Sprint(index)
	}
	// Real selections from Bootie's WoW Forever Wailing Caverns log.
	fields[26] = "[(105924,130654,5),(105923,130653,5)]"
	fields[27] = "(0,0,0,0)"
	fields[28] = "[(253955,25,(),(),()),(251534,24,(2623,0,0),(),())]"
	fields[29] = auraList
	encoded := base64.RawStdEncoding.EncodeToString([]byte(strings.Join(fields, ",")))
	ts, _, matched, err := wotlk.ParseLine(`9/23 15:26:53.574  BLIZZARD_COMBATANT_INFO,0x0000120A0062CD4D,"Bootie-ClassicBetaPvE",` + encoded)
	require.NoError(t, err)

	treeData := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{
		9: {Tabs: []talents.TalentTabData{
			{OrderIndex: 0, Name: "Affliction", Talents: []talents.TalentEntry{
				{ID: 105924, TraitNodeEntryIDs: []int32{130654}, MaxRank: 5, TabIndex: 0},
				{ID: 105923, TraitNodeEntryIDs: []int32{130653}, MaxRank: 5, TabIndex: 1},
			}},
			{OrderIndex: 1, Name: "Demonology"},
			{OrderIndex: 2, Name: "Destruction"},
		}},
	}}
	parsed, err := (&Parser{
		version:     22,
		wowDB:       hermesProxyTestDB{},
		talentTrees: treeData,
		flavor:      database.WoWFlavor{database.FlavorWoWForever},
	}).combatantInfo(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 2)
	combatantInfo := parsed[0].(*messages.Combatant)
	assert.Equal(t, "Bootie", combatantInfo.Name)
	assert.Equal(t, types.HeroClassesWARLOCK, combatantInfo.HeroClass)
	assert.True(t, combatantInfo.PullAurasKnown)
	pullAura := parsed[1].(*messages.Aura)
	assert.Equal(t, combatantInfo.Guid, pullAura.Target)
	require.NotNil(t, pullAura.Source)
	assert.Equal(t, guid.GUID(0x0000120A00C7EC79), *pullAura.Source)
	require.NotNil(t, pullAura.SpellData)
	assert.Equal(t, chrondbc.SpellID(1126), pullAura.SpellData.ID)
	assert.False(t, pullAura.IsSynthetic())
	require.Equal(t, &combatant.CombatantInfoV22{
		TeamID:                 1,
		Strength:               2,
		Agility:                3,
		Stamina:                4,
		Intellect:              5,
		Spirit:                 ptr.Ref(int32(6)),
		Parry:                  7,
		Block:                  8,
		UnknownStat:            9,
		MeleeCritRating:        10,
		RangedCritRating:       11,
		SpellCritRating:        12,
		Speed:                  13,
		Leech:                  14,
		MeleeHasteRating:       15,
		RangedHasteRating:      16,
		SpellHasteRating:       17,
		Avoidance:              18,
		Mastery:                19,
		DamageDoneVersatility:  20,
		HealingDoneVersatility: 21,
		DamageTakenVersatility: 22,
		AdditionalUnknownStat:  ptr.Ref[int32](23),
		Armor:                  24,
		SpecID:                 25,
	}, combatantInfo.V22)
	require.Equal(t, ptr.Ref(types.HeroFactionAlliance), combatantInfo.Faction)
	require.NotNil(t, combatantInfo.Talents)
	assert.Equal(t, [3]uint8{10, 0, 0}, combatantInfo.Talents.Summary)
	assert.Equal(t, []uint8{5, 5}, combatantInfo.Talents.Trees[0])
	assert.Equal(t, [3]string{"Affliction", "Demonology", "Destruction"}, combatantInfo.Talents.TabNames)
	require.Len(t, combatantInfo.GearSetups, 2)
	assert.Equal(t, 253955, combatantInfo.GearSetups[0].ItemID)
	assert.Equal(t, 25, combatantInfo.GearSetups[0].ItemLevel)
	require.NotNil(t, combatantInfo.GearSetups[1].EnchantID)
	assert.Equal(t, 2623, *combatantInfo.GearSetups[1].EnchantID)
}

func TestCombatantInfoV22ParsesStatsFromModernLog(t *testing.T) {
	t.Parallel()

	line := `9/23/2026 12:16:14.185-4  COMBATANT_INFO,Player-4620-006422B6,0,69,41,123,41,49,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1826,1486,[(105638,130362,3)],(0,0,0,0),[(250532,25,(),(),())],[],1,0,0,0`
	reader := newTransformReader(strings.NewReader(line))
	reader.combatLogVersion = 22
	converted, err := reader.transform(line)
	require.NoError(t, err)

	ts, _, matched, err := wotlk.ParseLine(converted)
	require.NoError(t, err)
	parsed, err := (&Parser{version: 22}).combatantInfo(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 1)

	combatantInfo := parsed[0].(*messages.Combatant)
	require.Equal(t, &combatant.CombatantInfoV22{
		TeamID:                 0,
		Strength:               69,
		Agility:                41,
		Stamina:                123,
		Intellect:              41,
		Dodge:                  49,
		Parry:                  0,
		Block:                  0,
		UnknownStat:            0,
		MeleeCritRating:        0,
		RangedCritRating:       0,
		SpellCritRating:        0,
		Speed:                  0,
		Leech:                  0,
		MeleeHasteRating:       0,
		RangedHasteRating:      0,
		SpellHasteRating:       0,
		Avoidance:              0,
		Mastery:                0,
		DamageDoneVersatility:  0,
		HealingDoneVersatility: 0,
		DamageTakenVersatility: 0,
		AdditionalUnknownStat:  ptr.Ref[int32](0),
		Armor:                  1826,
		SpecID:                 1486,
	}, combatantInfo.V22)
	require.Equal(t, ptr.Ref(types.HeroFactionHorde), combatantInfo.Faction)
	require.Len(t, combatantInfo.GearSetups, 1)
	assert.Equal(t, 250532, combatantInfo.GearSetups[0].ItemID)
}

func TestCombatantInfoV22ParsesShorterLayout(t *testing.T) {
	t.Parallel()

	// Some v22 builds omit the additional scalar present before the talent list
	// in newer logs. In this layout field 26 is the PvP tuple, not talents.
	line := `9/23/2026 12:16:14.185-4  COMBATANT_INFO,Player-4620-006422B6,0,69,41,123,41,49,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1486,[(105638,130362,3)],(0,0,0,0),[(250532,25,(),(),())],[],1,0,0,0`
	reader := newTransformReader(strings.NewReader(line))
	reader.combatLogVersion = 22
	converted, err := reader.transform(line)
	require.NoError(t, err)

	ts, _, matched, err := wotlk.ParseLine(converted)
	require.NoError(t, err)
	parsed, err := (&Parser{version: 22}).combatantInfo(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 1)

	combatantInfo := parsed[0].(*messages.Combatant)
	require.Equal(t, &combatant.CombatantInfoV22{
		TeamID:                 0,
		Strength:               69,
		Agility:                41,
		Stamina:                123,
		Intellect:              41,
		Dodge:                  49,
		Parry:                  0,
		Block:                  0,
		UnknownStat:            0,
		MeleeCritRating:        0,
		RangedCritRating:       0,
		SpellCritRating:        0,
		Speed:                  0,
		Leech:                  0,
		MeleeHasteRating:       0,
		RangedHasteRating:      0,
		SpellHasteRating:       0,
		Avoidance:              0,
		Mastery:                0,
		DamageDoneVersatility:  0,
		HealingDoneVersatility: 0,
		DamageTakenVersatility: 0,
		AdditionalUnknownStat:  nil,
		Armor:                  0,
		SpecID:                 1486,
	}, combatantInfo.V22)
	require.Equal(t, ptr.Ref(types.HeroFactionHorde), combatantInfo.Faction)
	require.Len(t, combatantInfo.GearSetups, 1)
	assert.Equal(t, 250532, combatantInfo.GearSetups[0].ItemID)
}

func TestCombatantInfoLeavesUnknownLevelUnset(t *testing.T) {
	t.Parallel()

	fields := make([]string, 27)
	fields[24] = "(8,0,53)"
	fields[26] = "[]"
	encoded := base64.RawStdEncoding.EncodeToString([]byte(strings.Join(fields, ",")))
	ts, _, matched, err := wotlk.ParseLine(`9/8 12:00:00.000  BLIZZARD_COMBATANT_INFO,0x000017B1037BA400,"Player-Nightslayer-US",` + encoded)
	require.NoError(t, err)

	parsed, err := (&Parser{version: 9}).combatantInfo(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	combatant, ok := parsed[0].(*messages.Combatant)
	require.True(t, ok)
	assert.Equal(t, "Player", combatant.Name)
	require.Nil(t, combatant.Level)
}

func TestTransformHermesProxyTrimsPlayerNameSuffixes(t *testing.T) {
	t.Parallel()

	line := `9/9 22:35:51.725  PARTY_KILL,Player-1-0000C4A1,"Curtuvas-",0x512,0x0,Player-1-00006F26,"Jeb-",0x528,0x0`
	converted, err := newHermesProxyTransformReader(strings.NewReader(line)).transform(line)
	require.NoError(t, err)
	assert.Equal(t, `9/9 22:35:51.725  PARTY_KILL,0x000000010000C4A1,"Curtuvas",0x512,0x0000000100006F26,"Jeb",0x528`, converted)
}

func TestTransformV9PreservesPlayerRealmSuffix(t *testing.T) {
	t.Parallel()

	line := `9/3/2026 18:57:03.000-6  PARTY_KILL,Player-6065-049DF19A,"Toptier-Nightslayer-US",0x514,0x0,Player-6065-03CAC527,"Rewben-Nightslayer-US",0x511,0x0`
	converted, err := newTransformReader(strings.NewReader(line)).transform(line)
	require.NoError(t, err)
	assert.Contains(t, converted, `"Toptier-Nightslayer-US"`)
	assert.Contains(t, converted, `"Rewben-Nightslayer-US"`)
}

func TestTransformHermesProxyAdvancedFields(t *testing.T) {
	t.Parallel()

	line := `9/9 22:36:06.095  SPELL_CAST_SUCCESS,Player-1-0000C4A1,"Curtuvas-",0x512,0x0,0000000000000000,nil,0x80000000,0x80000000,1787,"Stealth",0x1,Player-1-0000C4A1,0000000000000000,0,100,0,0,0,-1,0,0,0,79.10,-231.26,0,4.8183,0`
	converted, err := newHermesProxyTransformReader(strings.NewReader(line)).transform(line)
	require.NoError(t, err)
	assert.Equal(t, `9/9 22:36:06.095  SPELL_CAST_SUCCESS,0x000000010000C4A1,"Curtuvas",0x512,0x0000000000000000,nil,0x80000000,1787,"Stealth",0x1`, converted)
}

func TestTransformHermesProxyCastFailed(t *testing.T) {
	t.Parallel()

	line := `9/9 22:45:28.337  SPELL_CAST_FAILED,Player-1-00004AAF,"Brainfever-",0x511,0x0,0000000000000000,nil,0x80000000,0x80000000,23246,"Purple Skeletal Warhorse",0x1,"[1H:0.8,Kronos V,enUS,1.14.2,42597,da29,1788986746,120][2PPlayer-1-00004AAF;T1,1,230255]"`
	converted, err := newHermesProxyTransformReader(strings.NewReader(line)).transform(line)
	require.NoError(t, err)
	assert.Equal(t, `9/9 22:45:28.337  SPELL_CAST_FAILED,0x0000000100004AAF,"Brainfever",0x511,0x0000000000000000,nil,0x80000000,23246,"Purple Skeletal Warhorse",0x1,"[1H:0.8,Kronos V,enUS,1.14.2,42597,da29,1788986746,120][2P0x0000000100004AAF;T1,1,230255]"`, converted)
}

func TestHermesProxyDamageAfterVersionLine(t *testing.T) {
	t.Parallel()

	input := strings.Join([]string{
		`10/3 16:47:41.712  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.14.2,PROJECT_ID,2`,
		`10/3 16:54:40.317  SPELL_DAMAGE,Player-1-00001ECE,"Veljanov-",0x512,0x0,Creature-0-1-0-0-10412-0000018B06,"Crypt Crawler",0xa48,0x0,23894,"Bloodthirst",0x1,0000000000000000,0000000000000000,0,0,0,0,0,-1,0,0,0,0.00,0.00,0,0.0000,0,775,775,-1,1,0,0,0,1,nil,nil`,
	}, "\n")
	p, err := NewHermesProxy(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
	require.NoError(t, err)

	var amount int32 = -1
	for {
		batch, advanceErr := p.Advance(context.Background())
		for _, msg := range batch {
			if damage, ok := msg.(*messages.Damage); ok {
				amount = damage.Amount
			}
		}
		if advanceErr == io.EOF {
			break
		}
		require.NoError(t, advanceErr)
	}
	assert.Equal(t, int32(775), amount)
}

func TestHermesProxyParserDecodesCompanionHeader(t *testing.T) {
	t.Parallel()

	input := strings.Join([]string{
		`9/9 22:45:28.337  COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.14.2,PROJECT_ID,2`,
		`9/9 22:45:28.337  SPELL_CAST_FAILED,Player-1-00004AAF,"Brainfever-",0x511,0x0,0000000000000000,nil,0x80000000,0x80000000,23246,"Purple Skeletal Warhorse",0x1,"[1H:0.8,Kronos V,enUS,1.14.2,42597,da29,1788986746,120]"`,
	}, "\n")

	p, err := NewHermesProxy(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil)
	require.NoError(t, err)

	var parsed []messages.Message
	for {
		batch, advanceErr := p.Advance(context.Background())
		parsed = append(parsed, batch...)
		if advanceErr == io.EOF {
			break
		}
		require.NoError(t, advanceErr)
	}

	var foundRealm bool
	for _, msg := range parsed {
		realmMessage, ok := msg.(*messages.Realm)
		if !ok {
			continue
		}
		foundRealm = true
		assert.Equal(t, "Kronos V", realmMessage.RealmName)
		assert.Equal(t, "1.14.2", realmMessage.Version)
		assert.Equal(t, 42597, realmMessage.Build)
	}
	assert.True(t, foundRealm)

	convertedGUID, err := newGUIDNormalizer().normalize("Player-1-00004AAF")
	require.NoError(t, err)
	parsedGUID, err := guid.FromString(convertedGUID)
	require.NoError(t, err)
	assert.Equal(t, guid.GUID(0x0000000100004AAF), parsedGUID)
}

func TestTransformEncounterBoundaries(t *testing.T) {
	t.Parallel()

	reader := newTransformReader(strings.NewReader(""))
	start, err := reader.transform(`9/8/2026 12:00:00.000-6  ENCOUNTER_START,601,"Boss",4,25,564,5`)
	require.NoError(t, err)
	assert.Equal(t, `9/8 18:00:00.000  BLIZZARD_ENCOUNTER_START,601,"Boss",4,25,564,5`, start)
	ts, _, matched, err := wotlk.ParseLine(start)
	require.NoError(t, err)
	parsed, err := (&Parser{}).encounterStart(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	boundary, ok := parsed[0].(*messages.EncounterBoundary)
	require.True(t, ok)
	assert.Equal(t, uint32(564), boundary.InstanceID)

	end, err := reader.transform(`9/8/2026 12:05:00.000-6  ENCOUNTER_END,601,"Boss",4,25,1`)
	require.NoError(t, err)
	assert.Equal(t, `9/8 18:05:00.000  BLIZZARD_ENCOUNTER_END,601,"Boss",4,25,1`, end)
}

func TestTransformWorldMarkers(t *testing.T) {
	t.Parallel()

	reader := newTransformReader(strings.NewReader(""))
	placed, err := reader.transform(`9/8/2026 12:00:00.000-6  WORLD_MARKER_PLACED,564,8,123.45,-67.89`)
	require.NoError(t, err)
	assert.Equal(t, `9/8 18:00:00.000  BLIZZARD_WORLD_MARKER_PLACED,564,8,123.45,-67.89`, placed)

	ts, _, matched, err := wotlk.ParseLine(placed)
	require.NoError(t, err)
	parsed, err := (&Parser{}).worldMarkerPlaced(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	marker, ok := parsed[0].(*messages.WorldMarker)
	require.True(t, ok)
	assert.Equal(t, uint32(564), marker.InstanceID)
	assert.Equal(t, int32(8), marker.Marker)
	assert.True(t, marker.Placed)
	assert.Equal(t, 123.45, marker.X)
	assert.Equal(t, -67.89, marker.Y)

	removed, err := reader.transform(`9/8/2026 12:01:00.000-6  WORLD_MARKER_REMOVED,564,8`)
	require.NoError(t, err)
	assert.Equal(t, `9/8 18:01:00.000  BLIZZARD_WORLD_MARKER_REMOVED,564,8`, removed)

	ts, _, matched, err = wotlk.ParseLine(removed)
	require.NoError(t, err)
	parsed, err = (&Parser{}).worldMarkerRemoved(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	marker, ok = parsed[0].(*messages.WorldMarker)
	require.True(t, ok)
	assert.Equal(t, uint32(564), marker.InstanceID)
	assert.Equal(t, int32(8), marker.Marker)
	assert.False(t, marker.Placed)

	removed, err = reader.transform(`9/8/2026 12:02:00.000-6  WORLD_MARKER_REMOVED,3`)
	require.NoError(t, err)
	ts, _, matched, err = wotlk.ParseLine(removed)
	require.NoError(t, err)
	parsed, err = (&Parser{}).worldMarkerRemoved(ts, matched, "")
	require.NoError(t, err)
	require.Len(t, parsed, 1)
	marker, ok = parsed[0].(*messages.WorldMarker)
	require.True(t, ok)
	assert.Zero(t, marker.InstanceID)
	assert.Equal(t, int32(3), marker.Marker)
	assert.False(t, marker.Placed)
}

func TestParseWorldMarkers(t *testing.T) {
	t.Parallel()

	input := strings.Join([]string{
		`9/8/2026 12:00:00.000-6  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,1.60.1,PROJECT_ID,18`,
		`9/8/2026 12:00:01.000-6  WORLD_MARKER_PLACED,564,8,123.45,-67.89`,
		`9/8/2026 12:00:02.000-6  WORLD_MARKER_REMOVED,564,8`,
	}, "\n")
	parser, err := New(context.Background(), slog.Default(), strings.NewReader(input), hermesProxyTestDB{}, hermesProxyTestDB{}, nil, "")
	require.NoError(t, err)

	var markers []*messages.WorldMarker
	for {
		batch, advanceErr := parser.Advance(context.Background())
		for _, msg := range batch {
			if marker, ok := msg.(*messages.WorldMarker); ok {
				markers = append(markers, marker)
			}
		}
		if advanceErr == io.EOF {
			break
		}
		require.NoError(t, advanceErr)
	}

	require.Len(t, markers, 2)
	assert.True(t, markers[0].Placed)
	assert.False(t, markers[1].Placed)
}

func TestParseV22PullAuras(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name      string
		raw       string
		spells    []chrondbc.SpellID
		wantError bool
	}{
		{name: "empty", raw: "[]"},
		// Shapes from the supplied Forever log, including the Shaman's flat list.
		{name: "flat single", raw: "[Player-6945-00073BEA,1328621,1]", spells: []chrondbc.SpellID{1328621}},
		{name: "flat multiple", raw: "[Player-6939-002DF622,1223030,1,Player-6939-002DF622,1223031,1,Player-6939-002DF622,415140,1,Player-6939-002DF622,408498,1,Player-6939-002DF622,436519,1]", spells: []chrondbc.SpellID{1223030, 1223031, 415140, 408498, 436519}},
		{name: "tuples", raw: "[(Player-6939-002DF622,1223030,[]),(Player-6939-002DF622,1223031,[])]", spells: []chrondbc.SpellID{1223030, 1223031}},
		{name: "missing stack", raw: "[Player-6945-00073BEA,1328621]", wantError: true},
		{name: "truncated second triple", raw: "[Player-6945-00073BEA,1328621,1,Player-6945-00073BEA]", wantError: true},
		{name: "invalid stack", raw: "[Player-6945-00073BEA,1328621,no]", wantError: true},
		{name: "invalid spell", raw: "[Player-6945-00073BEA,no,1]", wantError: true},
		{name: "invalid source", raw: "[not-a-guid,1328621,1]", wantError: true},
		{name: "invalid tuple", raw: "[(Player-6945-00073BEA)]", wantError: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			p := &Parser{}
			ts := time.Date(2026, 11, 10, 13, 0, 0, 0, time.UTC)
			target := guid.GUID(0x00001B25003AB261)
			got, err := p.parsePullAuras(ts, target, tc.raw)
			if tc.wantError {
				require.Error(t, err)
				require.Nil(t, got)
				return
			}
			require.NoError(t, err)
			require.Len(t, got, len(tc.spells))
			for i, aura := range got {
				assert.Equal(t, tc.spells[i], aura.SpellData.ID)
				assert.Equal(t, target, aura.Target)
				require.NotNil(t, aura.Source)
				assert.True(t, aura.Source.IsPlayer())
				assert.Equal(t, ts, aura.Date())
				assert.Equal(t, types.AuraStateAdded, aura.State)
			}
		})
	}
}

func TestV22EmptyAdvancedSnapshot(t *testing.T) {
	t.Parallel()

	r := newTransformReader(strings.NewReader(""))
	_, err := r.transform(`12/1/2026 12:00:00.000-8  COMBAT_LOG_VERSION,22,ADVANCED_LOG_ENABLED,1,BUILD_VERSION,1.60.1,PROJECT_ID,18`)
	require.NoError(t, err)
	const units = `,Player-57-00000001,"Caster--Normal-US",0x518,0x80000000,Player-57-00000002,"Target--Normal-US",0x518,0x80000000,`
	const empty = `0000000000000000,0000000000000000,0,0,0,0,0,0,0,0,-1,0,0,0,0.00,0.00,9219,0.0000,0,`
	for _, tc := range []struct{ event, spell, suffix, want string }{
		{"SPELL_DAMAGE", `51474,"Enlighten",0x2,`, "171,171,-1,2,0,0,0,nil,nil,nil,ST", "171,-1,2,0,0,0,nil,nil,nil"},
		{"SPELL_HEAL", `2050,"Lesser Heal",0x2,`, "40,52,12,0,nil", "52,12,0,nil"},
	} {
		line := "12/1/2026 12:00:01.000-8  " + tc.event + units + tc.spell + empty + tc.suffix
		got, err := r.transform(line)
		require.NoError(t, err)
		assert.True(t, strings.HasSuffix(got, tc.spell+tc.want), got)
		assert.NotContains(t, got, "\n")
		_, err = r.transform(strings.Replace(line, "0000000000000000", "Player-57-00000003", 1))
		require.ErrorContains(t, err, "does not match source or target")
	}
}

func TestSinglePlayerRealmID(t *testing.T) {
	t.Parallel()
	const cast = `12/1/2026 12:00:01.000-8  SPELL_CAST_SUCCESS,Player-57-00000001,"Caster--Normal-US",0x518,0,Player-57-00000002,"Target--Normal-US",0x518,0,686,"Shadow Bolt",0x20`
	const emote = `12/1/2026 12:00:01.000-8  EMOTE,"text,Player-58-00000002",nil`
	id, err := SinglePlayerRealmID([]byte(cast + "\n" + emote))
	require.NoError(t, err)
	require.Equal(t, int32(57), id)
	for _, bad := range []string{emote, strings.Replace(cast, "Player-57-", "Player-58-", 1), strings.ReplaceAll(cast, "Player-57-", "Player-65536-"), strings.ReplaceAll(cast, "Player-57-", "Player-0-")} {
		_, err := SinglePlayerRealmID([]byte(bad))
		require.Error(t, err)
	}
}
