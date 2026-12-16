package instances

import (
	"context"
	"reflect"

	"github.com/Emyrk/chronicle/combatlog/parser/common/armory"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/instancehook"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/google/uuid"
)

type EmitStrategy string

const (
	EmitAllActive  EmitStrategy = "all_active"
	EmitAllPlayers EmitStrategy = "all_players"
)

// Verify interface compliance.
var _ instancehook.Hook = (*CombatantInfoEmitter)(nil)
var _ characters.SetHook = (*CombatantInfoEmitter)(nil)

// CombatantInfoEmitter injects Combatant messages into the current fight's
// event builder when a fight starts, snapshotting each active player's gear,
// talents, and other COMBATANT_INFO data.
type CombatantInfoEmitter struct {
	instancehook.BaseHook

	armory     *armory.Tracker
	characters *characters.Characters
	units      *unitdb.Units
	emit       func(*messages.Combatant)
	strategy   EmitStrategy
	emitted    map[guid.GUID]combatant.Combatant
}

// characters.SetHook — emit combatant info when a player becomes active mid-fight.
func (ce *CombatantInfoEmitter) ActivityChange(m messages.Message, chars ...characters.Character) {
	for _, c := range chars {
		if !c.IsActive() || !c.ID().IsPlayer() {
			continue
		}
		player, ok := ce.player(c.ID())
		if !ok {
			continue
		}
		ce.emitSnapshot(&messages.Combatant{
			MessageBase: messages.Base(m.Date()),
			Combatant:   player,
		})
	}
}

// characters.SetHook — no-op.
func (ce *CombatantInfoEmitter) CharacterAdded(_ messages.Message, _ ...characters.Character) {}

// instancehook.Hook emits corrections after armory resolves new talent evidence.
func (ce *CombatantInfoEmitter) ProcessMessage(active bool, _ uuid.UUID, m messages.Message) error {
	if !active {
		return nil
	}
	switch m.(type) {
	case *messages.SpellGo, *messages.Cast, *messages.Combatant, *messages.CombatantTalents, *messages.Unit, *messages.Aura: //nolint:staticcheck // Deliberate support for the legacy CAST transport.
	default:
		return nil
	}
	// Armory runs first. Revisit only affected players, not the raid on each event.
	for _, id := range m.Affects() {
		if !id.IsPlayer() {
			continue
		}
		player, ok := ce.player(id)
		if !ok {
			continue
		}
		previous, emitted := ce.emitted[id]
		if emitted && previous.TalentEpoch == player.TalentEpoch && reflect.DeepEqual(previous.Talents, player.Talents) && reflect.DeepEqual(previous.InferredSpecialization, player.InferredSpecialization) {
			continue
		}
		if !emitted && player.InferredSpecialization == nil {
			continue
		}
		ce.emitSnapshot(&messages.Combatant{MessageBase: messages.Base(m.Date()), Combatant: player})
	}
	return nil
}

func (ce *CombatantInfoEmitter) emitSnapshot(m *messages.Combatant) {
	if ce.emitted == nil {
		ce.emitted = make(map[guid.GUID]combatant.Combatant)
	}
	ce.emitted[m.Guid] = m.Combatant
	ce.emit(m)
}

// instancehook.Hook
func (ce *CombatantInfoEmitter) Finalize(_ context.Context) error { return nil }

// instancehook.Hook — emit combatant info for all active players when a fight starts.
func (ce *CombatantInfoEmitter) FightStarted(_ uuid.UUID, m messages.Message) {
	ce.emitted = make(map[guid.GUID]combatant.Combatant)
	switch ce.strategy {
	case EmitAllActive:
		ce.emitAllActive(m)
	case EmitAllPlayers:
		for id := range ce.armory.Players {
			player, _ := ce.player(id)
			ce.emitSnapshot(&messages.Combatant{
				MessageBase: messages.Base(m.Date()),
				Combatant:   player,
			})
		}
	default:
		ce.emitAllActive(m)
	}
}

// player prefers instance-local state, then fills missing metadata from the
// parse-wide unit catalog. Combatant snapshots are often logged once before a
// sequence of dungeon wings, while each wing has its own armory tracker.
func (ce *CombatantInfoEmitter) player(id guid.GUID) (combatant.Combatant, bool) {
	player, ok := ce.armory.Players[id]
	if ce.units == nil {
		return player, ok
	}
	parseWide, parseWideOK := ce.units.GetPlayer(id)
	if !ok {
		return parseWide, parseWideOK
	}
	if parseWideOK {
		player.MergeExisting(parseWide)
		// Talent state is parse-wide and may explicitly clear an instance's old build.
		player.Talents = parseWide.Talents
		player.InferredSpecialization = parseWide.InferredSpecialization
		player.TalentEpoch = parseWide.TalentEpoch
	}
	player.RawRealm = ce.units.PlayerRawRealm(id, player.Name, player.RawRealm)
	return player, true
}

// instancehook.Hook — no-op on fight end (gear snapshot at start is sufficient).
func (ce *CombatantInfoEmitter) FightEnded(_ uuid.UUID, _ messages.Message) {}

func (ce *CombatantInfoEmitter) emitAllActive(m messages.Message) {
	_ = ce.characters.All.ForEach(func(char characters.Character) error {
		if !char.IsActive() || !char.ID().IsPlayer() {
			return nil
		}
		player, ok := ce.player(char.ID())
		if !ok {
			return nil
		}
		ce.emitSnapshot(&messages.Combatant{
			MessageBase: messages.Base(m.Date()),
			Combatant:   player,
		})
		return nil
	})
}
