package wowspec

import (
	"cmp"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"slices"
)

// Capstone is one dataset-backed successful-cast trigger. Tree and Node retain
// the exact indexed ownership check used by the parser; a spec label is not proof.
type Capstone struct {
	ClassID     int32
	ClassName   string
	Spec        string
	SpellID     int32
	TalentName  string
	IconTexture string
	Tree        int
	Node        int
}

var capstoneClassIDs = map[string]int32{"WARRIOR": 1, "PALADIN": 2, "HUNTER": 3, "ROGUE": 4, "PRIEST": 5, "DEATHKNIGHT": 6, "SHAMAN": 7, "MAGE": 8, "WARLOCK": 9, "DRUID": 11}

// CapstoneCatalog lists exactly the resolver's supported triggers, in stable
// class, talent-tree, spell-ID order. It does not invent unlisted spell ranks.
func CapstoneCatalog(data *talents.TalentTreeData) []Capstone {
	result := make([]Capstone, 0)
	if data == nil {
		return result
	}
	for class, id := range capstoneClassIDs {
		seen := make(map[int32]bool)
		for _, tab := range data.Classes[id].Tabs {
			for _, node := range tab.Talents {
				for _, spellID := range node.SpellRanks {
					if seen[spellID] {
						continue
					}
					seen[spellID] = true
					if cap, ok := ResolveCapstone(data, class, spellID); ok {
						result = append(result, cap)
					}
				}
			}
		}
	}
	slices.SortFunc(result, func(a, b Capstone) int {
		if n := cmp.Compare(a.ClassID, b.ClassID); n != 0 {
			return n
		}
		if n := cmp.Compare(a.Tree, b.Tree); n != 0 {
			return n
		}
		return cmp.Compare(a.SpellID, b.SpellID)
	})
	return result
}

// ResolveCapstone preserves the parser's conservative dataset/class-specific
// terminal-node policy. Missing, ambiguous and unsupported layouts fail closed.
func ResolveCapstone(data *talents.TalentTreeData, class string, spellID int32) (Capstone, bool) {
	if data == nil || len(data.LegacyTrees) != 0 || spellID <= 0 {
		return Capstone{}, false
	}
	className := class
	id, ok := capstoneClassIDs[class]
	if !ok {
		return Capstone{}, false
	}
	if class == "DEATHKNIGHT" {
		class = "DEATH_KNIGHT"
	}
	names := TreeNames(class)
	tabs := data.Classes[id].Tabs
	if len(tabs) != 3 {
		return Capstone{}, false
	}
	var result Capstone
	matches := 0
	seen := map[int32]bool{}
	for _, tab := range tabs {
		name := tab.Name
		if class == "DRUID" && name == "Feral Combat" {
			name = "Feral"
		}
		if tab.OrderIndex < 0 || tab.OrderIndex > 2 || seen[tab.OrderIndex] || name != names[tab.OrderIndex] {
			return Capstone{}, false
		}
		seen[tab.OrderIndex] = true
		maxTier := int32(-1)
		for _, node := range tab.Talents {
			// Modern trait-node layouts do not use the classic indexed rank contract.
			if len(node.TraitNodeEntryIDs) != 0 {
				return Capstone{}, false
			}
			if node.TierID > maxTier {
				maxTier = node.TierID
			}
		}
		terminal := 0
		for _, node := range tab.Talents {
			if node.TierID == maxTier {
				terminal++
			}
		}
		for _, node := range tab.Talents {
			for _, rank := range node.SpellRanks {
				if rank != spellID {
					continue
				}
				// A shallow/truncated or multi-capstone tree cannot establish exclusivity.
				if maxTier < 6 || terminal != 1 || node.TierID != maxTier || node.TabIndex < 0 {
					return Capstone{}, false
				}
				matches++
				result = Capstone{ClassID: id, ClassName: className, Spec: names[tab.OrderIndex], SpellID: spellID,
					Tree: int(tab.OrderIndex), Node: int(node.TabIndex), TalentName: node.Name, IconTexture: node.IconTexture}
			}
		}
	}
	return result, matches == 1
}
