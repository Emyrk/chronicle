package armory

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/wowspec"
)

// SetTalentData enables dataset-specific capstone evidence. Missing or ambiguous
// datasets fail closed; spell names are never used as cast evidence.
func (g *Tracker) SetTalentData(data *talents.TalentTreeData) {
	g.talentData = data
	g.capstones = make(map[string]map[int32]capstone)
	if data == nil {
		return
	}
	for class, id := range capstoneClassIDs {
		g.capstones[class] = make(map[int32]capstone)
		for _, tab := range data.Classes[id].Tabs {
			for _, node := range tab.Talents {
				for _, spellID := range node.SpellRanks {
					if cap, ok := g.resolveCapstone(class, spellID); ok {
						g.capstones[class][spellID] = cap
					}
				}
			}
		}
	}
}

var capstoneClassIDs = map[string]int32{"WARRIOR": 1, "PALADIN": 2, "HUNTER": 3, "ROGUE": 4, "PRIEST": 5, "DEATHKNIGHT": 6, "SHAMAN": 7, "MAGE": 8, "WARLOCK": 9, "DRUID": 11}

func (g *Tracker) capstone(class string, spellID int32) (capstone, bool) {
	cap, ok := g.capstones[class][spellID]
	return cap, ok
}

type capstone struct {
	spec       string
	tree, node int
}

func (g *Tracker) resolveCapstone(class string, spellID int32) (capstone, bool) {
	if g.talentData == nil || len(g.talentData.LegacyTrees) != 0 || spellID <= 0 {
		return capstone{}, false
	}
	id, ok := capstoneClassIDs[class]
	if !ok {
		return capstone{}, false
	}
	if class == "DEATHKNIGHT" {
		class = "DEATH_KNIGHT"
	}
	names := wowspec.TreeNames(class)
	tabs := g.talentData.Classes[id].Tabs
	if len(tabs) != 3 {
		return capstone{}, false
	}
	var result capstone
	matches := 0
	seen := map[int32]bool{}
	for _, tab := range tabs {
		name := tab.Name
		if class == "DRUID" && name == "Feral Combat" {
			name = "Feral"
		}
		if tab.OrderIndex < 0 || tab.OrderIndex > 2 || seen[tab.OrderIndex] || name != names[tab.OrderIndex] {
			return capstone{}, false
		}
		seen[tab.OrderIndex] = true
		maxTier := int32(-1)
		for _, node := range tab.Talents {
			// Modern trait-node layouts do not use the classic indexed rank contract.
			if len(node.TraitNodeEntryIDs) != 0 {
				return capstone{}, false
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
					return capstone{}, false
				}
				matches++
				result = capstone{names[tab.OrderIndex], int(tab.OrderIndex), int(node.TabIndex)}
			}
		}
	}
	return result, matches == 1
}

func (g *Tracker) observeCapstone(msg *messages.SpellGo) {
	if !msg.Caster.IsPlayer() || msg.ItemID != nil {
		return
	}
	player, ok := g.units.GetPlayer(msg.Caster)
	if !ok {
		player, ok = g.Players[msg.Caster]
	}
	if !ok {
		return
	}
	spellID := int32(msg.SpellID)
	if msg.SpellData != nil {
		spellID = int32(msg.SpellData.ID)
	}
	cap, ok := g.capstone(string(player.HeroClass), spellID)
	if !ok {
		return
	}
	if player.Talents != nil && len(player.Talents.Trees[cap.tree]) > cap.node && player.Talents.Trees[cap.tree][cap.node] > 0 {
		return
	}
	inferred := &combatant.InferredSpecialization{Spec: cap.spec, SpellID: spellID}
	if prior := player.InferredSpecialization; prior != nil {
		if prior.Spec == cap.spec || prior.Spec == "Unknown" {
			return
		}
		inferred.Spec = "Unknown"
	}
	g.invalidateTalents(msg.Caster)
	g.setInference(msg.Caster, inferred, true)
}

// Parser-owned evidence survives ordinary metadata merges. Every replacement is
// immutable so completed encounter snapshots cannot change with live state.
func (g *Tracker) setInference(id guid.GUID, inferred *combatant.InferredSpecialization, advance bool) {
	player, ok := g.units.GetPlayer(id)
	if !ok {
		player = g.Players[id]
	}
	player.TalentEpoch = g.units.PlayerTalentEpoch(id)
	if advance {
		player.TalentEpoch = g.units.AdvanceTalentEpoch(id)
	}
	player.InferredSpecialization = inferred
	if _, ok := g.units.Players[id]; ok {
		g.units.Players[id] = player
	}
	if local, ok := g.Players[id]; ok {
		local.TalentEpoch = player.TalentEpoch
		local.InferredSpecialization = inferred
		g.Players[id] = local
	}
}

func (g *Tracker) respec(id guid.GUID) {
	g.invalidateTalents(id)
	g.setInference(id, nil, true)
}
