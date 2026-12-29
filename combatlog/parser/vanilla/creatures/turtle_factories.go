package creatures

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
)

// VanillaCharacterFactories returns the CharacterFactory list for vanilla
// WoW content. The flavor tags control which content-specific factories are
// included (e.g. Turtle-custom bosses, VanillaPlus encounters, Nightmare of
// Ursol content). Call with an empty flavor to get the base vanilla set.
func VanillaCharacterFactories(flavor database.WoWFlavor) []characters.CharacterFactory {
	cres := []characters.CharacterFactory{
		// ── Global (always included) ───────────────────────────────────
		NewTotemCharacter,
		NewCritterCharacter,
		NewObject,
	}

	cres = append(cres, characters.CreatureFactories(
		// ── Stock vanilla content ──────────────────────────────────────
		// SFK
		NewHauntingSpirit,
		NewArchmageArgual,

		// Sunken Temple
		NewAtalalDeathwalkerSpirit,
		// Wailing Caverns
		NewDiscipleOfNaralex,
		// Deadmines
		NewSneedShredder,
		NewEdwinVanCleef,
		// Dire Maul
		NewImmolthar,
		EyeofImmolthar,
		NewKingGordok,
		// Molten Core
		NewCoreHoundCharacter,
		NewMajordomoPartyCharacter,
		NewIncindisCharacter,
		NewSonOfTheFlameCharacter,
		NewSulfuronHarbingerCharacter,
		NewSmoldarisBasaltharCharacter,
		NewSorcererThaneCharacter,
		NewRagnarosCharacter,
		NewCoreRager,
		NewGolemaggCharacter(flavor),
		// Blackwing Lair
		NewBWLPassiveController,
		NewBroodlordLashlayer,
		NewFiremaw,
		NewBroodlordWhelp,
		NewRazorgore(flavor),
		NewRazorAdCharacter(flavor),
		NewShadowflameSpark,
		NewNefarian,
		NewVaelChained,
		// Onyxia
		NewOnyxiaCharacter(flavor),
		NewBroodcommanderAxelusCharacter(flavor),
		// Zul'Gurub
		NewHighPriestArlokk,
		NewHighPriestMarli,
		NewHighPriestessJeklik,
		NewHighPriestThekalParty,
		NewJindoHexxer,
		NewShadeOfJindo,
		NewHooktoothFrenzy,
		// Scholomance
		NewJandiceBarov,
		NewDiseasedGhoul,
		// Stratholme
		NewCryptScarab,
		// AQ 40
		NewCthun,
		NewTentacles,
		// Naxx
		NewNothThePlaguebringer,
		NewMaexxna,
		NewGluth,
		NewGrobbulus,
		NewAnubRekhan,
		NewThaddiusParty,
		NewGothikRoom,
		NewKelThuzadRoom,
		NewHeiganTheUnclean,
		NewPlagueBeast,
		NewDiseasedMaggot,
		NewEyeStalk,
		// L/UBRS
		NewMotherSmolderweb,
	)...)

	// ── VanillaPlus content ────────────────────────────────────────
	if flavor.Has(database.FlavorVanillaPlus) {
		cres = append(cres, characters.CreatureFactories(
			// SM (V+)
			NewVanillaPlusMograineCharacter,
			NewVanillaPlusSMSoul,
			NewVanillaPlusSMSoulHunter,
			NewVanillaPlusBrotherMicheal,
			NewVanillaPlusBloodaxeWorgPup,
			NewVanillaPlusScarletCharger,
			NewVanillaPlusScarletSharpshooter,
			NewVanillaPlusScarletSorcerer,
		)...)
	}

	if flavor.Has(database.FlavorOctoWoW) {
		// Zul'Gurub: Enslave Demon.
		cres = append(cres,
			characters.NewIgnoreWhilePossessed(15111, 11726), // Mad Servant
			characters.NewIgnoreWhilePossessed(15146, 11726), // Mad Voidwalker
		)
	}

	// ── Nightmare of Ursol content (Turtle, OctoWoW) ───────────────
	if flavor.Has(database.FlavorNightmareOfUrsol) {
		cres = append(cres, characters.CreatureFactories(
			// Blackwing Lair
			NewShadowflameJet,
			// Zul'Gurub
			NewPortalOfMadness,
			// Timbermaw Hold
			NewArchdruidKronn,
			NewKronnSummon,
			NewKarrsh,
			NewChieftainPartath,
			NewOrmanos,
			NewUrsol,
			NewUrsolAdd,
			NewVileSkitterer,
			NewSelenaxxFoulheart,
			NewLoktanagTheVile,
			NewPerotharn,
		)...)
	}

	// ── Turtle WoW custom content ──────────────────────────────────
	if flavor.Has(database.FlavorTurtle) || flavor.Has(database.FlavorOctoWoW) || flavor.Has(database.FlavorNightmareOfUrsol) {
		cres = append(cres, characters.CreatureFactories(
			// Kara 40
			NewNetherInfernal,
			NewKruul,
			NewKing,
			NewMephistroth,
			NewDemonicEye,
			NewSanvTasDal,
			NewDraeneiNetherWalker,
			NewKeeperGnarlmoon,
			NewAnomalus,
			NewEchoOfMedivh,
			NewFragmentOfRupturan,
			NewRupturanTheBroken,
			NewFelheart,
			NewLivingStone,
			NewIncantagos,
			NewManascaleSuppressor,
			NewNightmareCrawler,
			NewLingeringAstrologist,
			NewGreenAffinity,
			// Emerald Sanctum
			NewSolnius,
		)...)
	}

	if flavor.Has(database.FlavorLunatic) {
		cres = append(cres, characters.CreatureFactories(
			// RFC
			NewNeeruFireblade,
		)...)
	}

	if flavor.Has(database.FlavorWoWForever) {
		cres = append(cres, characters.CreatureFactories(newBarrowDeepsBoss)...)
	}
	return cres
}

func newBarrowDeepsBoss(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
	const khalith, arrax = 259902, 271308
	entry, _ := id.GetEntry()
	switch entry {
	case khalith:
		return characters.NewPairedBoss(characters.NewCommonCharacter(id, all), arrax), true
	case arrax:
		return characters.NewPairedBoss(characters.NewCommonCharacter(id, all), khalith), true
	}
	return nil, false
}

// TurtleCharacterFactories is a convenience alias for
// VanillaCharacterFactories with the full Turtle flavor set.
// Deprecated: prefer VanillaCharacterFactories(flavor) for new code.
func TurtleCharacterFactories() []characters.CharacterFactory {
	return VanillaCharacterFactories(database.WoWFlavor{
		database.FlavorVanilla,
		database.FlavorNightmareOfUrsol,
		database.FlavorTurtle,
	})
}
