package synthetic

import (
	"context"
	"fmt"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/database/gamedb"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
)

const (
	chromieFeignDeathSpellID chrondbc.SpellID = 28728
	foreverFeignDeathSpellID chrondbc.SpellID = 5384
	realDeathDamageWindow                     = 500 * time.Millisecond
)

type feignDeath struct {
	ctx            context.Context
	spells         gamedb.SpellFetcher
	classForPlayer func(guid.GUID) types.HeroClasses
	lastDamage     map[guid.GUID]*messages.Damage
	spellID        chrondbc.SpellID
	spell          *chrondbc.Spell
}

func newFeignDeath(
	ctx context.Context,
	spells gamedb.SpellFetcher,
	spellID chrondbc.SpellID,
	classForPlayer func(guid.GUID) types.HeroClasses,
) *feignDeath {
	return &feignDeath{
		spellID:        spellID,
		ctx:            ctx,
		spells:         spells,
		classForPlayer: classForPlayer,
		lastDamage:     make(map[guid.GUID]*messages.Damage),
	}
}

// ProcessMessages replaces hunter death events that look like Feign Death
// with a synthetic spell completion. ChromieCraft and Forever can omit the Feign Death
// cast. Overkill or damage during the preceding 500 milliseconds identifies a
// real death; other killerless hunter deaths are treated as Feign Death.
func (f *feignDeath) ProcessMessages(msgs []messages.Message) ([]messages.Message, error) {
	for i, msg := range msgs {
		switch m := msg.(type) {
		case *messages.Damage:
			if m.Amount > 0 {
				f.lastDamage[m.Target] = m
			}
		case *messages.Slain:
			isFeignDeath := f.isFeignDeath(m)
			delete(f.lastDamage, m.Victim)
			if !isFeignDeath {
				continue
			}

			spell, err := f.feignDeathSpell()
			if err != nil {
				return nil, err
			}
			target := m.Victim
			msgs[i] = &messages.SpellGo{
				MessageBase: messages.Base(m.Date(), messages.WithSynthetic()),
				SpellData:   spell,
				Caster:      m.Victim,
				Target:      &target,
			}
		}
	}
	return msgs, nil
}

func (f *feignDeath) isFeignDeath(slain *messages.Slain) bool {
	// UNIT_DIED, UNIT_DESTROYED, and UNIT_DISSIPATES are the WotLK slain forms
	// without a killer. PARTY_KILL and *_INSTAKILL provide one and must remain real deaths.
	if slain.Killer != nil || f.classForPlayer(slain.Victim) != types.HeroClassesHUNTER {
		return false
	}

	damage, ok := f.lastDamage[slain.Victim]
	if !ok {
		return true
	}
	if damage.Overkill > 0 {
		return false
	}

	elapsed := slain.Date().Sub(damage.Date())
	return elapsed < 0 || elapsed > realDeathDamageWindow
}

func (f *feignDeath) feignDeathSpell() (*chrondbc.Spell, error) {
	if f.spell != nil {
		return f.spell, nil
	}
	if f.spells == nil {
		return nil, fmt.Errorf("fetching Feign Death spell %d: spell fetcher is nil", f.spellID)
	}

	spell, err := f.spells.Spell(f.ctx, f.spellID)
	if err != nil {
		return nil, fmt.Errorf("fetching Feign Death spell %d: %w", f.spellID, err)
	}
	f.spell = spell
	return spell, nil
}
