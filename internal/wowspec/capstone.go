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
// class, talent-tree, spell-ID order. Only verified dataset rank chains extend talent ranks.
func CapstoneCatalog(data *talents.TalentTreeData) []Capstone {
	result := make([]Capstone, 0)
	if data == nil {
		return result
	}
	ranks := verifiedSpellRanks(data)
	for class, id := range capstoneClassIDs {
		seen := make(map[int32]bool)
		for _, tab := range data.Classes[id].Tabs {
			for _, node := range tab.Talents {
				for _, spellID := range expandedSpellRanks(node.SpellRanks, ranks) {
					if seen[spellID] {
						continue
					}
					seen[spellID] = true
					if cap, ok := resolveCapstone(data, class, spellID, ranks); ok {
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
	return resolveCapstone(data, class, spellID, verifiedSpellRanks(data))
}

func resolveCapstone(data *talents.TalentTreeData, class string, spellID int32, ranks map[int32][]int32) (Capstone, bool) {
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
			for _, rank := range expandedSpellRanks(node.SpellRanks, ranks) {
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

// A complete, linear chain is required: missing predecessors, branches, cycles,
// duplicate spell IDs or rank numbers cannot establish rank equivalence.
func verifiedSpellRanks(data *talents.TalentTreeData) map[int32][]int32 {
	result := make(map[int32][]int32)
	if data == nil {
		return result
	}
	groups := make(map[int32][]talents.SpellRankChain)
	counts := make(map[int32]int)
	for _, row := range data.SpellRankChains {
		groups[row.FirstSpell] = append(groups[row.FirstSpell], row)
		counts[row.SpellID]++
	}
	for first, rows := range groups {
		if first <= 0 {
			continue
		}
		slices.SortFunc(rows, func(a, b talents.SpellRankChain) int { return cmp.Compare(a.Rank, b.Rank) })
		ids := make([]int32, 0, len(rows))
		previous := int32(0)
		valid := true
		for i, row := range rows {
			if row.SpellID <= 0 || counts[row.SpellID] != 1 || row.Rank != int32(i+1) || row.PrevSpell != previous || (i == 0 && row.SpellID != first) {
				valid = false
				break
			}
			ids = append(ids, row.SpellID)
			previous = row.SpellID
		}
		if valid {
			for _, id := range ids {
				result[id] = ids
			}
		}
	}
	return result
}

func expandedSpellRanks(spells []int32, ranks map[int32][]int32) []int32 {
	result := make([]int32, 0, len(spells))
	for _, spell := range spells {
		result = append(result, spell)
		result = append(result, ranks[spell]...)
	}
	slices.Sort(result)
	return slices.Compact(result)
}
