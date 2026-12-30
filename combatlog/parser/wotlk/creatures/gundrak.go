package creatures

import (
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

// NewDrakkariFrenzy is for the fish
func NewDrakkariFrenzy(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, ok := id.GetEntry(); !ok || entry != 29834 {
		return nil, false
	}

	c := characters.NewCommonCharacter(id, all)
	c.WithTimeoutAsDeath()
	c.WithTimeout(time.Second * 10)
	return c, true
}

// Living Mojo can disappear without a death event when it activates Drakkari
// Colossus. Standalone Mojo pulls keep the normal inactivity timeout.
func NewLivingMojo(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	if entry, ok := id.GetEntry(); !ok || entry != 29830 {
		return nil, false
	}

	const drakkariColossus = 29307
	return characters.NewCommonCharacter(id, all).
		WithTimeoutAsDeathIf(characters.IfEntryAlive(drakkariColossus)), true
}
