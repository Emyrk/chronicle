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
	g.capstones = make(map[string]map[int32]capstone)
	for _, trigger := range wowspec.CapstoneCatalog(data) {
		if g.capstones[trigger.ClassName] == nil {
			g.capstones[trigger.ClassName] = make(map[int32]capstone)
		}
		g.capstones[trigger.ClassName][trigger.SpellID] = capstone{spec: trigger.Spec, tree: trigger.Tree, node: trigger.Node}
	}
}

func (g *Tracker) capstone(class string, spellID int32) (capstone, bool) {
	cap, ok := g.capstones[class][spellID]
	return cap, ok
}

type capstone struct {
	spec       string
	tree, node int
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
