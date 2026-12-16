package companion

import (
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realm"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realmclock"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
)

// dispatch routes a fully-assembled companion payload to the appropriate parser.
// The first character of the payload determines the message type.
func (p *Parser) dispatch(ts time.Time, payload string, ordinal uint64) ([]messages.Message, error) {
	if len(payload) == 0 {
		return nil, fmt.Errorf("empty payload")
	}

	switch payload[0] {
	case 'Z':
		return p.parseZone(ts, payload[1:])
	case 'H':
		return p.parseHeader(ts, payload[1:])
	case 'P':
		return p.parsePlayer(ts, payload[1:])
	case 'L':
		return p.parseLoot(ts, payload[1:])
	case 'M':
		return p.parseMeta(ts, payload[1:])
	case 'V':
		return p.parseVehicle(ts, payload[1:], ordinal)
	case 'R':
		return p.parseRaidGroup(ts, payload[1:])
	default:
		return nil, fmt.Errorf("unknown companion message type %q", string(payload[0]))
	}
}

// parseZone parses: Z:<name>,<instanceType>,<diffIdx>,<diffName>,<maxPlayers>,<dynDiff>,<isDynamic>,<mapID>,<lfgID>,<subZone>
func (p *Parser) parseZone(ts time.Time, data string) ([]messages.Message, error) {
	if len(data) == 0 || data[0] != ':' {
		return nil, fmt.Errorf("zone: missing colon prefix")
	}
	data = data[1:] // strip leading ':'

	// Split on comma. Some fields may be empty (e.g. diffName when none).
	parts := strings.Split(data, ",")
	if len(parts) < 8 {
		return nil, fmt.Errorf("zone: expected at least 8 fields, got %d", len(parts))
	}

	name := parts[0]
	instanceType := parts[1]

	mapID, err := strconv.ParseUint(parts[7], 10, 32)
	if err != nil {
		return nil, fmt.Errorf("zone: invalid mapID %q: %w", parts[7], err)
	}

	// Determine if this is an instance based on instanceType.
	isInstance := instanceType != "none" && instanceType != ""

	z := zone.Zone{
		Seen:         ts,
		Name:         strings.ToLower(name),
		MapID:        uint32(mapID),
		InstanceType: instanceType,
		IsInstance:   isInstance,
	}

	// Parse optional difficulty fields for zone extensions.
	if len(parts) >= 10 {
		z.DifficultyIndex, _ = strconv.Atoi(parts[2])
		z.DifficultyName = parts[3]
		z.MaxPlayers, _ = strconv.Atoi(parts[4])
		z.DifficultyName = normalizePlayerCountDifficulty(instanceType, z.DifficultyName, z.MaxPlayers)
		z.DynamicDifficulty, _ = strconv.Atoi(parts[5])
		z.SubZone = parts[9]
	}

	return []messages.Message{
		&messages.Zone{
			MessageBase: messages.Base(ts),
			Zone:        z,
		},
	}, nil
}

// normalizePlayerCountDifficulty replaces locale-specific plain raid-size labels
// such as "10 игроков" with the stable English value used by leaderboard cohorts.
// Qualified labels are left intact so information such as "(Heroic)" is not lost.
func normalizePlayerCountDifficulty(instanceType, difficultyName string, maxPlayers int) string {
	if instanceType != "raid" || maxPlayers <= 0 {
		return difficultyName
	}

	fields := strings.Fields(difficultyName)
	if len(fields) < 2 {
		return difficultyName
	}
	players, err := strconv.Atoi(fields[0])
	if err != nil || players != maxPlayers {
		return difficultyName
	}
	for _, r := range strings.Join(fields[1:], " ") {
		if unicode.IsLetter(r) || unicode.IsMark(r) || unicode.IsSpace(r) || r == '.' || r == '\'' || r == '-' {
			continue
		}
		return difficultyName
	}
	return fmt.Sprintf("%d Player", maxPlayers)
}

// ParseHeaderClock parses the optional clock fields from a companion header
// payload without the leading "H:". Legacy six-field headers return nil.
func ParseHeaderClock(data string) (*realmclock.Info, error) {
	parts := strings.Split(data, ",")
	if len(parts) < 8 {
		return nil, nil
	}

	localEpoch, err := strconv.ParseInt(parts[6], 10, 64)
	if err != nil {
		return nil, fmt.Errorf("header: invalid localEpoch %q: %w", parts[6], err)
	}
	utcOffsetMinutes, err := strconv.Atoi(parts[7])
	if err != nil {
		return nil, fmt.Errorf("header: invalid utcOffsetMin %q: %w", parts[7], err)
	}

	info := realmclock.FromUnixOffset(localEpoch, utcOffsetMinutes)
	return &info, nil
}

// parseHeader parses: H:<addonVersion>,<realm>,<locale>,<wowVersion>,<wowBuild>,<sessionId>
func (p *Parser) parseHeader(ts time.Time, data string) ([]messages.Message, error) {
	if len(data) == 0 || data[0] != ':' {
		return nil, fmt.Errorf("header: missing colon prefix")
	}
	data = data[1:]

	parts := strings.Split(data, ",")
	if len(parts) < 6 {
		return nil, fmt.Errorf("header: expected 6 fields, got %d", len(parts))
	}

	clock, err := ParseHeaderClock(data)
	if err != nil {
		return nil, err
	}
	if clock != nil {
		p.realmClock = clock
	}

	addonVersion := parts[0]
	p.addonVersion = addonVersion
	realmName := parts[1]
	// locale := parts[2] // Available but not stored yet
	wowVersion := parts[3]
	wowBuild, _ := strconv.Atoi(parts[4])
	sessionID := parts[5]

	result := []messages.Message{
		&messages.Realm{
			MessageBase: messages.Base(ts),
			Info: realm.Info{
				Seen:      ts,
				RealmName: realmName,
				Version:   wowVersion,
				Build:     wowBuild,
			},
		},
		&messages.Versions{
			MessageBase: messages.Base(ts),
			SessionID:   sessionID,
			Versions: map[string]string{
				"addon":                     addonVersion,
				"chronicle_companion_wotlk": addonVersion,
				"wow":                       wowVersion,
			},
		},
	}

	return result, nil
}

// parseVehicle parses: V<timestampMs>,<action>,<vehicleGuid>,<controllerGuid>,<vehicleName>,<controllerName>
func (p *Parser) parseVehicle(observedAt time.Time, data string, ordinal uint64) ([]messages.Message, error) {
	parts := strings.SplitN(data, ",", 6)
	if len(parts) != 6 {
		return nil, fmt.Errorf("vehicle: expected 6 fields, got %d", len(parts))
	}

	timestampMs, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		return nil, fmt.Errorf("vehicle: invalid timestamp %q: %w", parts[0], err)
	}

	var action messages.VehicleControlAction
	switch parts[1] {
	case "A":
		action = messages.VehicleControlAssign
	case "R":
		action = messages.VehicleControlRelease
	default:
		return nil, fmt.Errorf("vehicle: invalid action %q", parts[1])
	}

	if parts[2] == "" || parts[3] == "" {
		return nil, fmt.Errorf("vehicle: vehicle and controller GUIDs are required")
	}
	vehicleGUID, err := p.parseGUID(parts[2])
	if err != nil {
		return nil, fmt.Errorf("vehicle: invalid vehicle GUID %q: %w", parts[2], err)
	}
	controllerGUID, err := p.parseGUID(parts[3])
	if err != nil {
		return nil, fmt.Errorf("vehicle: invalid controller GUID %q: %w", parts[3], err)
	}

	effectiveAt := time.UnixMilli(timestampMs)
	return []messages.Message{
		&messages.VehicleControl{
			MessageBase:    messages.Base(effectiveAt),
			Action:         action,
			VehicleGUID:    vehicleGUID,
			ControllerGUID: controllerGUID,
			VehicleName:    parts[4],
			ControllerName: parts[5],
			ObservedAt:     observedAt,
			Ordinal:        ordinal,
		},
	}, nil
}

// parseRaidGroup parses: RG:<group1-slot1>,...,<group8-slot5>
// GUIDs are compact hexadecimal strings without a 0x prefix. Empty fields
// preserve unused slots and subgroup boundaries.
func (p *Parser) parseRaidGroup(ts time.Time, data string) ([]messages.Message, error) {
	if len(data) == 0 || data[0] != 'G' || len(data) < 2 || data[1] != ':' {
		return nil, fmt.Errorf("raid group: missing G: prefix")
	}

	fields := strings.Split(data[2:], ",")
	expectedFields := messages.RaidGroupCount * messages.RaidGroupSize
	if len(fields) != expectedFields {
		return nil, fmt.Errorf("raid group: expected %d fields, got %d", expectedFields, len(fields))
	}

	result := &messages.RaidGroup{MessageBase: messages.Base(ts)}
	for i, field := range fields {
		if field == "" {
			continue
		}

		value, err := strconv.ParseUint(field, 16, 64)
		if err != nil || value == 0 {
			return nil, fmt.Errorf("raid group: invalid GUID %q at field %d", field, i+1)
		}
		result.Groups[i/messages.RaidGroupSize][i%messages.RaidGroupSize] = p.canonicalGUID(guid.GUID(value))
	}

	p.sawRaidGroup = true
	return []messages.Message{result}, nil
}

// parseLoot parses: L<kind>,<quality>,<itemId>,<count>,<player>
// kind: L=loot, T=trade. For trades, player is "Giver>Receiver".
func (p *Parser) parseLoot(ts time.Time, data string) ([]messages.Message, error) {
	if len(data) == 0 {
		return nil, fmt.Errorf("loot: empty data")
	}

	// First char is the kind (L or T), followed by a comma, then the remaining fields.
	kind := data[0]
	if kind != 'L' && kind != 'T' {
		return nil, fmt.Errorf("loot: unknown kind %q", string(kind))
	}
	if len(data) < 2 || data[1] != ',' {
		return nil, fmt.Errorf("loot: expected comma after kind")
	}

	parts := strings.SplitN(data[2:], ",", 4)
	if len(parts) < 4 {
		return nil, fmt.Errorf("loot: expected 4 fields after kind, got %d", len(parts))
	}

	// parts[0] is quality — skipped, the frontend fetches it separately.
	itemID, err := strconv.ParseInt(parts[1], 10, 32)
	if err != nil {
		return nil, fmt.Errorf("loot: invalid itemId %q: %w", parts[1], err)
	}
	count, err := strconv.ParseInt(parts[2], 10, 32)
	if err != nil {
		return nil, fmt.Errorf("loot: invalid count %q: %w", parts[2], err)
	}
	player := parts[3]

	if kind == 'T' {
		// Trade: player field is "Giver>Receiver"
		tradeParts := strings.SplitN(player, ">", 2)
		if len(tradeParts) != 2 {
			return nil, fmt.Errorf("loot trade: expected Giver>Receiver, got %q", player)
		}
		return []messages.Message{
			&messages.LootTrade{
				MessageBase:    messages.Base(ts),
				FromPlayerName: tradeParts[0],
				ToPlayerName:   tradeParts[1],
				ItemID:         int32(itemID),
			},
		}, nil
	}

	return []messages.Message{
		&messages.Loot{
			MessageBase: messages.Base(ts),
			PlayerName:  player,
			ItemID:      int32(itemID),
			Quantity:    int32(count),
		},
	}, nil
}

// parseMeta parses: M<dirty>,<landed_0>,<landed_1>,...,<landed_9>
// Returns a CompanionStats message with dirty count and per-minute-bucket landed counts.
func (p *Parser) parseMeta(ts time.Time, data string) ([]messages.Message, error) {
	parts := strings.Split(data, ",")
	if len(parts) < 1 {
		return nil, fmt.Errorf("meta: empty data")
	}
	var stats messages.CompanionStats
	stats.MessageBase = messages.Base(ts)
	stats.Dirty, _ = strconv.Atoi(parts[0])
	for i := 1; i < len(parts) && i <= 10; i++ {
		stats.Buckets[i-1], _ = strconv.Atoi(parts[i])
	}
	return []messages.Message{&stats}, nil
}
