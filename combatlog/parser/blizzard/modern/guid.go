package modern

import (
	"fmt"
	"hash/fnv"
	"sort"
	"strconv"
	"strings"

	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

const (
	legacyObjectHigh   = uint64(0xF110)
	legacyCreatureHigh = uint64(0xF130)
	legacyPetHigh      = uint64(0xF140)
	legacyVehicleHigh  = uint64(0xF150)
)

// GUIDMapping links the canonical Blizzard GUID to Chronicle's legacy-compatible
// 64-bit representation. Canonical is the identity authority; Compatibility is
// retained for existing parser, storage, API, and frontend consumers.
type GUIDMapping struct {
	Canonical     string
	Compatibility guid.GUID
}

// guidNormalizer converts Blizzard's modern string GUIDs into Chronicle's
// legacy 64-bit GUID representation. Player GUIDs retain the server component
// unless realm stripping is enabled for legacy-client compatibility. World-object
// GUIDs preserve the entity type and template entry, with a per-log unique
// 24-bit identity initially derived from the complete modern GUID.
type guidNormalizer struct {
	// Strip the modern player realm component when the server uses the same
	// character IDs across native legacy and proxy clients. Realm identity is
	// stored separately by Chronicle.
	stripPlayerRealm bool
	rawToValue       map[string]uint64
	valueToRaw       map[uint64]string
}

func newGUIDNormalizer() *guidNormalizer {
	return &guidNormalizer{
		rawToValue: make(map[string]uint64),
		valueToRaw: make(map[uint64]string),
	}
}

func (n *guidNormalizer) mappings() []GUIDMapping {
	result := make([]GUIDMapping, 0, len(n.rawToValue))
	for canonical, compatibility := range n.rawToValue {
		result = append(result, GUIDMapping{
			Canonical:     canonical,
			Compatibility: guid.GUID(compatibility),
		})
	}
	sort.Slice(result, func(i, j int) bool {
		return result[i].Canonical < result[j].Canonical
	})
	return result
}

func hash24(raw string) uint32 {
	h := fnv.New32a()
	_, _ = h.Write([]byte(raw))
	return h.Sum32() & 0xFFFFFF
}

func (n *guidNormalizer) normalize(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw == "nil" || raw == "0000000000000000" || raw == "0x0000000000000000" {
		return "0x0000000000000000", nil
	}
	if strings.HasPrefix(raw, "0x") {
		if n.stripPlayerRealm {
			id, err := guid.FromString(raw)
			if err != nil {
				return "", err
			}
			return guid.StripProxyPlayerRealm(id).String(), nil
		}
		return raw, nil
	}

	if existing, ok := n.rawToValue[raw]; ok {
		return fmt.Sprintf("0x%016X", existing), nil
	}

	parts := strings.Split(raw, "-")
	var value uint64
	switch parts[0] {
	case "Player":
		if len(parts) != 3 {
			return "", fmt.Errorf("invalid player GUID %q", raw)
		}
		server, err := strconv.ParseUint(parts[1], 10, 16)
		if err != nil {
			return "", fmt.Errorf("parse player server in %q: %w", raw, err)
		}
		id, err := strconv.ParseUint(parts[2], 16, 32)
		if err != nil {
			return "", fmt.Errorf("parse player id in %q: %w", raw, err)
		}
		value = server<<32 | id
		if n.stripPlayerRealm {
			value = id
		}
		if existing, occupied := n.valueToRaw[value]; occupied && existing != raw {
			return "", fmt.Errorf("blizzard GUID %q conflicts with %q", raw, existing)
		}
		n.rawToValue[raw] = value
		n.valueToRaw[value] = raw

	case "Creature", "Pet", "Vehicle", "GameObject", "Corpse":
		if len(parts) < 7 {
			return "", fmt.Errorf("invalid world GUID %q", raw)
		}
		entry, err := strconv.ParseUint(parts[len(parts)-2], 10, 24)
		if err != nil {
			return "", fmt.Errorf("parse entry in %q: %w", raw, err)
		}
		if _, err := strconv.ParseUint(parts[len(parts)-1], 16, 40); err != nil {
			return "", fmt.Errorf("parse spawn in %q: %w", raw, err)
		}
		high := legacyCreatureHigh
		switch parts[0] {
		case "Pet":
			high = legacyPetHigh
		case "Vehicle":
			high = legacyVehicleHigh
		case "GameObject":
			high = legacyObjectHigh
		case "Corpse":
			// Corpse GUIDs identify a player's corpse but do not retain the player
			// GUID. Treat them as objects so they cannot be mistaken for players.
			high = legacyObjectHigh
		}
		// A modern world GUID needs more than 64 bits if stored losslessly. Keep
		// Chronicle's 16-bit type and 24-bit template entry, then allocate the
		// remaining 24-bit identity within this log. Start from a hash of the
		// complete GUID and probe forward if another GUID already owns that slot.
		// This distinguishes spawns whose modern IDs differ only above 24 bits
		// without making parsing probabilistically fail on a hash collision.
		prefix := high<<48 | entry<<24
		start := hash24(raw)
		for offset := uint32(0); offset < 1<<24; offset++ {
			candidate := prefix | uint64((start+offset)&0xFFFFFF)
			if _, occupied := n.valueToRaw[candidate]; occupied {
				continue
			}
			n.rawToValue[raw] = candidate
			n.valueToRaw[candidate] = raw
			return fmt.Sprintf("0x%016X", candidate), nil
		}
		return "", fmt.Errorf("exhausted legacy GUID identities for %q", raw)

	default:
		return "", fmt.Errorf("unsupported Blizzard GUID %q", raw)
	}

	return fmt.Sprintf("0x%016X", value), nil
}
