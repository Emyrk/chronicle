// Package playercounters counts per-player events across the entire instance, including downtime.
package playercounters

import (
	"context"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/instancehook"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/google/uuid"
)

const CrittersKilled = "critters_killed"

type Tracker struct {
	instancehook.BaseHook
	units             *unitdb.Units
	identifier        unitdb.CategoryIdentifier
	checked, disabled bool
	counts            map[guid.GUID]map[string]int32
}

func NewTracker(units *unitdb.Units, identifier unitdb.CategoryIdentifier) *Tracker {
	return &Tracker{units: units, identifier: identifier}
}

func (t *Tracker) ProcessMessage(_ bool, _ uuid.UUID, m messages.Message) error {
	// Decide once from the first instance message, including downtime. A log
	// crossing midnight must not start collecting counters halfway through.
	if !t.checked {
		t.checked = true
		t.disabled = m.Date().Before(time.Date(2027, time.January, 1, 0, 0, 0, 0, time.UTC))
	}
	if t.disabled {
		return nil
	}
	slain, ok := m.(*messages.Slain)
	if !ok || slain.Killer == nil || t.units.Category(slain.Victim, t.identifier) != unitdb.CategoryCritter {
		return nil
	}
	t.increment(*slain.Killer, CrittersKilled)
	return nil
}

func (t *Tracker) increment(player guid.GUID, key string) {
	if !player.IsPlayer() {
		owner := t.units.Classify(player).Relation.Owner
		if owner == nil || !owner.IsPlayer() {
			return
		}
		player = *owner
	}
	if player == 0 {
		return
	}
	if t.counts == nil {
		t.counts = make(map[guid.GUID]map[string]int32)
	}
	if t.counts[player] == nil {
		t.counts[player] = make(map[string]int32)
	}
	t.counts[player][key]++
}

func (t *Tracker) Finalize(context.Context) error { return nil }

func (t *Tracker) Result() map[guid.GUID]map[string]int32 {
	if t == nil {
		return nil
	}
	return t.counts
}
