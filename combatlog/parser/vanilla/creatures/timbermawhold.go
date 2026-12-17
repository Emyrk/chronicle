package creatures

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

// NewArchdruidKronn treats his scripted fade as a kill. Observed Ursol kills
// end with Kronn completing spell 34780 on himself, not a slain event.
func NewArchdruidKronn(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	c, ok := characters.NewDeathOnCast(34780, 62938)(id, all)
	if !ok {
		return nil, false
	}
	// Lingering damage can still be logged after he disappears.
	return &ArchdruidKronn{characters.NewPermanentDeath(c)}, true
}

var kronnSummonEntries = [...]uint32{
	57646, // Dreadful Miasma
	57647, // Invading Miasma
	57648, // Xavian Image
	57649, // Xavian Form
	60699, // Dreamform of Kronn
}

type ArchdruidKronn struct {
	*characters.PermanentDeath
}

func (c *ArchdruidKronn) Process(m messages.Message) error {
	wasActive := c.IsActive()
	if err := c.PermanentDeath.Process(m); err != nil {
		return err
	}
	// Only confirmed defeat resolves the remaining summons, never a wipe.
	if wasActive && c.LastEndState() == period.EndStateSlain {
		for _, entry := range kronnSummonEntries {
			for _, add := range c.Lookup().ByEntry[entry] {
				if add.IsActive() {
					add.Died("kronn_defeated", m)
				}
			}
		}
	}
	return nil
}

type KronnSummon struct {
	*characters.Common
}

func NewKronnSummon(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if !id.IsCreature() {
		return nil, false
	}
	entry, _ := id.GetEntry()
	for _, match := range kronnSummonEntries {
		if entry == match {
			base := characters.NewCommonCharacter(id, all)
			// The captured logs have no death events for the miasmas, images,
			// or dreamforms. Treat their despawns like Nightmare Fiends.
			// Xavian Forms do have normal death events.
			if entry != 57649 {
				base.WithTimeoutAsDeath()
			}
			return &KronnSummon{base}, true
		}
	}
	return nil, false
}

func (c *KronnSummon) Process(m messages.Message) error {
	for _, boss := range c.Lookup().ByEntry[62938] {
		if boss.LastEndState() == period.EndStateSlain {
			// Keep the damage events, but do not let existing or newly observed
			// summons start another fight after Kronn's fade.
			if c.IsActive() {
				c.Died("kronn_defeated", m)
			}
			return nil
		}
	}
	return c.Common.Process(m)
}

func NewKarrsh(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, ok := id.GetEntry(); !ok || entry != 62934 {
		return nil, false
	}
	return characters.NewPermanentDeath(characters.NewCommonCharacter(id, all)), true
}

func NewSelenaxxFoulheart(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return characters.NewAdsGoWithBoss(62940,
		59816, // Corrupted Draenethyst Geode
	)(id, all)
}

func NewChieftainPartath(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return characters.NewAdsGoWithBoss(62941,
		62942, // Illuminator
	)(id, all)
}

func NewOrmanos(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return characters.NewAdsGoWithBoss(62935,
		51608, // Tremor
		51609, // Son of Ormanos
	)(id, all)
}

func NewUrsol(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return characters.NewAdsGoWithBoss(62947,
		29481, // Ursan Horror
		29482, // Nightmare Fiend
	)(id, all)
}

// Ursol disappears for over two minutes while the raid fights waves of adds.
func NewUrsolAdd(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	entry, ok := id.GetEntry()
	if !ok || (entry != 29481 && entry != 29482) {
		return nil, false
	}
	add := characters.NewCommonCharacter(id, all)
	if entry == 29482 { // Nightmare Fiends can despawn without a death event.
		add.WithTimeoutAsDeath()
	}
	return &ursolAdd{add}, true
}

type ursolAdd struct{ *characters.Common }

func (c *ursolAdd) Process(m messages.Message) error {
	if cur, ok := c.Activity.Current(); ok && !c.Lookup().ExplicitEncounterActive() {
		cur.HandleTimeout(m.Date())
	}
	// Dispatch through the wrapper so both direct and periodic activity propagate.
	return characters.ProcessCommonActivity(c, m)
}

func (c *ursolAdd) Start(reason string, m messages.Message) {
	c.Common.Start(reason, m)
	c.bumpBoss(m)
}

func (c *ursolAdd) Bump(reason string, m messages.Message) {
	c.Common.Bump(reason, m)
	c.bumpBoss(m)
}

func (c *ursolAdd) bumpBoss(m messages.Message) {
	for _, candidate := range c.Lookup().ByEntry[62947] {
		if boss, ok := candidate.(characters.CharacterBase); ok && boss.IsActive() {
			boss.Bump("ursol_add_activity", m)
		}
	}
}

func NewVileSkitterer(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, ok := id.GetEntry(); !ok || entry != 62874 {
		return nil, false
	}
	return characters.NewPermanentDeath(characters.NewCommonCharacter(id, all)), true
}

func NewLoktanagTheVile(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return characters.NewAdsGoWithBoss(2139, 2141)(id, all)
}

func NewPerotharn(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return characters.NewAdsGoWithBoss(60686, 60684)(id, all)
}
