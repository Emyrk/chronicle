package vanilla

import (
	"strings"

	"github.com/Emyrk/chronicle/combatlog/parser/playerposition"
	"github.com/Emyrk/chronicle/combatlog/parser/types/castv2"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatcount"
	"github.com/Emyrk/chronicle/combatlog/parser/types/loot"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realm"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realmclock"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitdied"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
)

// Fast literal gates: cheap pre-checks of literals that MUST appear in a line
// for the corresponding regex to match. A gate returning false means the regex
// cannot match, so the matcher can be skipped without running its regex.
// Gates must be strictly NECESSARY conditions of the regex they guard: a line
// missing a gated literal can never match the guarded regex, so skipping it
// never changes which matcher accepts a line.

func containsAll(s string, subs ...string) bool {
	for _, sub := range subs {
		if !strings.Contains(s, sub) {
			return false
		}
	}
	return true
}

func containsAny(s string, subs ...string) bool {
	for _, sub := range subs {
		if strings.Contains(s, sub) {
			return true
		}
	}
	return false
}

func isDigit(b byte) bool { return b >= '0' && b <= '9' }

func isASCIILetter(b byte) bool { return (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') }

// forDigitsDot is a necessary condition of regexes ending in ` for (\d+)\.`:
// some " for " in the line must be followed by digits and then a '.'. The
// digit run must be maximal: backtracking \d+ can only end on a digit, never
// on the required dot.
func forDigitsDot(s string) bool {
	for {
		i := strings.Index(s, " for ")
		if i < 0 {
			return false
		}
		j := i + 5
		if j < len(s) && isDigit(s[j]) {
			for j < len(s) && isDigit(s[j]) {
				j++
			}
			if j < len(s) && s[j] == '.' {
				return true
			}
		}
		// Keep scanning: a later " for " (which may overlap this one) can
		// still carry the digits.
		s = s[i+1:]
	}
}

// forDigitsSchool is a necessary condition of regexes ending in
// ` for (\d+) ([a-zA-Z]+) damage\.`: some " for " must be followed by digits,
// one space, letters and immediately " damage.". Both the digit run and the
// letter run must be maximal for the same backtracking reason as above.
func forDigitsSchool(s string) bool {
	for {
		i := strings.Index(s, " for ")
		if i < 0 {
			return false
		}
		j := i + 5
		if j < len(s) && isDigit(s[j]) {
			for j < len(s) && isDigit(s[j]) {
				j++
			}
			if j < len(s) && s[j] == ' ' {
				k := j + 1
				for k < len(s) && isASCIILetter(s[k]) {
					k++
				}
				if k > j+1 && strings.HasPrefix(s[k:], " damage.") {
					return true
				}
			}
		}
		s = s[i+1:]
	}
}

func hasPrefixGate(prefix string) func(content string) bool {
	return func(content string) bool { return strings.HasPrefix(content, prefix) }
}

type gateEntry struct {
	// gate is a strictly necessary condition of the matcher's regex; nil
	// means the matcher always runs (when its wrapper invokes it).
	gate func(content string) bool
	// onlyRaw marks OnlyRaw-wrapped matchers. Their gate is consulted only
	// when the OnlyRaw wrapper would invoke the matcher (raw or unknown
	// context); for a non-raw context the wrapper itself returns its skip
	// message before any gate could matter.
	onlyRaw bool
}

// gateTable holds one entry per matcher, in the exact order of the matchers
// slice built in ParseContent (parser.go). Changing the matcher order there
// requires changing this table with it; ParseContent panics if the two fall
// out of sync.
var gateTable = []gateEntry{
	{gate: hasPrefixGate(combatant.PrefixCombatant)},
	{gate: hasPrefixGate(unitinfo.PrefixUnitInfo)},
	{gate: hasPrefixGate(zone.PrefixZone)},
	{gate: hasPrefixGate(castv2.PrefixCast), onlyRaw: true},
	{gate: hasPrefixGate(loot.PrefixLoot)},
	{gate: hasPrefixGate(combatcount.PrefixCombatCount)},
	{gate: hasPrefixGate(realm.PrefixRealmInfo)},
	{gate: hasPrefixGate(unitdied.PrefixUnitDied)},
	{gate: hasPrefixGate(playerposition.PrefixPlayerPosition)},
	{gate: hasPrefixGate(realmclock.PrefixClockInfo)},
	// ReBugDamageSpellHitOrCrit: (.+[^\s])\s's (cr|h)its (.+[^\s]) for (\d+)\.
	{gate: func(c string) bool {
		return containsAll(c, "'s ", "its ") && forDigitsDot(c)
	}, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, " begins to ") }, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " from ", "'s ") && containsAny(c, " gains ", " loses ")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " from ") && containsAny(c, " gains ", " loses ")
	}, onlyRaw: true},
	// ReDamageSpellHitOrCrit: ... for (\d+)\.
	{gate: func(c string) bool {
		return containsAll(c, "'s ", "its ") && forDigitsDot(c)
	}, onlyRaw: true},
	// ReDamageSpellHitOrCritSchool: ... for (\d+) ([a-zA-Z]+) damage\.
	{gate: func(c string) bool {
		return containsAll(c, "'s ", "its ") && forDigitsSchool(c)
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " suffers ", " damage from ", "'s ")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " reflects ", " damage to ")
	}, onlyRaw: true},
	// ReDamageHitOrCrit: (.+[^\s]) (cr|h)its (.+[^\s]) for (\d+)\.
	{gate: func(c string) bool {
		return containsAll(c, "its ") && forDigitsDot(c)
	}, onlyRaw: true},
	// ReDamageHitOrCritSchool: ... for (\d+) ([a-zA-Z]+) damage\.
	{gate: func(c string) bool {
		return containsAll(c, "its ") && forDigitsSchool(c)
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " heals ", " for ", "'s ")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return strings.Contains(c, ").") && containsAny(c, " gains ", " is afflicted by ")
	}, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, "fades from ") }, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, "'s ", " causes ", " damage.")
	}, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, "'s ", " misse") }, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, "'s ", " was ", " by ") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " is absorbed by ") }, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, " absorbs ", "'s ") }, onlyRaw: true},
	{gate: func(c string) bool {
		return strings.Contains(c, " is reflected back by ")
	}, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, " resists ", "'s ") }, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, " fails. ", " is immune.") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " misses ") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " attacks. ") }, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " attacks. ", " all the damage.")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " attacks but ", " is immune.")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " on ", ": ") && containsAny(c, " casts ", " performs ")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return strings.Contains(c, " on ") && containsAny(c, " casts ", " performs ")
	}, onlyRaw: true},
	{gate: func(c string) bool { return containsAny(c, " casts ", " performs ") }, onlyRaw: true},
	{gate: func(c string) bool {
		return strings.Contains(c, " dies, honorable kill Rank: ")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAny(c, " dies.", " is destroyed.")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return strings.Contains(c, " experience.") && containsAny(c, " dies, ", " is destroyed, ")
	}, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " is slain by ") }, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, " is removed.", "'s ") }, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, " interrupts ", "'s ") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " creates ") }, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " gains ", " extra attack", " through ")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, " falls and loses ", " health.")
	}, onlyRaw: true},
	{gate: func(c string) bool {
		return containsAll(c, "'s equipped items suffer a ", "% durability loss")
	}, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " uses ") }, onlyRaw: true},
	{gate: func(c string) bool { return containsAll(c, " drains ", " Mana from ") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " reputation has ") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, "'s pet begins eating a ") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " is killed by ") }, onlyRaw: true},
	{gate: func(c string) bool {
		return strings.Contains(c, " health for swimming in lava.")
	}, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " was resisted.") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " is immune to ") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " happiness.") }, onlyRaw: true},
	{gate: func(c string) bool { return strings.Contains(c, " is dismissed.") }, onlyRaw: true},}
