package creatures

import (
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

const (
	drakkariColossus    = 29307
	sjonnir             = 27978
	darkRuneProtector   = 27983
	darkRuneStormcaller = 27984
	ironGolemCustodian  = 27985
)

func NewSjonnirAdd(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	entry, _ := id.GetEntry()
	if entry != 27979 && entry != 27980 {
		return nil, false
	}
	return dungeonAdd(id, all, sjonnir), true
}

// Keep the normal timeout so an add that continues fighting after the boss
// dies is still counted. Only resolve the scripted despawn in this pull.
func dungeonAdd(id guid.GUID, all *characters.Characters, bossEntry uint32) *characters.Common {
	add := characters.NewCommonCharacter(id, all)
	return add.WithTimeoutAsDeathIf(func(chars *characters.Characters) bool {
		a, _ := add.CurrentPeriod()
		last := a.LastActive.Timestamp.Date()
		for _, boss := range chars.ByEntry[bossEntry] {
			if bossEntry == drakkariColossus && boss.IsActive() {
				return true
			}
			b, ok := boss.CurrentPeriod()
			if !ok || b.EndState != period.EndStateSlain {
				continue
			}
			start, death := b.Start.Timestamp.Date(), b.End.Timestamp.Date()
			if last.After(death) {
				continue
			}
			if bossEntry == drakkariColossus {
				// The activating Mojo disappears just before Colossus engages.
				if !last.After(start) && start.Sub(last) <= 5*time.Second {
					return true
				}
			} else if !a.Start.Timestamp.Date().Before(start) && death.Sub(last) <= 2*time.Second {
				// Sjonnir's troggs and dwarves stop fighting at his death.
				return true
			}
		}
		return false
	})
}

// Brann is friendly. Use his GUID to track the defense only while the
// Tribunal waves are attacking. His ordinary combat never starts a boss.
type tribunal struct {
	*characters.Common
	custodianSlain bool
}

func NewTribunal(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, _ := id.GetEntry(); entry != 28070 {
		return nil, false
	}
	return &tribunal{Common: characters.NewCommonCharacter(id, all)}, true
}

func (c *tribunal) Process(m messages.Message) error {
	if p, ok := c.Activity.Current(); ok {
		p.HandleTimeout(m.Date())
	}
	switch e := m.(type) {
	case *messages.Damage:
		for _, id := range e.Affects() {
			entry, _ := id.GetEntry()
			if !id.IsCreature() || (entry != darkRuneProtector && entry != darkRuneStormcaller && entry != ironGolemCustodian) {
				continue
			}
			if !c.IsActive() {
				// A replacement Brann can appear after the defense.
				branns := c.Lookup().ByEntry[28070]
				if entry != darkRuneProtector || branns[len(branns)-1].ID() != c.ID() {
					continue
				}
				c.custodianSlain = false
				c.Start("Dark Rune Protector wave", m)
			} else {
				c.Bump("Tribunal wave", m)
			}
			break
		}
	case *messages.Slain:
		if c.IsActive() {
			if e.Victim == c.ID() {
				c.End("Brann died", m, period.EndStateTimeout)
			}
			if entry, _ := e.Victim.GetEntry(); e.Victim.IsCreature() && entry == ironGolemCustodian {
				c.custodianSlain = true
			}
		}
	case *messages.SpellGo:
		// Brann stealths out after the defense. Wave inactivity alone is
		// insufficient evidence that the party succeeded.
		if c.IsActive() && c.custodianSlain && e.Caster == c.ID() && e.SpellID == 58506 {
			c.Died("Tribunal completed", m)
		}
	}
	return nil
}

type urom struct {
	*characters.Common
	firstPlatform  *period.InactivityPeriod
	secondPlatform *period.InactivityPeriod
}

func NewUrom(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, _ := id.GetEntry(); entry != 27655 {
		return nil, false
	}
	c := characters.NewCommonCharacter(id, all)
	c.SetRecentlySlainDuration(45 * time.Second)
	return &urom{Common: c}, true
}

func (c *urom) Process(m messages.Message) error {
	if err := c.Common.Process(m); err != nil {
		return err
	}
	cast, ok := m.(*messages.SpellStart)
	if !ok || cast.Caster != c.ID() || !c.IsActive() {
		return nil
	}
	p, _ := c.Activity.Current()
	switch cast.SpellID {
	case 50476:
		c.firstPlatform = p
		c.secondPlatform = nil
	case 50495:
		// Flying to the third platform can take longer than the usual
		// minute. Extend only this transition within the same attempt.
		if c.firstPlatform == p {
			c.secondPlatform = p
			c.Bump("Summon Menagerie", m)
			p.Meta.NextTimeout = m.Date().Add(90 * time.Second)
		}
	case 50496:
		if c.secondPlatform == p {
			c.firstPlatform, c.secondPlatform = nil, nil
			c.Bump("Summon Menagerie", m)
		}
	}
	return nil
}
