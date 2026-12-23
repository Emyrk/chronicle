package creatures

import (
	"slices"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/phases"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
)

func NewNefarian(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	entry, ok := id.GetEntry()
	if !ok {
		return nil, false
	}

	if !isNefarianEntry(entry) {
		return nil, false
	}

	base, ok := characters.NewRoomMechanic(id, 11583, all)
	if !ok {
		return nil, false
	}

	var c characters.CharacterBase = base
	if entry == 11583 {
		c = &nefarian{RoomMechanic: base, all: all}
	}
	return characters.NewAdsGoWithBossCustomCharacter(c, all, 11583,
		14668, // Corrupted Infernals
		14605, // "Bone Construct"
	), true
}

// Phase key constants for Nefarian.
const (
	NefarianPhaseKeyP1 = "nefarian_p1"
	NefarianPhaseKeyP2 = "nefarian_p2"
)

// NefarianPhaseDefinitions contains the encounter phase definitions for Nefarian.
// Exported for testing.
var NefarianPhaseDefinitions = &phases.EncounterPhases{
	EncounterName: "Nefarian",
	Definitions: []phases.Definition{
		{Key: NefarianPhaseKeyP1, Name: "Adds", Order: 0},
		{Key: NefarianPhaseKeyP2, Name: "Boss", Order: 1},
	},
}

type nefarian struct {
	*characters.RoomMechanic
	all       *characters.Characters
	p2Emitted bool
}

// PhaseDefinitions implements phases.PhaseProvider.
func (c *nefarian) PhaseDefinitions() *phases.EncounterPhases {
	return NefarianPhaseDefinitions
}

func (c *nefarian) Process(m messages.Message) error {
	// Resolve inactivity before inspecting this message. A new pull's first hit
	// can arrive after the previous pull timed out, ending and restarting the
	// activity period on the same message.
	if current, ok := c.Activity.Current(); ok {
		current.HandleTimeout(m.Date())
	}
	if !c.IsActive() {
		c.p2Emitted = false
	}
	wasActive := c.IsActive()

	if damage, ok := m.(*messages.Damage); ok &&
		damage.Target == c.ID() &&
		damage.Amount > 0 &&
		!c.p2Emitted {
		c.p2Emitted = true
		c.all.EmitPhaseTransition(phases.Transition{
			SourceGUID: c.ID(),
			ToPhaseKey: NefarianPhaseKeyP2,
			Timestamp:  m.Date(),
		})
	}

	err := c.RoomMechanic.Process(m)
	if wasActive && !c.IsActive() {
		c.p2Emitted = false
	}
	return err
}

func isNefarianEntry(entry uint32) bool {
	switch entry {
	case 11583:
		return true
	case 14261, 14262, 14263, 14264, 14265, 14302:
		return true
	}
	return false
}

const broodlordLashlayerEntry = 12017
const firemawEntry = 11983

var broodlordWhelpEntries = []uint32{14022, 14024, 14025, 14023}

type whelpClearingBoss struct {
	*characters.StartsNewFight
	all          *characters.Characters
	engageReason string
}

func NewBroodlordLashlayer(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return newWhelpClearingBoss(id, all, broodlordLashlayerEntry, "broodlord_engaged")
}

func NewFiremaw(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return newWhelpClearingBoss(id, all, firemawEntry, "firemaw_engaged")
}

func newWhelpClearingBoss(id guid.GUID, all *characters.Characters, entry uint32, engageReason string) (characters.Character, bool) {
	boss, ok := characters.NewAdsGoWithBoss(entry, broodlordWhelpEntries...)(id, all)
	if !ok {
		return nil, false
	}
	return &whelpClearingBoss{
		engageReason:   engageReason,
		StartsNewFight: characters.NewStartsNewFight(boss),
		all:            all,
	}, true
}

func (c *whelpClearingBoss) Process(m messages.Message) error {
	wasActive := c.IsActive()
	if err := c.StartsNewFight.Process(m); err != nil {
		return err
	}

	if !wasActive && c.IsActive() {
		for _, entry := range broodlordWhelpEntries {
			for _, whelp := range c.all.ByEntry[entry] {
				if ender, ok := whelp.(interface {
					End(string, messages.Message, period.EndState)
				}); ok {
					ender.End(c.engageReason, m, period.EndStateReset)
				}
			}
		}
	}
	return nil
}

func NewBroodlordWhelp(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	entry, ok := id.GetEntry()
	if !ok || !slices.Contains(broodlordWhelpEntries, entry) {
		return nil, false
	}
	return characters.NewCommonCharacter(id, all).
		WithTimeoutAsDeathIf(func(all *characters.Characters) bool {
			return characters.IfEntryAlive(broodlordLashlayerEntry)(all) || characters.IfEntryAlive(firemawEntry)(all)
		}), true
}

type RazorAdCharacter struct {
	*characters.Common
	all *characters.Characters
}

func NewRazorAdCharacter(flavor database.WoWFlavor) func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
		entry, ok := id.GetEntry()
		if !ok {
			return nil, false
		}
		switch entry {
		case 12416, // Blackwing Legionnaire
			12420, // Blackwing Mage
			12422, // Death Talon Dragonspawn
			14456, // Blackwing Guardsman
			50142, // Blackwing Marksman
			52153: // Death Talon Scorcher
		default:
			return nil, false
		}

		base := characters.NewCommonCharacter(id, all)
		if flavor.Has(database.FlavorNightmareOfUrsol) {
			base.WithTimeoutAsDeath()
		}
		return &RazorAdCharacter{Common: base, all: all}, true
	}
}

func (c *RazorAdCharacter) Process(m messages.Message) error {
	cur, ok := c.Activity.Current()
	if ok {
		cur.HandleTimeout(m.Date())
	}
	return characters.ProcessCommonActivity(c, m)
}

func (c *RazorAdCharacter) Start(reason string, m messages.Message) {
	c.Common.Start(reason, m)
	c.bumpRazorgore(m)
}

func (c *RazorAdCharacter) Bump(reason string, m messages.Message) {
	c.Common.Bump(reason, m)
	c.bumpRazorgore(m)
}

func (c *RazorAdCharacter) bumpRazorgore(m messages.Message) {
	for _, razor := range c.all.ByEntry[12435] {
		boss, ok := razor.(characters.CharacterBase)
		if ok && boss.IsActive() {
			boss.Bump("razorgore_add_activity", m)
		}
	}
}

func NewRazorgore(flavor database.WoWFlavor) func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	eggThreshold := RazorgoreEggThreshold(flavor)
	return func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
		if entry, ok := id.GetEntry(); !ok || entry != 12435 {
			return nil, false
		}

		base := characters.NewCommonCharacter(id, all)
		base.SetRecentlySlainDuration(time.Second * 30)
		c := &razorgore{Common: base, all: all, eggThreshold: eggThreshold}
		return characters.NewAdsGoWithBossCustomCharacter(c, all, 12435,
			12420,
			12416,
			12422,
			50142,
			52153,
		), true
	}
}

// Phase key constants for Razorgore.
const (
	RazorgorePhaseKeyP1 = "razorgore_p1"
	RazorgorePhaseKeyP2 = "razorgore_p2"
)

// RazorgorePhaseDefinitions returns the encounter phase definitions for Razorgore.
// Exported for testing.
var RazorgorePhaseDefinitions = &phases.EncounterPhases{
	EncounterName: "Razorgore the Untamed",
	Definitions: []phases.Definition{
		{Key: RazorgorePhaseKeyP1, Name: "Adds", Order: 0},
		{Key: RazorgorePhaseKeyP2, Name: "Boss", Order: 1},
	},
}

type razorgore struct {
	// Keep Common's death handling: missing egg casts must not invalidate a kill.
	// Without a detected P2, rankings fall back to the full encounter.
	*characters.Common
	all          *characters.Characters
	eggThreshold int
	eggCount     int
	adsGone      bool
}

// PhaseDefinitions implements phases.PhaseProvider.
func (c *razorgore) PhaseDefinitions() *phases.EncounterPhases {
	if c.eggThreshold == 0 {
		return nil
	}
	return RazorgorePhaseDefinitions
}

func (c *razorgore) Process(m messages.Message) error {
	// Resolve the previous pull before counting the first egg of a new pull.
	// Timeouts can be handled by the character set between Process calls.
	if current, ok := c.Activity.Current(); ok && !c.Lookup().ExplicitEncounterActive() {
		current.HandleTimeout(m.Date())
	}
	if !c.IsActive() {
		c.eggCount = 0
		c.adsGone = false
	}
	wasActive := c.IsActive()

	if ty, ok := m.(*messages.SpellGo); ok && ty.Caster == c.ID() && ty.SpellData != nil {
		// Razorgore is MC'd and destroys eggs around the room. Count this as activity.
		if ty.SpellData.ID == 19873 || ty.SpellData.ID == 22425 {
			ty.MarkActivityStart("Razorgore destroying eggs", c.ID())
		}
		// After the flavor-specific number of "Destroy Egg" (19873) casts, the
		// phase-1 adds run away, so count them as killed.
		if c.eggThreshold > 0 && !c.adsGone && ty.SpellData.ID == 19873 {
			c.eggCount++
			if c.eggCount >= c.eggThreshold {
				c.killEggAds(m)
				c.adsGone = true
				// Emit phase transition to P2 at the threshold crossing.
				c.all.EmitPhaseTransition(phases.Transition{
					SourceGUID: c.ID(),
					ToPhaseKey: RazorgorePhaseKeyP2,
					Timestamp:  m.Date(),
				})
			}
		}
	}

	err := characters.ProcessCommonActivity(c, m)

	// Reset the egg count when the boss resets / the fight ends.
	if wasActive && !c.IsActive() {
		c.eggCount = 0
		c.adsGone = false
	}
	return err
}

// killEggAds marks the phase-1 adds as killed. In the real fight they run away
// once the flavor-specific egg threshold is reached; we model that as a death.
func (c *razorgore) killEggAds(m messages.Message) {
	for _, entry := range []uint32{
		12416, // Blackwing Legionnaire
		12420, // Blackwing Mage
		12422, // Death Talon Dragonspawn
		50142, // Blackwing Marksman
		52153, // Death Talon Scorcher
		14456, // Blackwing Guardian
	} {
		for _, add := range c.all.ByEntry[entry] {
			if canDie, ok := add.(characters.CanDie); ok {
				canDie.Died("razorgore_eggs_destroyed", m)
			}
		}
	}
}

func NewShadowflameSpark(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, ok := id.GetEntry(); !ok || entry != 65151 {
		return nil, false
	}

	all.DB().UpdateUnitName(id, "Shadowflame Spark")
	return &shadowflameSpark{Common: characters.NewCommonCharacter(id, all), all: all}, true
}

type shadowflameSpark struct {
	*characters.Common
	done bool
	all  *characters.Characters
}

func (c *shadowflameSpark) Process(m messages.Message) error {
	if c.done {
		return nil
	}
	if c.IsActive() {
		// Sometimes the name does not get recorded. Summonables and all that :cry:
		c.all.DB().UpdateUnitName(c.ID(), "Shadowflame Spark")
		ebonroc := c.all.ByEntry[14601]
		for _, char := range ebonroc {
			if char.IsActive() {
				c.all.DB().UpdateOwner(c.ID(), char.ID())
			}
		}

		c.Died("sparks vanish and do not count", m)
		c.done = true
		return nil
	}
	return c.Common.Process(m)

}

func NewVaelChained(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	// V+ only
	if entry, ok := id.GetEntry(); !ok || entry != 25123 {
		return nil, false
	}

	base := characters.NewCommonCharacter(id, all)
	base.SetRecentlySlainDuration(time.Second * 45)
	return base, true
}

// NewBWLPassiveController keeps pre-fight Nefarius and domination orb
// from contributing activity. The encounter bosses remain separate identities.
func NewBWLPassiveController(id guid.GUID, _ *characters.Characters) (characters.Character, bool) {
	if !id.IsCreature() {
		return nil, false
	}
	entry, ok := id.GetEntry()
	if !ok || (entry != 10162 && entry != 14453) {
		return nil, false
	}
	return characters.NewNeverActive(id), true
}

// NewShadowflameJet keeps these hostile elementals from starting or extending fights.
func NewShadowflameJet(id guid.GUID, _ *characters.Characters) (characters.Character, bool) {
	entry, ok := id.GetEntry()
	if !ok || entry != 29476 || !id.IsCreature() {
		return nil, false
	}
	return characters.NewNeverActive(id), true
}
