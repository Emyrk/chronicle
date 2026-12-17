package characters

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

// DeathCompletion lets a boss specify when its death can complete the pull.
// While ready and still alive, its death takes precedence over an early success marker.
type DeathCompletion interface {
	ReadyForFinalDeath(hostiles map[guid.GUID]struct{}) bool
}

// PairedBoss requires a confirmed death of its partner in this pull.
type PairedBoss struct {
	CharacterBase
	partnerEntry uint32
}

func NewPairedBoss(base CharacterBase, partnerEntry uint32) *PairedBoss {
	return &PairedBoss{CharacterBase: base, partnerEntry: partnerEntry}
}

func (b *PairedBoss) ReadyForFinalDeath(hostiles map[guid.GUID]struct{}) bool {
	for id := range hostiles {
		if entry, ok := id.GetEntry(); !ok || entry != b.partnerEntry {
			continue
		}
		partner, ok := b.Lookup().Get(id)
		if !ok {
			continue
		}
		p, ok := partner.CurrentPeriod()
		if !ok || p.End == nil {
			continue
		}
		if death, ok := p.End.Timestamp.(*messages.Slain); ok && death.Victim == id {
			return true
		}
	}
	return false
}
