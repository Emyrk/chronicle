package creatures

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/creatures"
	"github.com/Emyrk/chronicle/database"
)

func AzerothServersideCoreCharacterFactories() []characters.CharacterFactory {
	return []characters.CharacterFactory{
		// Global
		creatures.NewTotemCharacter,
		creatures.NewCritterCharacter,
		creatures.NewObject,

		func(id guid.GUID, chars *characters.Characters) (characters.Character, bool) {
			return NewLogBasedCharacter(id, chars), true
		},
	}
}

// TODO: Move this to common
func NewCharacterFactories(flavor database.WoWFlavor) []characters.CharacterFactory {
	cres := creatures.VanillaCharacterFactories(flavor)
	if flavor.Has(database.FlavorTBC, database.FlavorWrath) {
		tbc := characters.CreatureFactories(
			// Karazhan
			NewAttumenTheHuntsman,
			// Serpentshrine Cavern
			NewCoilfangGuardian,
			NewTaintedElementals,
			NewMorogrimTidewalker,
			NewLeotherasTheBlind,
			// Tempest Keep
			NewKaelThasEncounterCharacter,
			// Black Temple
			NewReliquaryEncounterCharacter,
		)
		cres = append(tbc, cres...)
	}
	if flavor.Has(database.FlavorWrath) {
		wrath := characters.CreatureFactories(
			// Naxxramas
			NewGothik,

			// Violet Hold
			NewVoidSentry,

			// The Nexus
			NewAzureEnforcer,
			NewCrazedManaWraith,
			NewMageHunterAscendant,
			NewCrystallineFrayer,

			// Hellfire Ramparts
			NewOmarTheUnscarred,

			// Gundrak
			NewDrakkariFrenzy,
			NewLivingMojo,

			// Halls of Stone
			NewSjonnirAdd,
			NewTribunal,

			// The Oculus
			NewUrom,

			// Underbog
			NewClaw,

			// Vault of Archavon
			NewEmalon,

			// Obsidian Sanctum
			NewSarthrion,
			NewObsidianSanctumAcolyte,

			// Eye of Eternity
			NewMalygos,
			NewNexusLord,
			NewScionOfEternity,
			NewPowerSpark,

			// Culling of Strathlome
			NewMalGanis,

			// Ruby Sanctum
			NewHalionCharacter,

			// Icecrown Citadel
			NewDeathspeakerHighPriest,
			NewLadyDeathwhisper,
			NewGunshipBattleCharacter,
			NewProfessorPutricide,
			NewValithriaDreamwalker,
			NewSindragosa,
			NewLichKing,

			// Ulduar,
			NewXT002,
			NewIgnisIronConstruct,
			NewAlgalon,
			NewAssemblyOfIronCharacter,
			NewRazorscaleAdd,
			NewFreyaEncounterCharacter,
			NewHodirEncounterCharacter,
			NewKologarnEncounterCharacter,
			NewSif,
			NewThorimEncounterCharacter,
			NewMimironBoomerXP500,
			NewMimironEncounterCharacter,
			NewYoggSaronGuardian,
			NewYoggSaronEncounterCharacter,
		)
		// Gunship objects, Putricide, Mechanolift, Vortex, Kologarn, Mimiron's
		// machines, and Yogg-Saron can use vehicle GUIDs, so they must not rely
		// solely on the CreatureFactories wrappers.
		wrath = append(wrath,
			NewXT002,
			NewGunshipBattleCharacter,
			NewProfessorPutricide,
			NewFlameLeviathan,
			NewSaroniteVapors,
			NewGeneralVezax,
			NewMechanolift,
			NewVortex,
			NewKologarnEncounterCharacter,
			NewMimironEncounterCharacter,
			NewYoggSaronEncounterCharacter,
		)
		cres = append(wrath, cres...)
	}

	return cres
}
