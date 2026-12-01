package participants

import (
	"context"

	"github.com/google/uuid"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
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
}

func New() *Tracker {
	return &Tracker{
		Active:             make(map[guid.GUID]bool),
		known:              make(map[guid.GUID]struct{}),
		dead:               make(map[guid.GUID]struct{}),
		divineIntervention: make(map[guid.GUID]struct{}),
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
// fight is dead or unable to fight under Divine Intervention. This signal is
// only for scripted-defeat detection; DI does not count as an actual death.
func (t *Tracker) NoKnownParticipantsAlive() bool {
	if !t.fightActive || len(t.known) == 0 {
		return false
	}
	for id := range t.known {
		_, dead := t.dead[id]
		_, protected := t.divineIntervention[id]
		if !dead && !protected {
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
	case *messages.Aura:
		spellID := event.SpellID
		if spellID == 0 && event.SpellData != nil {
			spellID = event.SpellData.ID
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
		}
	}
}
