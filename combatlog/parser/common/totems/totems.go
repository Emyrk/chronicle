package totems

import (
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

// Flavor selects verified totem mechanics without coupling this low-level
// registry to database (which depends on unit naming and therefore totems).
type Flavor uint8

const (
	FlavorDefault Flavor = iota
	FlavorForever
)

type Totem struct {
	ID             uint32
	Name           string
	NormalDuration time.Duration
	// Modifier is a factor which can be applied to the totem's duration from
	// any source. Such as Totemic Mastery talent.
	Modifier   float64
	StaticBump time.Duration
}

func (tot Totem) MaxDuration() time.Duration {
	// TODO: Idk how the static bump interacts with the modifier. This is a guess.
	modified := float64(tot.NormalDuration) * (1 + tot.Modifier)
	return time.Duration(modified) + tot.StaticBump
}

// IsTotem uses the shared baseline, suitable for name and identity lookups.
// Duration-sensitive callers should use IsTotemForFlavor.
func IsTotem(id guid.GUID) (Totem, bool) {
	return IsTotemForFlavor(id, FlavorDefault)
}

func IsTotemForFlavor(id guid.GUID, flavor Flavor) (Totem, bool) {
	if !id.IsCreature() {
		return Totem{}, false
	}
	entry, ok := id.GetEntry()
	if !ok {
		return Totem{}, false
	}
	return EntryIsTotemForFlavor(entry, flavor)
}

// EntryIsTotem uses the shared baseline. Use EntryIsTotemForFlavor for durations.
func EntryIsTotem(entry uint32) (Totem, bool) {
	return EntryIsTotemForFlavor(entry, FlavorDefault)
}

func EntryIsTotemForFlavor(entry uint32, flavor Flavor) (Totem, bool) {
	totem, exists := totems[entry]
	// Wowhead's Forever spell tooltips for 10479 and 10601 specify five
	// minutes, versus two minutes in Classic. Return a copy so one parser's
	// flavor cannot mutate the shared baseline used by another parser.
	if exists && flavor == FlavorForever && (entry == 7413 || entry == 7469) {
		totem.NormalDuration = 5 * time.Minute
	}
	return totem, exists
}

var totems = make(map[uint32]Totem)

const (
	modifierTotemicMastery = 0.2

	staticEarthfurySetBump = time.Second * 15
	improvedFireTotems     = time.Second
)

func init() {
	// ClassicDB spells 11086 and 11899 summon these NPC wards for 20 and
	// 30 seconds respectively. Player talent/equipment modifiers do not apply.
	register("Ward of Zum'rah", 0, variant{id: 7785, duration: 20 * time.Second})
	register("Greater Healing Ward", 0, variant{id: 8179, duration: 30 * time.Second})

	// ClassicDB spell 24262 summons entry 15112 for 240 seconds. No player
	// talent or equipment duration modifiers apply to this encounter totem.
	register("Brain Wash Totem", 0, variant{id: 15112, duration: 240 * time.Second})

	// Verified ranks only: spells 10408, 25908 and 10627 have duration index 4
	// (120 seconds) in Turtle Spell.dbc, matching ClassicDB's two-minute duration.
	register("Stoneskin Totem", modifierTotemicMastery,
		variant{id: 5873, duration: 120 * time.Second}, // Rank I, spell 8071
		variant{id: 5919, duration: 120 * time.Second}, // Rank II, ClassicDB spell 8154
		variant{id: 5920, duration: 120 * time.Second}, // Rank III
		variant{id: 7368, duration: 120 * time.Second}) // Rank VI
	register("Tranquil Air Totem", modifierTotemicMastery,
		variant{id: 15803, duration: 120 * time.Second})
	register("Grace of Air Totem", modifierTotemicMastery,
		variant{id: 7487, duration: 120 * time.Second}) // Rank II

	register("Grounding Totem", 0,
		variant{id: 5925, duration: 45 * time.Second})

	// Talent "improved Searing Totem" does not exist in the game.
	// https://database.turtle-wow.org/?spell=16127
	// Earthfury set has a set effect for +15 seconds duration
	// https://database.turtle-wow.org/?itemset=666
	register("Searing Totem", 0,
		variant{id: 2523, duration: 30 * time.Second, staticBump: staticEarthfurySetBump},
		variant{id: 3902, duration: 35 * time.Second, staticBump: staticEarthfurySetBump},
		variant{id: 3903, duration: 40 * time.Second, staticBump: staticEarthfurySetBump},
		variant{id: 3904, duration: 45 * time.Second, staticBump: staticEarthfurySetBump},
		variant{id: 7400, duration: 50 * time.Second, staticBump: staticEarthfurySetBump},
		variant{id: 7402, duration: 55 * time.Second, staticBump: staticEarthfurySetBump},
	)

	// Fire nova totem can be faster based on "Improved Fire Totem".
	// We should watch for the damage log to kill it.
	register("Fire Nova Totem", 0,
		variant{id: 5879, duration: 5 * time.Second, staticBump: improvedFireTotems},
		variant{id: 6110, duration: 5 * time.Second, staticBump: improvedFireTotems},
		variant{id: 6111, duration: 5 * time.Second, staticBump: improvedFireTotems},
		variant{id: 7844, duration: 5 * time.Second, staticBump: improvedFireTotems},
		variant{id: 7845, duration: 5 * time.Second, staticBump: improvedFireTotems},
	)

	register("Healing Stream Totem", 0,
		variant{id: 3527, duration: 60 * time.Second},
		variant{id: 3906, duration: 60 * time.Second},
		variant{id: 3907, duration: 60 * time.Second},
		variant{id: 3908, duration: 60 * time.Second},
		variant{id: 3909, duration: 60 * time.Second},
	)

	// Hyjal report 3ik82vQvIpLyk_RL records summons 10479 -> 7413,
	// 10601 -> 7469 and 17354 -> 11100. Classic spell tooltips specify two
	// minutes for resistance totems and 12 seconds for Mana Tide. Forever's
	// resistance duration is selected by EntryIsTotemForFlavor above.
	// Sources: https://nether.wowhead.com/{classic,forever}/tooltip/spell/{10479,10601,17354}
	// Totemic Mastery (16189) changes radius, not duration, in both datasets.
	// Do not inherit the existing duration modifier from other totem families.
	register("Frost Resistance Totem", 0,
		variant{id: 7413, duration: 120 * time.Second})
	register("Nature Resistance Totem", 0,
		variant{id: 7469, duration: 120 * time.Second})
	register("Mana Tide Totem", 0,
		variant{id: 11100, duration: 12 * time.Second})

	register("Fire Resistance Totem",
		modifierTotemicMastery,
		variant{id: 5927, duration: 120 * time.Second},
		variant{id: 7424, duration: 120 * time.Second},
		variant{id: 7425, duration: 120 * time.Second},
	)

	register("Mana Spring Totem",
		modifierTotemicMastery,
		variant{id: 3573, duration: 60 * time.Second},
		variant{id: 7414, duration: 60 * time.Second},
		variant{id: 7415, duration: 60 * time.Second},
		variant{id: 7416, duration: 60 * time.Second},
		variant{id: 15489, duration: 60 * time.Second},
	)

	register("Strength of Earth Totem",
		modifierTotemicMastery,
		variant{id: 5874, duration: 120 * time.Second},
		variant{id: 5921, duration: 120 * time.Second},
		variant{id: 5922, duration: 120 * time.Second},
		variant{id: 7403, duration: 120 * time.Second},
		variant{id: 15464, duration: 120 * time.Second},
		variant{id: 15479, duration: 120 * time.Second},
	)

	register("Magma Totem",
		0,
		variant{id: 5929, duration: 20 * time.Second},
		variant{id: 7464, duration: 20 * time.Second},
		variant{id: 7465, duration: 20 * time.Second},
		variant{id: 7466, duration: 20 * time.Second},
		variant{id: 15484, duration: 20 * time.Second},
		variant{id: 31166, duration: 20 * time.Second},
		variant{id: 31167, duration: 20 * time.Second},
	)

	register("Windwall Totem",
		modifierTotemicMastery,
		variant{id: 9687, duration: 120 * time.Second},
		variant{id: 9688, duration: 120 * time.Second},
		variant{id: 9689, duration: 120 * time.Second},
	)

	register("Windfury Totem",
		modifierTotemicMastery,
		variant{id: 6112, duration: 120 * time.Second},
		variant{id: 52144, duration: 120 * time.Second},
		variant{id: 7483, duration: 120 * time.Second},
		variant{id: 7484, duration: 120 * time.Second},
	)

	register("Tremor Totem",
		modifierTotemicMastery,
		variant{id: 5913, duration: 120 * time.Second},
	)

	register("Earthbind Totem",
		modifierTotemicMastery,
		variant{id: 2630, duration: 45 * time.Second},
	)

	register("Stoneclaw Totem",
		modifierTotemicMastery,
		variant{id: 3579, duration: 15 * time.Second},
		variant{id: 3911, duration: 15 * time.Second},
		variant{id: 3912, duration: 15 * time.Second},
		variant{id: 3913, duration: 15 * time.Second},
		variant{id: 7398, duration: 15 * time.Second},
		variant{id: 7399, duration: 15 * time.Second},
	)

	// https://classicdb.ch/?spell=8170 summons entry 5924 for two minutes.
	register("Disease Cleansing Totem", modifierTotemicMastery,
		variant{id: 5924, duration: 120 * time.Second},
	)

	register("Poison Cleaning Totem",
		modifierTotemicMastery,
		variant{id: 5923, duration: 120 * time.Second},
	)

	register("Flametongue Totem",
		modifierTotemicMastery,
		variant{id: 5950, duration: 120 * time.Second},
		variant{id: 6012, duration: 120 * time.Second},
		variant{id: 7423, duration: 120 * time.Second},
		variant{id: 10557, duration: 120 * time.Second},
	)

	// Comes from "Enamored Water Spirit" item
	// https://database.turtle-wow.org/?item=20503
	register("Ancient Mana Spring Totem", 0,
		variant{id: 15304, duration: 24 * time.Second},
	)

	// BWL has corrupted variants
	register("Corrupted", 0,
		// TODO: Idk the durations of these, or how they work.
		variant{nameOverride: "Corrupted Fire Nova Totem", id: 14662, duration: 0},
		variant{nameOverride: "Corrupted Healing Stream Totem", id: 14664, duration: 0},
		variant{nameOverride: "Corrupted Stoneskin Totem", id: 14663, duration: 0},
		variant{nameOverride: "Corrupted Totem", id: 14667, duration: 0},
		variant{nameOverride: "Corrupted Windfury Totem", id: 14666, duration: 0},
	)

	// Summon Totem (spell 15869) summons entry 10218 for 30 seconds.
	// https://classicdb.ch/?spell=15869
	register("Superior Healing Ward", 0,
		variant{id: 10218, duration: 30 * time.Second},
	)

	register("Powerful Healing Ward", 0,
		variant{id: 14987, duration: 60 * time.Second * 4},
	)

	register("Lava Spout Totem", 0,
		variant{id: 6017, duration: 20 * time.Second},
	)

	register("Fire Elemental Totem", 0,
		variant{id: 15439, duration: 120 * time.Second},
	)

	register("Water Elemental Totem", 0,
		variant{id: 22236, duration: 5 * time.Minute},
	)

	register("Earth Elemental Totem", 0,
		variant{id: 15430, duration: 2 * time.Minute},
	)
}

// Variants are like different ranks for example
type variant struct {
	nameOverride string
	id           uint32
	duration     time.Duration
	// Some effects increase by X seconds
	staticBump time.Duration
}

func register(name string, mod float64, variants ...variant) {
	for _, v := range variants {
		actualName := name
		if v.nameOverride != "" {
			actualName = v.nameOverride
		}
		totems[v.id] = Totem{
			ID:             v.id,
			Name:           actualName,
			NormalDuration: v.duration,
			Modifier:       mod,
			StaticBump:     v.staticBump,
		}
	}
}
