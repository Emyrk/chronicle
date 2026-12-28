package modern

import (
	"bufio"
	"bytes"
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/Emyrk/chronicle/combatlog/parser/common/logscanner"
)

// DominantEngagedRealm returns the realm shared by the largest number of unique
// players who appear in combat records while an encounter is active.
func DominantEngagedRealm(data []byte) string {
	return dominantEngagedRealm(data, false)
}

// V22UploadRealm excludes ambiguous shared-client logs before realm lookup.
func V22UploadRealm(data []byte) string {
	return dominantEngagedRealm(data, true)
}

// Both observed OctoWoW realms report Forever's Normal-US label.
// Reject these on the name-only path, never use them to select a realm.
func ambiguousV22Player(guid string) bool {
	return strings.HasPrefix(guid, "Player-57-") || strings.HasPrefix(guid, "Player-58-")
}

func dominantEngagedRealm(data []byte, v22Upload bool) string {
	engaged := make(map[string]string)
	fallback := make(map[string]string)
	inEncounter := false
	scanner := bufio.NewScanner(bytes.NewReader(data))
	for scanner.Scan() {
		line := scanner.Text()
		idx := strings.Index(line, "  ")
		if idx < 0 {
			continue
		}
		fields := splitTopLevel(line[idx+2:])
		if len(fields) == 0 {
			continue
		}
		switch fields[0] {
		case "ENCOUNTER_START":
			inEncounter = true
			continue
		case "ENCOUNTER_END":
			inEncounter = false
			continue
		case "COMBAT_LOG_VERSION", "ZONE_CHANGE", "MAP_CHANGE", "COMBATANT_INFO", "EMOTE":
			continue
		}
		if len(fields) < 9 {
			continue
		}
		// Check both sides before voting so mixed logs cannot route by majority.
		if v22Upload && (ambiguousV22Player(fields[1]) || ambiguousV22Player(fields[5])) {
			return ""
		}
		recordPlayerRealm(fallback, fields[1], fields[2])
		recordPlayerRealm(fallback, fields[5], fields[6])
		if inEncounter {
			recordPlayerRealm(engaged, fields[1], fields[2])
			recordPlayerRealm(engaged, fields[5], fields[6])
		}
	}
	if len(engaged) == 0 {
		engaged = fallback
	}
	counts := make(map[string]int)
	for _, realm := range engaged {
		counts[realm]++
	}
	type candidate struct {
		name  string
		count int
	}
	candidates := make([]candidate, 0, len(counts))
	for name, count := range counts {
		candidates = append(candidates, candidate{name: name, count: count})
	}
	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].count != candidates[j].count {
			return candidates[i].count > candidates[j].count
		}
		return candidates[i].name < candidates[j].name
	})
	if len(candidates) == 0 {
		return ""
	}
	return candidates[0].name
}

func recordPlayerRealm(players map[string]string, rawGUID, quotedName string) {
	if !strings.HasPrefix(rawGUID, "Player-") {
		return
	}
	name := strings.TrimSuffix(strings.Trim(quotedName, "\""), "-")
	parts := strings.Split(name, "-")
	if len(parts) < 2 {
		return
	}
	if len(parts) == 2 {
		players[rawGUID] = parts[1]
		return
	}
	players[rawGUID] = strings.Join(parts[len(parts)-2:], "-")
}

// SinglePlayerRealmID checks the whole log before dropping player realm bits.
// A majority vote could merge distinct characters across realms.
func SinglePlayerRealmID(data []byte) (int32, error) {
	var id int32
	scanner := logscanner.New(bytes.NewReader(data))
	for scanner.Scan() {
		_, event, ok := strings.Cut(scanner.Text(), "  ")
		if !ok {
			continue
		}
		for _, field := range splitTopLevel(event) {
			player, ok := strings.CutPrefix(field, "Player-")
			if !ok {
				continue
			}
			raw, _, ok := strings.Cut(player, "-")
			n, err := strconv.ParseUint(raw, 10, 16)
			if !ok || err != nil || n == 0 {
				return 0, fmt.Errorf("invalid player realm ID")
			}
			if id != 0 && id != int32(n) {
				return 0, fmt.Errorf("OctoWoW log contains multiple player realms")
			}
			id = int32(n)
		}
	}
	if err := scanner.Err(); err != nil {
		return 0, err
	}
	if id == 0 {
		return 0, fmt.Errorf("no OctoWoW player realm ID found")
	}
	return id, nil
}
