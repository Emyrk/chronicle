package characters

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/phases"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

type AdsGoWithBoss struct {
	CharacterBase
	bossEntry uint32
	adds      []uint32

	all *Characters
}

func NewAdsGoWithBoss(bossEntry uint32, ads ...uint32) func(id guid.GUID, all *Characters) (*AdsGoWithBoss, bool) {
	return func(id guid.GUID, all *Characters) (*AdsGoWithBoss, bool) {
		if !id.IsCreature() {
			return nil, false
		}

		entry, ok := id.GetEntry()
		if !ok {
			return nil, false
		}

		if entry != bossEntry {
			return nil, false
		}

		return &AdsGoWithBoss{
			CharacterBase: NewCommonCharacter(id, all),
			bossEntry:     bossEntry,
			adds:          ads,
			all:           all,
		}, true
	}
}

func NewAdsGoWithBossCustomCharacter(c CharacterBase, all *Characters, bossEntry uint32, ads ...uint32) *AdsGoWithBoss {
	return &AdsGoWithBoss{
		CharacterBase: c,
		bossEntry:     bossEntry,
		adds:          ads,
		all:           all,
	}
}

type CanDie interface {
	Died(reason string, m messages.Message)
}

// PhaseDefinitions delegates to the embedded CharacterBase if it implements
// phases.PhaseProvider, so wrapping a character in AdsGoWithBoss preserves
// its phase definitions.
func (c *AdsGoWithBoss) PhaseDefinitions() *phases.EncounterPhases {
	if pp, ok := c.CharacterBase.(phases.PhaseProvider); ok {
		return pp.PhaseDefinitions()
	}
	return nil
}

func (c *AdsGoWithBoss) Process(m messages.Message) error {
	wasActive := c.IsActive()

	err := c.CharacterBase.Process(m)
	if err != nil {
		return err
	}

	if wasActive && !c.IsActive() {
		// A late event can discover an earlier timeout. Linked adds must end at
		// the boss's recorded boundary, not at the event that noticed it.
		if p, ok := c.CurrentPeriod(); ok && p.End != nil {
			m = p.End.Timestamp
		}
		for _, ad := range c.adds {
			for _, add := range c.all.ByEntry[ad] {
				if com, ok := add.(CanDie); ok {
					com.Died("linked_boss_inactive", m)
				}
			}
		}
	}

	return nil
}
