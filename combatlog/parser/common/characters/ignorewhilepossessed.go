package characters

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
)

// IgnoreWhilePossessed ends hostile activity while a player controls the
// creature. Its combat events still reach the encounter and ranking hooks.
type IgnoreWhilePossessed struct {
	CharacterBase
	spellID chrondbc.SpellID
}

func NewIgnoreWhilePossessed(entry uint32, spellID chrondbc.SpellID) CharacterFactory {
	return func(id guid.GUID, all *Characters) (Character, bool) {
		// Only wrap creatures registered for combat in this instance.
		if !id.IsCreature() || guid.MustEntry(id) != entry || !all.idf.IdentifyUnit(id).CanBattle() {
			return nil, false
		}
		return &IgnoreWhilePossessed{
			CharacterBase: NewCommonCharacter(id, all),
			spellID:       spellID,
		}, true
	}
}

func (c *IgnoreWhilePossessed) Process(m messages.Message) error {
	ps, ok := c.Lookup().DB().GetPossession(c.ID())
	if ok && ps.Controller != 0 && ps.Controller.IsPlayer() && ps.Spell != nil && ps.Spell.ID == c.spellID {
		c.End("player control", m, period.EndStateReset)
		return nil
	}
	return c.CharacterBase.Process(m)
}
