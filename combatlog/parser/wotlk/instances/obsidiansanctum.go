package instances

import (
	"fmt"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/instancehook"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
)

const (
	powerOfTenebron chrondbc.SpellID = 61248
	powerOfShadron  chrondbc.SpellID = 58105
	powerOfVesperon chrondbc.SpellID = 61251
)

type sartharionDrakePowerActivity struct{}

func (*sartharionDrakePowerActivity) ProcessMessage(msg messages.Message) error {
	aura, ok := msg.(*messages.Aura)
	if !ok || aura.Source == nil || aura.SpellData == nil || aura.Amount <= 0 {
		return nil
	}

	var expectedEntry uint32
	switch aura.SpellData.ID {
	case powerOfTenebron:
		expectedEntry = 30452
	case powerOfShadron:
		expectedEntry = 30451
	case powerOfVesperon:
		expectedEntry = 30449
	default:
		return nil
	}

	entry, ok := aura.Source.GetEntry()
	if !ok || entry != expectedEntry {
		return nil
	}

	aura.MarkActivityStart("sartharion drake power", *aura.Source)
	return nil
}

// Reuse participating-drake evidence, including power auras promoted to activity
// by sartharionDrakePowerActivity. Count distinct entries, not creature GUIDs.
// Like the old encounter-name split, absence of participating drakes means 0D;
// historical rows without this finalized classification remain unknown.
func sartharionEncounterVariant(enc *encounter.Encounter, flavor database.WoWFlavor, _ []instancehook.Preprocessor) string {
	if !flavor.Has(database.FlavorWrath) || !enc.Boss || enc.Name != "Sartharion" || enc.Combat.MapID != 615 {
		return ""
	}
	if enc.KillType != encounter.KillTypeClean && enc.KillType != encounter.KillTypePartial {
		return ""
	}
	if enc.Combat.Start.IsZero() || !enc.Combat.End.After(enc.Combat.Start) {
		return ""
	}
	drakes := map[uint32]bool{}
	hasBoss := false
	for _, participant := range enc.Combat.Hostiles {
		entry, ok := participant.ID.GetEntry()
		if !ok {
			continue
		}
		switch entry {
		case 28860:
			hasBoss = true
		case 30449, 30451, 30452:
			drakes[entry] = true
		}
	}
	if !hasBoss {
		return ""
	}
	return fmt.Sprintf("drakes_%d", len(drakes))
}
