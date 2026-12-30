package creatures

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

const (
	gothikEntry             = 16060
	unrelentingRiderEntry   = 16126
	shadowBoltVolleySpellID = 27831
)

type gothik struct {
	*characters.RoomMechanic
}

func NewGothik(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, ok := id.GetEntry(); !ok || entry != gothikEntry {
		return nil, false
	}
	room, ok := characters.NewRoomMechanic(id, gothikEntry, all)
	if !ok {
		return nil, false
	}
	return &gothik{room}, true
}

func (g *gothik) Process(m messages.Message) error {
	if err := g.RoomMechanic.Process(m); err != nil {
		return err
	}
	// A recorder on the opposite side of the gate may see only Rider cast
	// starts for longer than the inactivity timeout. Never start a pull here.
	cast, ok := m.(*messages.SpellStart)
	if !ok || cast.SpellID != shadowBoltVolleySpellID || !g.IsActive() {
		return nil
	}
	if entry, ok := cast.Caster.GetEntry(); ok && entry == unrelentingRiderEntry {
		g.Bump("unrelenting rider shadow bolt volley", cast)
	}
	return nil
}
