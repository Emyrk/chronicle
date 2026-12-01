package creatures

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

func NewSarthrion(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	return characters.NewAdsGoWithBoss(
		28860,
		30643, // Lava Blaze
		31218, // Acolyte of Shadron
		31219, // Acolyte of Vesperon
		30449, // Vesperon
		30451, // Shadron
		30452, // Tenebron
	)(id, all)
}

func NewObsidianSanctumAcolyte(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	entry, ok := id.GetEntry()
	if !ok || (entry != 31218 && entry != 31219) {
		return nil, false
	}

	// Portal-realm deaths can be invisible to the recorder.
	return characters.NewCommonCharacter(id, all).WithTimeoutAsDeath(), true
}
