package participants

import (
	"context"

	"github.com/google/uuid"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
)

var _ characters.SetHook = (*Tracker)(nil)

type Tracker struct {
	Active map[guid.GUID]bool

	fightActive bool
	known       map[guid.GUID]struct{}
	dead        map[guid.GUID]struct{}
	// DI recipients are alive, but cannot keep fighting. Keep them separate
	// from actual deaths so aura removal does not resurrect a dead participant.
	divineIntervention map[guid.GUID]struct{}
	feigning           map[guid.GUID]struct{}
}

func New() *Tracker {
	return &Tracker{
		Active:             make(map[guid.GUID]bool),
		known:              make(map[guid.GUID]struct{}),
		dead:               make(map[guid.GUID]struct{}),
		divineIntervention: make(map[guid.GUID]struct{}),
		feigning:           make(map[guid.GUID]struct{}),
	}
}

func (t *Tracker) ActivityChange(_ messages.Message, chars ...characters.Character) {
	for _, c := range chars {
		if c.IsActive() {
			t.Active[c.ID()] = true
		}
	}
}

func (t *Tracker) CharacterAdded(messages.Message, ...characters.Character) {}

func (t *Tracker) FightStarted(_ uuid.UUID, m messages.Message) {
	t.fightActive = true
	clear(t.known)
	clear(t.dead)
	clear(t.divineIntervention)
	clear(t.feigning)
	t.observe(m)
}

func (t *Tracker) FightEnded(uuid.UUID, messages.Message) {
	t.fightActive = false
}

func (t *Tracker) ProcessMessage(active bool, _ uuid.UUID, m messages.Message) error {
	if active && t.fightActive {
		t.observe(m)
	}
	return nil
}

func (t *Tracker) Finalize(context.Context) error {
	return nil
}

// NoKnownParticipantsAlive reports whether every player observed in the active
// fight is dead or unable to fight under Divine Intervention or Feign Death.
// This signal is only for scripted-defeat detection; neither spell counts as
// an actual death.
func (t *Tracker) NoKnownParticipantsAlive() bool {
	if !t.fightActive || len(t.known) == 0 {
		return false
	}
	for id := range t.known {
		_, dead := t.dead[id]
		_, protected := t.divineIntervention[id]
		_, feigning := t.feigning[id]
		if !dead && !protected && !feigning {
			return false
		}
	}
	return true
}

func (t *Tracker) observe(m messages.Message) {
	for _, id := range m.Affects() {
		if !id.IsZero() && id.IsPlayer() {
			t.known[id] = struct{}{}
		}
	}

	switch event := m.(type) {
	case *messages.SpellGo:
		spellID := event.SpellID
		if spellID == 0 && event.SpellData != nil {
			spellID = event.SpellData.ID
		}
		if isFeignDeath(spellID) && !event.Caster.IsZero() && event.Caster.IsPlayer() {
			// Client logs can replace UNIT_DIED with an inferred Feign Death.
			// Like DI, this removes the player from defeat-confirming survivors,
			// but must not add a death to their statistics.
			t.feigning[event.Caster] = struct{}{}
		} else if !event.IsSynthetic() {
			delete(t.feigning, event.Caster)
		}
	case *messages.SpellStart:
		delete(t.feigning, event.Caster)
	case *messages.Aura:
		spellID := event.SpellID
		if spellID == 0 && event.SpellData != nil {
			spellID = event.SpellData.ID
		}
		if isFeignDeath(spellID) && !event.Target.IsZero() && event.Target.IsPlayer() {
			switch event.State {
			case types.AuraStateAdded:
				t.feigning[event.Target] = struct{}{}
			case types.AuraStateRemoved:
				delete(t.feigning, event.Target)
			}
		}
		// 19752 is the paladin's cast; 19753 is the recipient's protection.
		isDI := spellID == 19753 || (spellID == 0 && event.SpellName == "Divine Intervention")
		if !isDI || event.Target.IsZero() || !event.Target.IsPlayer() {
			return
		}
		switch event.State {
		case types.AuraStateAdded:
			t.divineIntervention[event.Target] = struct{}{}
		case types.AuraStateRemoved:
			delete(t.divineIntervention, event.Target)
		}
	case *messages.Damage:
		// Lingering periodic damage does not prove the hunter stood up.
		if event.Caster != nil && event.RequiresActive() {
			delete(t.feigning, *event.Caster)
		}
		if event.Overkill > 0 && !event.Target.IsZero() && event.Target.IsPlayer() {
			t.dead[event.Target] = struct{}{}
		}
	case *messages.Slain:
		if !event.Victim.IsZero() && event.Victim.IsPlayer() {
			t.dead[event.Victim] = struct{}{}
		}
	case *messages.Resurrection:
		if !event.Target.IsZero() && event.Target.IsPlayer() {
			delete(t.dead, event.Target)
			delete(t.feigning, event.Target)
		}
	}
}

func isFeignDeath(id chrondbc.SpellID) bool {
	return id == 5384 || id == 28728
}
