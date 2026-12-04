package characters

import (
	"fmt"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/characterset"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/phases"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
)

type CharacterFactory func(id guid.GUID, chars *Characters) (Character, bool)

// CreatureFactories restricts encounter-specific factories to creature GUIDs.
// Entry IDs are also encoded in pet, vehicle, and object GUIDs, so factories
// that match only on GetEntry can otherwise misclassify an unrelated unit.
func CreatureFactories(factories ...CharacterFactory) []CharacterFactory {
	wrapped := make([]CharacterFactory, 0, len(factories))
	for _, factory := range factories {
		wrapped = append(wrapped, func(id guid.GUID, chars *Characters) (Character, bool) {
			if !id.IsCreature() {
				return nil, false
			}
			return factory(id, chars)
		})
	}
	return wrapped
}

type SetHook interface {
	// ActivityChange is invoked every time a character's activity status changes.
	// This happens AFTER the message is processed by the character.
	ActivityChange(m messages.Message, chars ...Character)
	// CharacterAdded is invoked when a new character is added to the Characters
	// list. This happens BEFORE any messages are processed for the character, so it
	// may not have any state yet.
	CharacterAdded(m messages.Message, chars ...Character)
}

type Characters struct {
	All *characterset.Set[Character]
	// ByEntry only works on creatures
	ByEntry   map[uint32][]Character
	db        *unitdb.Units
	factories []CharacterFactory
	idf       *identifier.Identifier

	sharedState map[string]any

	noKnownParticipantsAlive func() bool

	// TODO: unroll hooks?
	hooks           []SetHook
	activityChanged map[Character]struct{}

	// phaseTransitionCb is set by hookable to record phase transitions on the
	// active ongoingFight. Characters call EmitPhaseTransition which forwards
	// here when set.
	phaseTransitionCb phases.TransitionCallback

	// stagedTransitions holds transitions emitted during Characters.Process
	// before the fight detection callback is installed. Hookable drains these
	// after fight start to apply them to the live phase tracker.
	stagedTransitions []phases.Transition

	// explicitEncounter is set while a combat-log supplied encounter window is
	// active. Character inactivity timeouts are suppressed until its END record.
	explicitEncounter bool

	lastServerActivity time.Time
}

// Only a sustained absence of messages can justify extending activity from
// local cast failures. Conservatively treat every other recorded message as
// server progress, including non-combat observations and unknown records.
const clientCastFailureQuietPeriod = 25 * time.Second

func isServerActivity(m messages.Message) bool {
	if m.IsSynthetic() {
		return false
	}
	if failure, ok := m.(*messages.SpellFail); ok {
		return failure.FailedByServer
	}
	return true
}

func NewCharacters(db *unitdb.Units, factories []CharacterFactory, id *identifier.Identifier) *Characters {
	return &Characters{
		db:          db,
		factories:   factories,
		idf:         id,
		All:         characterset.New[Character](),
		ByEntry:     make(map[uint32][]Character),
		sharedState: make(map[string]any),
	}
}

// SetNoKnownParticipantsAliveProvider installs the current fight's player-life signal.
func (c *Characters) SetNoKnownParticipantsAliveProvider(provider func() bool) {
	c.noKnownParticipantsAlive = provider
}

// NoKnownParticipantsAlive reports whether no observed player can keep fighting,
// including living players protected by Divine Intervention or using Feign Death.
func (c *Characters) NoKnownParticipantsAlive() bool {
	return c.noKnownParticipantsAlive != nil && c.noKnownParticipantsAlive()
}

func (c *Characters) RegisterHook(hook SetHook) {
	c.hooks = append(c.hooks, hook)
}

// SetPhaseTransitionCallback installs the callback that specialized characters
// use to emit phase transitions. Hookable sets this so transitions are recorded
// on the active ongoingFight.
func (c *Characters) SetPhaseTransitionCallback(cb phases.TransitionCallback) {
	c.phaseTransitionCb = cb
}

// EmitPhaseTransition forwards a phase transition to the installed callback.
// When no callback is installed, the transition is staged so that hookable can
// drain it after fight detection on the same message.
func (c *Characters) EmitPhaseTransition(t phases.Transition) {
	if c.phaseTransitionCb != nil {
		c.phaseTransitionCb(t)
	} else {
		c.stagedTransitions = append(c.stagedTransitions, t)
	}
}

// DrainStagedTransitions returns and clears any transitions that were staged
// because they were emitted before a fight callback was installed.
func (c *Characters) DrainStagedTransitions() []phases.Transition {
	if len(c.stagedTransitions) == 0 {
		return nil
	}
	staged := c.stagedTransitions
	c.stagedTransitions = nil
	return staged
}

func (c *Characters) Save(key string, value any) {
	c.sharedState[key] = value
}

func (c *Characters) Load(key string) (any, bool) {
	val, ok := c.sharedState[key]
	return val, ok
}

func (c *Characters) Delete(key string) {
	delete(c.sharedState, key)
}

func (c Characters) Get(id guid.GUID) (Character, bool) {
	char, exists := c.All.Get(id)
	return char, exists
}

func (c Characters) GetInfo(id guid.GUID) (unitinfo.Info, bool) {
	return c.db.Get(id)
}

func (c Characters) DB() *unitdb.Units {
	return c.db
}

func (c *Characters) Add(id guid.GUID, now time.Time) (_ Character, newChar bool) {
	char, exists := c.All.Get(id)
	if !exists {
		newChar = true
		if c.db.Category(id, c.idf) == unitdb.CategoryCritter {
			char = NewNeverActive(id)
		}
		for _, factory := range c.factories {
			if char != nil {
				break
			}
			if specialChar, ok := factory(id, c); ok {
				char = specialChar
				break
			}
		}

		if char == nil {
			// Just assume they are a normal character then
			cc := NewCommonCharacter(id, c)
			dent := c.idf.IdentifyUnit(id)
			if dent.Affiliation == types.AffiliationHostile && dent.Boss {
				// Bosses tend to have lingering effects.
				cc.SetRecentlySlainDuration(time.Second * 45)
			}
			char = cc
		}

		if id.IsCreature() {
			entry, _ := id.GetEntry()
			c.ByEntry[entry] = append(c.ByEntry[entry], char)
		}

		char.SetPeriodHook(period.HookFunction(func(m messages.Message) {
			if c.activityChanged == nil {
				c.activityChanged = make(map[Character]struct{})
			}
			c.activityChanged[char] = struct{}{}
		}))

		c.All.Add(char, now)
	}

	// Always touch the character
	c.All.Touch(char.ID(), now)
	return char, newChar
}

func (c *Characters) ExplicitEncounterActive() bool {
	return c.explicitEncounter
}

// EndActive ends the active periods for the selected characters and immediately
// notifies character hooks about the activity changes.
func (c *Characters) EndActive(reason string, m messages.Message, endState period.EndState, ids ...guid.GUID) bool {
	for _, id := range ids {
		char, ok := c.Get(id)
		if !ok || !char.IsActive() {
			continue
		}
		ender, ok := char.(interface {
			End(string, messages.Message, period.EndState)
		})
		if !ok {
			continue
		}
		ender.End(reason, m, endState)
		c.All.Touch(id, m.Date())
	}
	return c.notifyActivityChanged(m)
}

func (c *Characters) notifyActivityChanged(m messages.Message) bool {
	if len(c.activityChanged) == 0 {
		return false
	}

	list := make([]Character, 0, len(c.activityChanged))
	for char := range c.activityChanged {
		list = append(list, char)
	}
	for _, hook := range c.hooks {
		hook.ActivityChange(m, list...)
	}
	c.activityChanged = nil
	return true
}

// TODO: Maybe a "synthetic" boolean should exist on message base. This would
// allow inserting custom messages for totems/pets that indicate their death/recall.
// This would have to be returned here to be added to the message stream.
// Idk how feasible that is though. Maybe the original processor can handle this
// for general types.
func (c *Characters) Process(m messages.Message) (bool, error) {
	defer func() { c.activityChanged = nil }()
	c.processNewCharacters(m)

	if isServerActivity(m) && m.Date().After(c.lastServerActivity) {
		c.lastServerActivity = m.Date()
	}
	serverQuiet := !c.lastServerActivity.IsZero() && m.Date().Sub(c.lastServerActivity) >= clientCastFailureQuietPeriod

	boundary, isBoundary := m.(*messages.EncounterBoundary)
	if isBoundary {
		c.explicitEncounter = boundary.Active || boundary.PreserveActivity
	}

	forAllErr := c.All.ForEachAwake(m.Date(), func(char Character) error {
		before := char.IsActive()
		if isBoundary && before && !boundary.PreserveActivity {
			reason := "encounter end"
			if boundary.Active {
				reason = "encounter start"
			}
			if ender, ok := char.(interface {
				End(string, messages.Message, period.EndState)
			}); ok {
				ender.End(reason, m, period.EndStateReset)
			}
		}

		// During a recording/network stall, local cast failures may continue while
		// all other recorded messages disappear. Only extend after 25 seconds
		// of silence; a single other message restarts that wait.
		// Bump only existing creature activity; normal timeout processing still
		// runs first, so a late failure cannot revive an expired period.
		if failure, ok := m.(*messages.SpellFail); ok && !failure.FailedByServer && !failure.IsSynthetic() && serverQuiet && before && char.ID().IsCreature() {
			failure.MarkActivityBump("client-side cast failure keepalive", char.ID())
		}

		// TODO: Dead characters that will never return should be removed from processing?
		// Or at least have some kind of speedup
		err := char.Process(m)
		if err != nil {
			return fmt.Errorf("processing character %s: %w", char.ID().String(), err)
		}

		if before != char.IsActive() {
			// Touch each time the character changes activity status.
			c.All.Touch(char.ID(), m.Date())
		}
		return nil
	})

	return c.notifyActivityChanged(m), forAllErr
}

// processNewCharacters adds any missing characters to the full character list.
func (c *Characters) processNewCharacters(m messages.Message) {
	var created []Character
	// Add all affected characters to the instance's character list
	for _, id := range m.Affects() {
		if char, changed := c.Add(id, m.Date()); changed {
			created = append(created, char)
		}
	}
	if len(created) > 0 {
		for _, hook := range c.hooks {
			hook.CharacterAdded(m, created...)
		}
	}
}
