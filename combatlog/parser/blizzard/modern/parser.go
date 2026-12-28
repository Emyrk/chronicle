package modern

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/registry"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realmclock"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla"
	"github.com/Emyrk/chronicle/combatlog/parser/wotlk"
	wotlksynthetic "github.com/Emyrk/chronicle/combatlog/parser/wotlk/synthetic"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Gophercraft/core/i18n"
)

func readBaseYear(r io.Reader) (io.Reader, int, error) {
	reader := bufio.NewReader(r)
	var consumed bytes.Buffer
	for {
		line, err := reader.ReadString('\n')
		consumed.WriteString(line)
		trimmed := strings.TrimSpace(line)
		if trimmed != "" {
			idx := strings.Index(trimmed, "  ")
			if idx < 0 {
				return nil, 0, fmt.Errorf("modern Blizzard CLEU first record has no separator")
			}
			ts, parseErr := parseTimestamp(trimmed[:idx])
			if parseErr != nil {
				return nil, 0, parseErr
			}
			return io.MultiReader(bytes.NewReader(consumed.Bytes()), reader), ts.Year(), nil
		}
		if err != nil {
			if err == io.EOF {
				return nil, 0, fmt.Errorf("modern Blizzard CLEU log is empty")
			}
			return nil, 0, fmt.Errorf("read modern Blizzard CLEU header: %w", err)
		}
	}
}

// ReorderWindow is the maximum timestamp regression tolerated and repaired for
// modern Blizzard combat logs. The client can write encounter boundaries just
// before slightly older killing-blow events.
const ReorderWindow = 3 * time.Second

// Parser adapts modern Blizzard combat-log records to Chronicle's CLEU parser
// while retaining version-specific metadata such as gear and talent summaries.
type Parser struct {
	source *transformReader
	// playerRealms accumulates raw name/realm evidence in input order. It is not
	// yet used for event attribution or exposed to consumers.
	playerRealms map[guid.GUID]map[string]PlayerRealmInfo
	playerNames  map[guid.GUID]map[string]struct{}
	inner        *wotlk.Parser
	wowDB        gamedb.SpellFetcher
	talentTrees  *talents.TalentTreeData
	flavor       database.WoWFlavor
	guids        *guidNormalizer
	owners       map[guid.GUID]guid.GUID
	version      int
}

func New(ctx context.Context, logger *slog.Logger, r io.Reader, wowDB gamedb.GameDB, gear gamedb.GearResolver, reg *registry.Registry, format database.LogFormat) (*Parser, error) {
	r, year, err := readBaseYear(r)
	if err != nil {
		return nil, err
	}
	transformer := newTransformReader(r)
	// Allocate before wiring the reader so parser and transformer share the same
	// index even when the inner scanner buffers ahead. Other formats leave it nil.
	if format == database.LogFormatV22Cleu {
		if flavor, _ := parsectx.Flavor(ctx); flavor.Has(database.FlavorWoWForever) && reg != nil {
			transformer.zones.forever = &foreverZoneDetector{logger: logger, raids: foreverRaidZones(reg)}
		}
		transformer.playerRealms = make(map[guid.GUID]map[string]PlayerRealmInfo)
		transformer.playerNames = make(map[guid.GUID]map[string]struct{})
	}
	p, err := newParser(ctx, logger, transformer, wowDB, gear, reg)
	if err != nil {
		return nil, err
	}
	p.source = transformer
	p.guids = transformer.guids
	p.playerRealms = transformer.playerRealms
	p.playerNames = transformer.playerNames
	p.inner.SetBaseYear(year)
	switch format {
	case database.LogFormatV22Cleu:
		p.version = 22
		if meta, ok := parsectx.FromContext(ctx); ok && meta.Flavor.Has(database.FlavorOctoWoW) && meta.V22RealmName != "" {
			// Legacy Octo Armory IDs are the low 32 bits of the modern GUID.
			transformer.guids.stripPlayerRealm = true
			transformer.mappedRealm = meta.V22RealmName
		}
		p.inner.SetMaxTimestampRegression(ReorderWindow)
		p.inner.ExcludeEventFromTimestampOrdering("BLIZZARD_COMBAT_LOG_VERSION")
	case database.LogFormatV9Cleu:
		p.version = 9
	}
	return p, nil
}

// NewHermesProxy creates a parser for HermesProxy 1.14.2 combat logs. Their
// event payloads use Blizzard's v9 layout, while timestamps use the legacy
// month/day layout and ChronicleCompanion data is relayed through cast failures.
func NewHermesProxy(ctx context.Context, logger *slog.Logger, r io.Reader, wowDB gamedb.GameDB, gear gamedb.GearResolver, reg *registry.Registry) (*Parser, error) {
	return newLegacyV9Parser(ctx, logger, r, wowDB, gear, reg, false)
}

// NewCrusader253 creates a parser for Crusader Storm's 2.5.3 client. Like
// HermesProxy, it writes yearless timestamps and a 16-field advanced block,
// even with ADVANCED_LOG_ENABLED=0. Companion payloads are optional and use the
// same SPELL_CAST_FAILED framing as the 3.3.5a addon.
func NewCrusader253(ctx context.Context, logger *slog.Logger, r io.Reader, wowDB gamedb.GameDB, gear gamedb.GearResolver, reg *registry.Registry) (*Parser, error) {
	p, err := newLegacyV9Parser(ctx, logger, r, wowDB, gear, reg, true)
	if err != nil {
		return nil, err
	}
	// No input is consumed until Advance. Configure the shared normalizer before
	// it sees either combat events or embedded Companion player/pet-owner GUIDs.
	p.stripPlayerRealm()
	// Crusader reports Earth Shield and Lifebloom blooms as recipient heals.
	// Native damage supplies absorbed totals but no shield-caster attribution;
	// infer ownership from active shields, preserving the synthetic marker.
	// Native ZONE_CHANGE records make synthetic zone detection unnecessary.
	p.inner.ConfigureSynthetics(ctx, reg, wotlksynthetic.Options{
		CreditEarthShield: true,
		CreditLifebloom:   true,
		GenerateAbsorbs:   true,
		DetectZone:        false,
	})
	return p, nil
}

func newLegacyV9Parser(ctx context.Context, logger *slog.Logger, r io.Reader, wowDB gamedb.GameDB, gear gamedb.GearResolver, reg *registry.Registry, ignoreOverhealing bool) (*Parser, error) {
	transformer := newHermesProxyTransformReader(r)
	transformer.ignoreOverhealing = ignoreOverhealing
	p, err := newParser(ctx, logger, transformer, wowDB, gear, reg)
	if err != nil {
		return nil, err
	}
	p.source = transformer
	p.guids = transformer.guids
	p.version = 9
	// Both servers accept legacy clients whose character IDs omit the modern
	// realm component. Configure before events or Companion state are consumed.
	if p.flavor.Has(database.FlavorKronos) || p.flavor.Has(database.FlavorCrusaderStorm) {
		p.stripPlayerRealm()
	}
	return p, nil
}

// stripPlayerRealm keeps combat events and embedded Companion identities aligned.
// Only call before Advance, while neither parser has accumulated identity state.
func (p *Parser) stripPlayerRealm() {
	p.guids.stripPlayerRealm = true
	p.inner.SetGUIDNormalizer(guid.StripProxyPlayerRealm)
}

func newParser(ctx context.Context, logger *slog.Logger, r io.Reader, wowDB gamedb.GameDB, gear gamedb.GearResolver, reg *registry.Registry) (*Parser, error) {
	inner, err := wotlk.New(ctx, logger, r, wowDB, gear, reg)
	if err != nil {
		return nil, err
	}
	inner.ConfigureSynthetics(ctx, reg, wotlksynthetic.Options{
		CreditEarthShield: true,
		GenerateAbsorbs:   false,
		DetectZone:        false,
	})
	_, talentTrees := parsectx.DatasetTalents(ctx)
	flavor, _ := parsectx.Flavor(ctx)
	p := &Parser{
		inner:       inner,
		wowDB:       wowDB,
		talentTrees: talentTrees,
		flavor:      flavor,
		owners:      make(map[guid.GUID]guid.GUID),
	}
	inner.WithEventHook("BLIZZARD_COMBAT_LOG_VERSION", p.combatLogVersion)
	inner.WithEventHook("BLIZZARD_ZONE_CHANGE", p.zoneChange)
	inner.WithEventHook("BLIZZARD_COMBATANT_INFO", p.combatantInfo)
	inner.WithEventHook("BLIZZARD_SPELL_ABSORBED", p.spellAbsorbed)
	inner.WithEventHook("BLIZZARD_UNIT_OWNER", p.unitOwner)
	inner.WithEventHook("BLIZZARD_UNIT_POSITION", p.unitPosition)
	inner.WithEventHook("BLIZZARD_UNIT_RESOURCES", p.unitResources)
	inner.WithEventHook("BLIZZARD_ENCOUNTER_START", p.encounterStart)
	inner.WithEventHook("BLIZZARD_ENCOUNTER_END", p.encounterEnd)
	inner.WithEventHook("BLIZZARD_WORLD_MARKER_PLACED", p.worldMarkerPlaced)
	inner.WithEventHook("BLIZZARD_WORLD_MARKER_REMOVED", p.worldMarkerRemoved)
	return p, nil
}

// GUIDMappings returns a snapshot of the canonical Blizzard GUIDs observed so
// far and their legacy-compatible Chronicle representations. Callers can persist
// this dictionary without changing existing event and aggregation GUID fields.
func (p *Parser) GUIDMappings() []GUIDMapping {
	if p == nil || p.guids == nil {
		return nil
	}
	return p.guids.mappings()
}

func (p *Parser) Advance(ctx context.Context) ([]messages.Message, error) {
	msgs, err := p.inner.Advance(ctx)
	if err == nil || p.source == nil || !errors.Is(err, wotlk.ErrTimestampRegression) {
		return msgs, err
	}
	// Each transformer Read returns data from at most one physical line.
	line := p.source.sourceLine
	if line > 1 && p.source.lastMalformedLine == line-1 {
		return nil, fmt.Errorf("line %d: %w. Line %d is damaged. Check whether multiple game clients are writing to the same log", line, err, line-1)
	}
	return nil, fmt.Errorf("line %d: %w. Check for duplicate or out-of-order log sections", line, err)
}

func (p *Parser) Metrics() vanilla.Metrics {
	return p.inner.Metrics()
}

func (p *Parser) SetRealmClockInfo(info *realmclock.Info) {
	p.inner.SetRealmClockInfo(info)
}

func (p *Parser) SawRaidGroup() bool {
	return p.inner.SawRaidGroup()
}

func (p *Parser) DetailedTimes() map[string]time.Duration {
	return p.inner.DetailedTimes()
}

func (p *Parser) combatLogVersion(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	versionRaw := m.String()
	values := map[string]string{"combat_log": versionRaw}
	for m.Remain() >= 2 {
		key, value := strings.ToLower(m.String()), m.String()
		values[key] = value
	}
	if err := m.Error(); err != nil {
		return nil, err
	}
	version, err := strconv.Atoi(versionRaw)
	if err != nil {
		return nil, fmt.Errorf("parse Blizzard combat log version %q: %w", versionRaw, err)
	}
	p.version = version
	return []messages.Message{&messages.Versions{
		MessageBase: messages.Base(ts),
		Versions:    values,
	}}, nil
}

func (p *Parser) zoneChange(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	mapID := m.Uint32()
	name := m.String()
	instanceType := m.String()
	var copyID uint32
	if m.Remain() > 0 {
		copyID = m.Uint32()
	}
	if err := m.Error(); err != nil {
		return nil, err
	}
	return []messages.Message{&messages.Zone{
		MessageBase: messages.Base(ts),
		Zone: zone.Zone{
			Seen:         ts,
			Name:         strings.ToLower(name),
			MapID:        mapID,
			InstanceID:   mapID,
			CopyID:       copyID,
			InstanceType: instanceType,
			IsInstance:   instanceType != "0",
		},
	}}, nil
}

func (p *Parser) unitOwner(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	unit := m.Guid()
	owner := m.Guid()
	if err := m.Error(); err != nil {
		return nil, err
	}
	// The v22 owner field is also populated for temporary control such as Mind
	// Control. Only Pet GUIDs provide an unambiguous persistent ownership signal;
	// creature and vehicle control remains handled by the temporal possession and
	// vehicle-control systems.
	if !unit.IsPet() || !owner.IsPlayer() {
		return nil, nil
	}
	if p.owners == nil {
		p.owners = make(map[guid.GUID]guid.GUID)
	}
	if previous, ok := p.owners[unit]; ok && previous == owner {
		return nil, nil
	}
	p.owners[unit] = owner
	return []messages.Message{&messages.NewOwner{
		MessageBase: messages.Base(ts),
		Target:      unit,
		NewOwner:    owner,
	}}, nil
}

func (p *Parser) unitPosition(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	unit := m.Guid()
	parseFloat := func(name string) float64 {
		raw := m.String()
		value, err := strconv.ParseFloat(raw, 64)
		if err != nil {
			m.SetError(fmt.Errorf("parse unit position %s %q: %w", name, raw, err))
		}
		return value
	}
	x := parseFloat("x")
	y := parseFloat("y")
	mapID := m.Int32()
	facing := parseFloat("facing")
	if err := m.Error(); err != nil {
		return nil, err
	}
	return []messages.Message{&messages.UnitPosition{
		MessageBase: messages.Base(ts),
		Unit:        unit,
		X:           x,
		Y:           y,
		MapID:       mapID,
		Facing:      facing,
		HasFacing:   true,
	}}, nil
}

func (p *Parser) unitResources(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	unit := m.Guid()
	currentHealth := m.Int64()
	maximumHealth := m.Int64()
	absorb := m.Int32()
	powerType := wotlk.PowerTypeToResource(m.Int32())
	currentPower := m.Int32()
	maximumPower := m.Int32()
	attackPower := m.Int32()
	spellPower := m.Int32()
	armor := m.Int32()
	var unitLevel, averageItemLevel *int32
	if m.Remain() > 0 {
		levelOrItemLevel := m.Int32()
		if unit.IsPlayer() {
			averageItemLevel = &levelOrItemLevel
		} else {
			unitLevel = &levelOrItemLevel
		}
	}
	if err := m.Error(); err != nil {
		return nil, err
	}
	return []messages.Message{&messages.UnitResources{
		MessageBase:      messages.Base(ts),
		Unit:             unit,
		CurrentHealth:    currentHealth,
		MaximumHealth:    maximumHealth,
		Absorb:           absorb,
		PowerType:        powerType,
		CurrentPower:     currentPower,
		MaximumPower:     maximumPower,
		AttackPower:      attackPower,
		SpellPower:       spellPower,
		Armor:            armor,
		UnitLevel:        unitLevel,
		AverageItemLevel: averageItemLevel,
	}}, nil
}

func (p *Parser) encounterStart(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	encounterID := m.Int32()
	name := m.String()
	difficulty := m.Int32()
	groupSize := m.Int32()
	var instanceID uint32
	if m.Remain() > 0 {
		instanceID = m.Uint32()
	}
	if m.Remain() > 0 {
		_ = m.Int32()
	}
	if err := m.Error(); err != nil {
		return nil, err
	}
	return []messages.Message{&messages.EncounterBoundary{
		MessageBase: messages.Base(ts),
		Active:      true,
		EncounterID: encounterID,
		Name:        name,
		Difficulty:  difficulty,
		GroupSize:   groupSize,
		InstanceID:  instanceID,
	}}, nil
}

func (p *Parser) encounterEnd(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	encounterID := m.Int32()
	name := m.String()
	difficulty := m.Int32()
	groupSize := m.Int32()
	success := m.Int32() == 1
	if err := m.Error(); err != nil {
		return nil, err
	}
	return []messages.Message{&messages.EncounterBoundary{
		MessageBase: messages.Base(ts),
		Active:      false,
		EncounterID: encounterID,
		Name:        name,
		Difficulty:  difficulty,
		GroupSize:   groupSize,
		Success:     &success,
	}}, nil
}

func (p *Parser) worldMarkerPlaced(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	return p.worldMarker(ts, m, true)
}

func (p *Parser) worldMarkerRemoved(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	return p.worldMarker(ts, m, false)
}

func (p *Parser) worldMarker(ts time.Time, m *wotlk.Matched, placed bool) ([]messages.Message, error) {
	marker := &messages.WorldMarker{
		MessageBase: messages.Base(ts),
		Placed:      placed,
	}
	// Current clients only include the marker index when removing a marker.
	// Continue accepting the older instanceID,marker layout for compatibility.
	if placed || m.Remain() >= 2 {
		marker.InstanceID = m.Uint32()
	}
	marker.Marker = m.Int32()
	if placed {
		var err error
		marker.X, err = strconv.ParseFloat(m.String(), 64)
		if err != nil {
			return nil, fmt.Errorf("parse world marker x position: %w", err)
		}
		marker.Y, err = strconv.ParseFloat(m.String(), 64)
		if err != nil {
			return nil, fmt.Errorf("parse world marker y position: %w", err)
		}
	}
	if err := m.Error(); err != nil {
		return nil, err
	}
	return []messages.Message{marker}, nil
}

func (p *Parser) spellAbsorbed(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	attacker := m.Guid()
	target := m.Guid()
	damageSpellID := m.Int32()
	caster := m.Guid()
	absorbSpellID := m.Int32()
	absorbSpellName := m.String()
	absorbSchool := m.School()
	amount := m.Int32()
	if err := m.Error(); err != nil {
		return nil, err
	}

	var damageSpell *chrondbc.Spell
	if damageSpellID != 0 {
		damageSpell, _ = p.wowDB.Spell(context.Background(), chrondbc.SpellID(damageSpellID))
	}
	absorbSpell, _ := p.wowDB.Spell(context.Background(), chrondbc.SpellID(absorbSpellID))
	if absorbSpell == nil {
		absorbSpell = &chrondbc.Spell{ID: chrondbc.SpellID(absorbSpellID), Name_lang: i18n.GetEnglish(absorbSpellName)}
	}
	return []messages.Message{&messages.Absorbed{
		MessageBase:  messages.Base(ts),
		Attacker:     attacker,
		Target:       target,
		DamageSpell:  damageSpell,
		Caster:       caster,
		AbsorbSpell:  absorbSpell,
		AbsorbSchool: absorbSchool,
		Amount:       amount,
	}}, nil
}

func (p *Parser) combatantInfo(ts time.Time, m *wotlk.Matched, _ string) ([]messages.Message, error) {
	playerGUID := m.Guid()
	name := m.String()
	encoded := m.String()
	if err := m.Error(); err != nil {
		return nil, err
	}
	raw, err := base64.RawStdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, fmt.Errorf("decode Blizzard COMBATANT_INFO: %w", err)
	}
	fields := splitTopLevel(string(raw))
	if len(fields) < 27 {
		return nil, fmt.Errorf("blizzard COMBATANT_INFO has %d fields, need at least 27", len(fields))
	}

	var talents *combatant.Talents
	heroClass := types.HeroClassesUNKNOWN
	var gear []combatant.GearItem
	var pullAuras []*messages.Aura
	pullAurasKnown := false
	var v22 *combatant.CombatantInfoV22
	switch p.version {
	case 9:
		talents, err = parseTalentSummary(fields[24])
		if err != nil {
			return nil, err
		}
		gear = parseGear(fields[26])
	case 22:
		talentIndex, layoutErr := v22CombatantTalentIndex(fields)
		if layoutErr != nil {
			return nil, layoutErr
		}
		v22, err = parseV22CombatantInfo(fields, talentIndex, p.flavor)
		if err != nil {
			return nil, err
		}
		talents, heroClass, err = resolveV22Talents(fields[talentIndex], p.talentTrees)
		if err != nil {
			return nil, err
		}
		gear = parseGear(fields[talentIndex+2])
		if talentIndex+3 < len(fields) && strings.HasPrefix(fields[talentIndex+3], "[") {
			pullAurasKnown = true
			pullAuras, err = p.parsePullAuras(ts, playerGUID, fields[talentIndex+3])
			if err != nil {
				return nil, err
			}
		}
	default:
		return nil, fmt.Errorf("blizzard COMBATANT_INFO has unsupported combat log version %d", p.version)
	}
	var faction *types.HeroFaction
	if v22 != nil {
		faction = factionFromTeamID(v22.TeamID)
	}
	result := make([]messages.Message, 0, 1+len(pullAuras))
	result = append(result, &messages.Combatant{
		MessageBase: messages.Base(ts),
		Combatant: combatant.Combatant{
			Name:           stripRealm(name),
			Guid:           playerGUID,
			Seen:           ts,
			HeroClass:      heroClass,
			Gender:         -1,
			Race:           "Unknown",
			Faction:        faction,
			GearSetups:     gear,
			Talents:        talents,
			PullAurasKnown: pullAurasKnown,
			V22:            v22,
		},
	})
	for _, aura := range pullAuras {
		result = append(result, aura)
	}
	return result, nil
}

func factionFromTeamID(teamID int32) *types.HeroFaction {
	var faction types.HeroFaction
	switch teamID {
	case 0:
		faction = types.HeroFactionHorde
	case 1:
		faction = types.HeroFactionAlliance
	default:
		return nil
	}
	return &faction
}

func (p *Parser) parsePullAuras(ts time.Time, target guid.GUID, raw string) ([]*messages.Aura, error) {
	entries := splitTopLevel(strings.Trim(raw, "[]"))
	if len(entries) == 1 && entries[0] == "" {
		return nil, nil
	}
	if p.guids == nil {
		p.guids = newGUIDNormalizer()
	}

	// Forever also writes flat source/spell/stack triples instead of the
	// parenthesized entries used by other V22 logs.
	var auraFields [][]string
	if !strings.HasPrefix(entries[0], "(") {
		if len(entries)%3 != 0 {
			return nil, fmt.Errorf("invalid V22 flat pull aura list: expected source/spell/stack triples")
		}
		for i := 0; i < len(entries); i += 3 {
			if _, err := strconv.ParseUint(entries[i+2], 10, 32); err != nil {
				return nil, fmt.Errorf("parse V22 pull aura stack count %q: %w", entries[i+2], err)
			}
			auraFields = append(auraFields, entries[i:i+3])
		}
	} else {
		for _, entry := range entries {
			parts := splitTopLevel(strings.Trim(entry, "()"))
			if len(parts) < 2 {
				return nil, fmt.Errorf("invalid V22 pull aura %q", entry)
			}
			auraFields = append(auraFields, parts)
		}
	}

	result := make([]*messages.Aura, 0, len(auraFields))
	for _, parts := range auraFields {
		sourceRaw, err := p.guids.normalize(parts[0])
		if err != nil {
			return nil, fmt.Errorf("normalize V22 pull aura source %q: %w", parts[0], err)
		}
		source, err := guid.FromString(sourceRaw)
		if err != nil {
			return nil, fmt.Errorf("parse V22 pull aura source %q: %w", sourceRaw, err)
		}
		spellID, err := strconv.ParseInt(parts[1], 10, 32)
		if err != nil {
			return nil, fmt.Errorf("parse V22 pull aura spell ID %q: %w", parts[1], err)
		}

		spell := &chrondbc.Spell{ID: chrondbc.SpellID(spellID)}
		if p.wowDB != nil {
			if resolved, lookupErr := p.wowDB.Spell(context.Background(), spell.ID); lookupErr == nil && resolved != nil {
				spell = resolved
			}
		}
		var sourcePtr *guid.GUID
		if !source.IsZero() {
			sourcePtr = &source
		}
		result = append(result, &messages.Aura{
			MessageBase: messages.Base(ts),
			IsBuff:      true,
			Source:      sourcePtr,
			Target:      target,
			SpellName:   spell.Name_lang.String(),
			SpellData:   spell,
			Amount:      1,
			State:       types.AuraStateAdded,
			Transition:  messages.AuraTransitionApplied,
		})
	}
	return result, nil
}

func v22CombatantTalentIndex(fields []string) (int, error) {
	for index := 22; index+2 < len(fields); index++ {
		if strings.HasPrefix(fields[index], "[") &&
			strings.HasPrefix(fields[index+1], "(") &&
			strings.HasPrefix(fields[index+2], "[") {
			return index, nil
		}
	}
	return 0, fmt.Errorf("blizzard V22 COMBATANT_INFO has no talent/PvP/gear field sequence")
}

func parseV22CombatantInfo(fields []string, talentIndex int, flavor database.WoWFlavor) (*combatant.CombatantInfoV22, error) {
	if len(fields) <= 22 || talentIndex < 25 || talentIndex >= len(fields) {
		return nil, fmt.Errorf("blizzard V22 COMBATANT_INFO has invalid talent field index %d for %d fields", talentIndex, len(fields))
	}

	parse := func(index int, name string) (int32, error) {
		value, err := strconv.ParseInt(fields[index], 10, 32)
		if err != nil {
			return 0, fmt.Errorf("parse Blizzard V22 COMBATANT_INFO %s %q: %w", name, fields[index], err)
		}
		return int32(value), nil
	}

	info := &combatant.CombatantInfoV22{}
	dodgeOrSpirit := &info.Dodge
	if flavor.Has(database.FlavorWoWForever) {
		info.Spirit = new(int32)
		dodgeOrSpirit = info.Spirit
	}
	values := []struct {
		index int
		name  string
		dest  *int32
	}{
		{1, "team ID", &info.TeamID},
		{2, "strength", &info.Strength},
		{3, "agility", &info.Agility},
		{4, "stamina", &info.Stamina},
		{5, "intellect", &info.Intellect},
		{6, "dodge or spirit", dodgeOrSpirit},
		{7, "parry", &info.Parry},
		{8, "block", &info.Block},
		{9, "unknown stat", &info.UnknownStat},
		{10, "melee crit rating", &info.MeleeCritRating},
		{11, "ranged crit rating", &info.RangedCritRating},
		{12, "spell crit rating", &info.SpellCritRating},
		{13, "speed", &info.Speed},
		{14, "leech", &info.Leech},
		{15, "melee haste rating", &info.MeleeHasteRating},
		{16, "ranged haste rating", &info.RangedHasteRating},
		{17, "spell haste rating", &info.SpellHasteRating},
		{18, "avoidance", &info.Avoidance},
		{19, "mastery", &info.Mastery},
		{20, "damage done versatility", &info.DamageDoneVersatility},
		{21, "healing done versatility", &info.HealingDoneVersatility},
		{22, "damage taken versatility", &info.DamageTakenVersatility},
		{talentIndex - 2, "armor", &info.Armor},
		{talentIndex - 1, "spec ID", &info.SpecID},
	}
	for _, value := range values {
		parsed, err := parse(value.index, value.name)
		if err != nil {
			return nil, err
		}
		*value.dest = parsed
	}
	if talentIndex >= 26 {
		unknown, err := parse(talentIndex-3, "additional unknown stat")
		if err != nil {
			return nil, err
		}
		info.AdditionalUnknownStat = &unknown
	}
	return info, nil
}

type v22TalentSelection struct {
	nodeID      int32
	nodeEntryID int32
	rank        uint8
}

func resolveV22Talents(raw string, treeData *talents.TalentTreeData) (*combatant.Talents, types.HeroClasses, error) {
	selected, err := parseV22TalentSelections(raw)
	if err != nil || len(selected) == 0 || treeData == nil {
		return nil, types.HeroClassesUNKNOWN, err
	}

	var resolved *combatant.Talents
	resolvedClass := types.HeroClassesUNKNOWN
	for classID, classData := range treeData.Classes {
		candidate, ok := resolveV22ClassTalents(selected, classData)
		if !ok {
			continue
		}
		if resolved != nil {
			// Talent node IDs should identify one class. Treat ambiguous dataset
			// data as unavailable rather than attaching the wrong build or class.
			return nil, types.HeroClassesUNKNOWN, nil
		}
		resolved = candidate
		resolvedClass = heroClassFromID(classID)
	}
	return resolved, resolvedClass, nil
}

func heroClassFromID(classID int32) types.HeroClasses {
	switch classID {
	case 1:
		return types.HeroClassesWARRIOR
	case 2:
		return types.HeroClassesPALADIN
	case 3:
		return types.HeroClassesHUNTER
	case 4:
		return types.HeroClassesROGUE
	case 5:
		return types.HeroClassesPRIEST
	case 6:
		return types.HeroClassesDEATHKNIGHT
	case 7:
		return types.HeroClassesSHAMAN
	case 8:
		return types.HeroClassesMAGE
	case 9:
		return types.HeroClassesWARLOCK
	case 11:
		return types.HeroClassesDRUID
	default:
		return types.HeroClassesUNKNOWN
	}
}

func parseV22TalentSelections(raw string) ([]v22TalentSelection, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw == "[]" || raw == "nil" {
		return nil, nil
	}

	entries := splitTopLevel(strings.Trim(raw, "[]"))
	selected := make([]v22TalentSelection, 0, len(entries))
	for _, entry := range entries {
		parts := splitTopLevel(strings.Trim(entry, "()"))
		if len(parts) != 3 {
			return nil, fmt.Errorf("invalid V22 talent selection %q", entry)
		}
		nodeID, err := strconv.ParseInt(parts[0], 10, 32)
		if err != nil {
			return nil, fmt.Errorf("parse V22 talent node ID %q: %w", parts[0], err)
		}
		nodeEntryID, err := strconv.ParseInt(parts[1], 10, 32)
		if err != nil {
			return nil, fmt.Errorf("parse V22 talent node entry ID %q: %w", parts[1], err)
		}
		rank, err := strconv.ParseUint(parts[2], 10, 8)
		if err != nil {
			return nil, fmt.Errorf("parse V22 talent rank %q: %w", parts[2], err)
		}
		selected = append(selected, v22TalentSelection{
			nodeID:      int32(nodeID),
			nodeEntryID: int32(nodeEntryID),
			rank:        uint8(rank),
		})
	}
	return selected, nil
}

func resolveV22ClassTalents(selected []v22TalentSelection, classData talents.ClassTalentData) (*combatant.Talents, bool) {
	type location struct {
		tree  int
		entry talents.TalentEntry
	}
	byNode := make(map[int32]location)
	result := &combatant.Talents{}
	for _, tab := range classData.Tabs {
		tree := int(tab.OrderIndex)
		if tree < 0 || tree >= len(result.Trees) {
			continue
		}
		result.TabNames[tree] = tab.Name
		for _, entry := range tab.Talents {
			if entry.TabIndex < 0 {
				continue
			}
			needed := int(entry.TabIndex) + 1
			if len(result.Trees[tree]) < needed {
				result.Trees[tree] = append(result.Trees[tree], make([]uint8, needed-len(result.Trees[tree]))...)
			}
			byNode[entry.ID] = location{tree: tree, entry: entry}
		}
	}

	for _, selection := range selected {
		loc, ok := byNode[selection.nodeID]
		if !ok || !containsInt32(loc.entry.TraitNodeEntryIDs, selection.nodeEntryID) ||
			selection.rank == 0 || int32(selection.rank) > loc.entry.MaxRank {
			return nil, false
		}
		index := int(loc.entry.TabIndex)
		previous := result.Trees[loc.tree][index]
		result.Trees[loc.tree][index] = selection.rank
		result.Summary[loc.tree] -= previous
		result.Summary[loc.tree] += selection.rank
	}
	return result, true
}

func containsInt32(values []int32, want int32) bool {
	for _, value := range values {
		if value == want {
			return true
		}
	}
	return false
}

func parseTalentSummary(raw string) (*combatant.Talents, error) {
	parts := splitTopLevel(strings.Trim(raw, "()"))
	if len(parts) != 3 {
		return nil, fmt.Errorf("invalid v9 talent summary %q", raw)
	}
	result := &combatant.Talents{}
	for i, part := range parts {
		value, err := strconv.ParseUint(part, 10, 8)
		if err != nil {
			return nil, fmt.Errorf("parse v9 talent summary %q: %w", raw, err)
		}
		result.Summary[i] = uint8(value)
	}
	return result, nil
}

func parseGear(raw string) []combatant.GearItem {
	entries := splitTopLevel(strings.Trim(raw, "[]"))
	if len(entries) == 1 && entries[0] == "" {
		return nil
	}
	gear := make([]combatant.GearItem, 0, len(entries))
	for _, entry := range entries {
		parts := splitTopLevel(strings.Trim(entry, "()"))
		if len(parts) < 2 {
			gear = append(gear, combatant.GearItem{})
			continue
		}
		itemID, _ := strconv.Atoi(parts[0])
		itemLevel, _ := strconv.Atoi(parts[1])
		item := combatant.GearItem{ItemID: itemID, ItemLevel: itemLevel}
		if len(parts) >= 3 {
			enchants := parseGearTuple(parts[2])
			if len(enchants) > 0 && enchants[0] != 0 {
				item.EnchantID = &enchants[0]
			}
			if len(enchants) > 1 && enchants[1] != 0 {
				item.TempEnchantID = &enchants[1]
			}
		}
		if len(parts) >= 4 {
			item.BonusIDs = parseGearTuple(parts[3])
		}
		if len(parts) >= 5 {
			gems := parseGearTuple(parts[4])
			if len(gems) >= 2 {
				item.Gems = make([]combatant.GearGem, 0, len(gems)/2)
				for index := 0; index+1 < len(gems); index += 2 {
					item.Gems = append(item.Gems, combatant.GearGem{
						ItemID:    gems[index],
						ItemLevel: gems[index+1],
					})
				}
			}
		}
		gear = append(gear, item)
	}
	return gear
}

func parseGearTuple(raw string) []int {
	parts := splitTopLevel(strings.Trim(raw, "()"))
	if len(parts) == 1 && parts[0] == "" {
		return nil
	}
	values := make([]int, 0, len(parts))
	for _, part := range parts {
		value, err := strconv.Atoi(part)
		if err != nil {
			return nil
		}
		values = append(values, value)
	}
	return values
}

func stripRealm(name string) string {
	// Forever encodes character-name components and realm components with the
	// same separator. Regional realms end in a region code, while beta realms
	// use a trailing separator, for example First-Last-Roleplay-US and
	// Character-ClassicBetaPvE-.
	name = strings.TrimSuffix(name, "-")
	parts := strings.Split(name, "-")
	realmParts := 1
	if len(parts) > 0 {
		switch parts[len(parts)-1] {
		case "US", "EU", "KR", "TW", "CN":
			realmParts = 2
		}
	}
	if len(parts) <= realmParts {
		return name
	}
	// OctoWoW leaves an empty surname before the regional realm.
	return strings.TrimRight(strings.Join(parts[:len(parts)-realmParts], " "), " ")
}

var _ interface {
	Advance(context.Context) ([]messages.Message, error)
} = (*Parser)(nil)
