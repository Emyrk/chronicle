package registry

import (
	"context"
	"log/slog"
	"slices"
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestNightmareOfUrsolRegistryResolvesRockOfDesolation(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	reg := RegistryForFlavor(slog.Default(), flavor)
	instance := reg.GetInstance(
		context.Background(),
		false,
		zone.Zone{Name: "荒芜巨岩", IsInstance: true, InstanceType: "raid"},
		unitdb.New(flavor),
		flavor,
	)

	require.NotNil(t, instance)
	require.Equal(t, "Tower of Karazhan", instance.Name())
}

func TestNightmareOfUrsolRegistryResolvesChineseTimbermawHoldOnlyAsRaid(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	reg := RegistryForFlavor(slog.Default(), flavor)

	overworld := reg.GetInstance(
		context.Background(),
		false,
		zone.Zone{Name: "木喉要塞", IsInstance: false, InstanceType: "none"},
		unitdb.New(flavor),
		flavor,
	)
	require.Nil(t, overworld)

	raid := reg.GetInstance(
		context.Background(),
		false,
		zone.Zone{Name: "木喉要塞", IsInstance: true, InstanceType: "raid"},
		unitdb.New(flavor),
		flavor,
	)
	require.NotNil(t, raid)
	require.Equal(t, "Timbermaw Hold", raid.Name())
}

func TestWrathRegistryReplacesClassicOnyxia(t *testing.T) {
	t.Parallel()

	tbc := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorTBC}).EntryByName("Onyxia's Lair")
	require.NotNil(t, tbc)
	require.NotNil(t, tbc.SpeedrunRules)
	require.Equal(t, []uint32{10184, 45133}, tbc.SpeedrunRules.Requirements[0].EntryIDs)

	wrath := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorWrath}).EntryByName("Onyxia's Lair")
	require.NotNil(t, wrath)
	require.NotNil(t, wrath.SpeedrunRules)
	require.Nil(t, wrath.SpeedrunRules.LevelRange)
	require.Equal(t, []uint32{10184}, wrath.SpeedrunRules.Requirements[0].EntryIDs)
}

func TestChromieCraftOnyxiaHasNoSpeedrunRules(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{database.FlavorWrath, database.FlavorChromieCraft}
	registry := RegistryForFlavor(nil, flavor)

	onyxia := registry.EntryByName("Onyxia's Lair")
	require.NotNil(t, onyxia)
	require.Nil(t, onyxia.SpeedrunRules)
	require.NotContains(t, registry.SpeedrunRules(), "Onyxia's Lair")
}

func TestProgressionOnyxiaHasSeparateSpeedrunRules(t *testing.T) {
	t.Parallel()

	flavor := database.WoWFlavor{
		database.FlavorWrath,
		database.FlavorAzerothcore,
		database.FlavorAzerothcoreProgression,
	}
	rules := RegistryForFlavor(nil, flavor).SpeedrunRules()

	classic := rules["Onyxia Classic"]
	require.NotNil(t, classic)
	require.Equal(t, []uint32{301000}, classic.Requirements[0].EntryIDs)
	require.Equal(t, []uint32{301002}, classic.Requirements[1].EntryIDs)
	require.NotNil(t, classic.LevelRange)
	require.Equal(t, int32(60), classic.LevelRange.MaxLevel)

	wrath := rules["Onyxia's Lair"]
	require.NotNil(t, wrath)
	require.Equal(t, []uint32{10184}, wrath.Requirements[0].EntryIDs)
	require.Nil(t, wrath.LevelRange)
}

func TestFlavoredDeadminesHostiles(t *testing.T) {
	t.Parallel()

	vanilla := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorVanilla}).EntryByName("Deadmines")
	require.NotNil(t, vanilla)
	for _, entry := range []uint32{61962, 912408, 61963} {
		require.NotContains(t, vanilla.HostileEntries, entry)
	}

	lunatic := RegistryForFlavor(nil, database.WoWFlavor{
		database.FlavorVanilla,
		database.FlavorLunatic,
	}).EntryByName("Deadmines")
	require.NotNil(t, lunatic)
	for _, entry := range []uint32{61962, 912408, 61963} {
		require.NotContains(t, lunatic.HostileEntries, entry)
	}

	nightmare := RegistryForFlavor(nil, database.WoWFlavor{
		database.FlavorVanilla,
		database.FlavorNightmareOfUrsol,
	}).EntryByName("Deadmines")
	require.NotNil(t, nightmare)
	manufacturedGolem := nightmare.HostileEntries[61962]
	require.Equal(t, "Manufactured Golem", manufacturedGolem.Name)
	require.False(t, manufacturedGolem.Boss)
	masterpieceHarvester := nightmare.HostileEntries[61963]
	require.Equal(t, "Masterpiece Harvester", masterpieceHarvester.Name)
	require.True(t, masterpieceHarvester.Boss)
	require.Equal(t, "Masterpiece Harvester", masterpieceHarvester.EncounterName)
}

func TestInstanceDetailsDamageRules(t *testing.T) {
	t.Parallel()
	reg := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorVanilla})
	var foundMoltenCore, foundShadowfangKeep bool
	for _, detail := range reg.AllInstanceDetails() {
		switch detail.Name {
		case "Molten Core":
			foundMoltenCore = true
			rule, ok := detail.DamageByEncounter["Garr"]
			require.True(t, ok)
			require.Equal(t, "entries", rule.Mode)
			require.Equal(t, []uint32{12057, 12099}, rule.EntryIDs)
			require.NotNil(t, detail.SpeedrunRules)
			require.NotEmpty(t, detail.SpeedrunRules.Requirements)
		case "Shadowfang Keep":
			foundShadowfangKeep = true
			require.Empty(t, detail.DamageByEncounter)
		}
	}
	require.True(t, foundMoltenCore)
	require.True(t, foundShadowfangKeep)
}

func TestInstanceDetailsBossCount(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name      string
		flavor    database.WoWFlavor
		instance  string
		bossCount *int
	}{
		{name: "vanilla onyxia", flavor: database.WoWFlavor{database.FlavorVanilla}, instance: "Onyxia's Lair", bossCount: intPtr(1)},
		{name: "turtle onyxia", flavor: database.WoWFlavor{database.FlavorTurtle}, instance: "Onyxia's Lair", bossCount: intPtr(1)},
		{name: "nightmare of ursol onyxia", flavor: database.WoWFlavor{database.FlavorNightmareOfUrsol}, instance: "Onyxia's Lair", bossCount: intPtr(2)},
		{name: "epoch onyxia", flavor: database.WoWFlavor{database.FlavorEpoch}, instance: "Onyxia's Lair", bossCount: intPtr(3)},
		{name: "naxxramas groups multi-unit encounters", flavor: database.WoWFlavor{database.FlavorVanilla}, instance: "Naxxramas", bossCount: intPtr(15)},
		{name: "gruul groups council members", flavor: database.WoWFlavor{database.FlavorTBC}, instance: "Gruul's Lair", bossCount: intPtr(2)},
		{name: "vanilla plus scarlet monastery", flavor: database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}, instance: "Scarlet Monastery", bossCount: intPtr(8)},
		{name: "vanilla plus blackwing lair", flavor: database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}, instance: "Blackwing Lair", bossCount: intPtr(8)},
		{name: "ulduar excludes optional encounters", flavor: database.WoWFlavor{database.FlavorWrath}, instance: "Ulduar", bossCount: intPtr(14)},
		{name: "instance without speedrun rules", flavor: database.WoWFlavor{database.FlavorVanilla}, instance: "Stormwind Stockade"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			reg := RegistryForFlavor(nil, tc.flavor)
			for _, detail := range reg.AllInstanceDetails() {
				if detail.Name == tc.instance {
					require.Equal(t, tc.bossCount, detail.BossCount)
					return
				}
			}
			t.Fatalf("instance %q not found", tc.instance)
		})
	}
}

func TestUlduarProgressionBosses(t *testing.T) {
	t.Parallel()

	reg := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorWrath})
	for _, detail := range reg.AllInstanceDetails() {
		if detail.Name != "Ulduar" {
			continue
		}
		require.Equal(t, []string{
			"Flame Leviathan",
			"Ignis the Furnace Master",
			"Razorscale",
			"XT-002 Deconstructor",
			"Assembly of Iron",
			"Kologarn",
			"Auriaya",
			"Hodir",
			"Thorim",
			"Freya",
			"Mimiron",
			"General Vezax",
			"Yogg-Saron",
			"Algalon the Observer",
		}, detail.ProgressionBosses)
		require.NotContains(t, detail.ProgressionBosses, "Elder Brightleaf")
		require.Equal(t, "Flame Leviathan", detail.RankedStartAfterRequirement)
		return
	}
	t.Fatal("Ulduar not found")
}

func TestZulGurubProgressionBossesDependOnFlavor(t *testing.T) {
	t.Parallel()

	baseBosses := []string{
		"High Priestess Jeklik",
		"High Priest Venoxis",
		"High Priestess Mar'li",
		"Bloodlord Mandokir",
		"High Priest Thekal",
		"High Priestess Arlokk",
		"Jin'do the Hexxer",
		"Hakkar",
	}

	for _, tc := range []struct {
		name     string
		flavor   database.WoWFlavor
		expected []string
	}{
		{name: "vanilla", flavor: database.WoWFlavor{database.FlavorVanilla}, expected: baseBosses},
		{
			name:   "vanilla plus",
			flavor: database.WoWFlavor{database.FlavorVanillaPlus},
			expected: append(slices.Clone(baseBosses),
				"Azus the Bloodseeker",
				"The Nameless Hermit",
			),
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			reg := RegistryForFlavor(nil, tc.flavor)
			detail := instanceDetailByName(t, reg, "Zul'Gurub")
			require.Equal(t, tc.expected, detail.ProgressionBosses)
			require.Equal(t, len(tc.expected), *detail.BossCount)
			require.Equal(t, []instances.RankingEncounterSet{{
				Label:      "Normal",
				Encounters: tc.expected,
			}}, detail.RankingEncounterSets)
			for _, optional := range []string{"Gahz'ranka", "Hazza'rah", "Renataki", "Wushoolay", "Gri'lek"} {
				require.NotContains(t, detail.ProgressionBosses, optional)
			}
		})
	}
}

func TestBlackwingLairProgressionBossesDependOnFlavor(t *testing.T) {
	t.Parallel()

	vanilla := instanceDetailByName(t,
		RegistryForFlavor(nil, database.WoWFlavor{database.FlavorVanilla}),
		"Blackwing Lair",
	)
	require.Contains(t, vanilla.ProgressionBosses, "Vaelastrasz the Corrupt")
	require.Contains(t, vanilla.ProgressionBosses, "Ebonroc")
	require.Contains(t, vanilla.ProgressionBosses, "Flamegor")

	vanillaPlus := instanceDetailByName(t,
		RegistryForFlavor(nil, database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}),
		"Blackwing Lair",
	)
	require.Equal(t, []string{
		"Razorgore the Untamed",
		"Elementium Decapitator Mk III",
		"Broodlord Lashlayer",
		"Firemaw",
		"Master Elemental Shaper Krixix",
		"Flamegor & Ebonroc",
		"Chromaggus",
		"Nefarian",
	}, vanillaPlus.ProgressionBosses)
	require.Equal(t, len(vanillaPlus.ProgressionBosses), *vanillaPlus.BossCount)
	require.NotContains(t, vanillaPlus.ProgressionBosses, "Vaelastrasz the Chained")
	require.NotContains(t, vanillaPlus.ProgressionBosses, "Ebonroc")
	require.NotContains(t, vanillaPlus.ProgressionBosses, "Flamegor")
	require.NotContains(t, vanillaPlus.ProgressionBosses, "Vaelastrasz the Corrupt")
}

func TestProgressionBossesUseCanonicalEncounterNames(t *testing.T) {
	t.Parallel()

	reg := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorWrath})
	for _, detail := range reg.AllInstanceDetails() {
		if detail.Name != "Naxxramas" {
			continue
		}
		require.Len(t, detail.ProgressionBosses, 15)
		require.Contains(t, detail.ProgressionBosses, "Four Horsemen")
		require.NotContains(t, detail.ProgressionBosses, "Four Horsemen: Baron Rivendare")
		return
	}
	t.Fatal("Naxxramas not found")
}

func TestRankingEncounterSets(t *testing.T) {
	t.Parallel()

	turtle := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorNightmareOfUrsol})
	emeraldSanctum := instanceDetailByName(t, turtle, "Emerald Sanctum")
	require.Equal(t, []instances.RankingEncounterSet{
		{Label: "Normal", Encounters: []string{"Erennius", "Solnius"}},
		{ID: "hard", Label: "Hard Mode", Encounters: []string{"Solnius (Hard Mode)"}},
	}, emeraldSanctum.RankingEncounterSets)

	wrath := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorWrath})
	obsidianSanctum := instanceDetailByName(t, wrath, "Obsidian Sanctum")
	require.Equal(t, []instances.RankingEncounterSet{
		{Label: "All", Encounters: []string{"Sartharion"}},
	}, obsidianSanctum.RankingEncounterSets)
	require.Equal(t, []string{"Sartharion"}, obsidianSanctum.ProgressionBosses)
	require.Nil(t, obsidianSanctum.SpeedrunRules)
	require.NotContains(t, wrath.SpeedrunRules(), "Obsidian Sanctum")

	ulduar := instanceDetailByName(t, wrath, "Ulduar")
	require.Len(t, ulduar.RankingEncounterSets, 1)
	require.Equal(t, "Normal", ulduar.RankingEncounterSets[0].Label)
	require.NotContains(t, ulduar.RankingEncounterSets[0].Encounters, "Flame Leviathan")
	require.Contains(t, ulduar.ProgressionBosses, "Flame Leviathan")

	tbc := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorTBC})
	tempestKeep := instanceDetailByName(t, tbc, "Tempest Keep")
	require.Equal(t, []instances.RankingEncounterSet{{
		Label: "Normal",
		Encounters: []string{
			"Al'ar",
			"Void Reaver",
			"High Astromancer Solarian",
			"Kael'thas Sunstrider",
		},
	}}, tempestKeep.RankingEncounterSets)

	moltenCore := instanceDetailByName(t, turtle, "Molten Core")
	require.Len(t, moltenCore.RankingEncounterSets, 1)
	require.Equal(t, moltenCore.ProgressionBosses, moltenCore.RankingEncounterSets[0].Encounters)
}

func TestInstanceDetailsRaidProgressionOrder(t *testing.T) {
	t.Parallel()

	vanilla := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorVanilla})
	wrath := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorWrath})

	vanillaNaxx := instanceDetailByName(t, vanilla, "Naxxramas")
	tower := instanceDetailByName(t, RegistryForFlavor(nil, database.WoWFlavor{database.FlavorNightmareOfUrsol}), "Tower of Karazhan")
	wrathNaxx := instanceDetailByName(t, wrath, "Naxxramas")
	ulduar := instanceDetailByName(t, wrath, "Ulduar")
	icecrown := instanceDetailByName(t, wrath, "Icecrown Citadel")
	progressionOnyxia := instanceDetailByName(t, RegistryForFlavor(nil, database.WoWFlavor{
		database.FlavorWrath,
		database.FlavorAzerothcoreProgression,
	}), "Onyxia's Lair")

	require.Positive(t, vanillaNaxx.RaidProgressionOrder)
	require.Greater(t, tower.DerivedRaidProgressionOrders["Upper Tower of Karazhan"], tower.DerivedRaidProgressionOrders["Lower Tower of Karazhan"])
	require.Greater(t, wrathNaxx.RaidProgressionOrder, vanillaNaxx.RaidProgressionOrder)
	require.Greater(t, icecrown.RaidProgressionOrder, wrathNaxx.RaidProgressionOrder)
	require.Less(t, progressionOnyxia.DerivedRaidProgressionOrders["Onyxia's Lair"], ulduar.RaidProgressionOrder)
	require.Less(t, progressionOnyxia.DerivedRaidProgressionOrders["Onyxia Classic"], wrathNaxx.RaidProgressionOrder)
}

func TestInstanceDetailsCategories(t *testing.T) {
	t.Parallel()

	for _, flavor := range []database.WoWFlavor{
		{database.FlavorVanilla},
		{database.FlavorVanilla, database.FlavorVanillaPlus},
		{database.FlavorNightmareOfUrsol},
		{database.FlavorTBC},
		{database.FlavorWrath},
	} {
		for _, detail := range RegistryForFlavor(nil, flavor).AllInstanceDetails() {
			require.Truef(t, detail.Category.Valid(), "instance %q has invalid category %q for flavor %v", detail.Name, detail.Category, flavor)
		}
	}

	categoryFor := func(flavor database.WoWFlavor, name string) instances.InstanceCategory {
		for _, detail := range RegistryForFlavor(nil, flavor).AllInstanceDetails() {
			if detail.Name == name {
				return detail.Category
			}
		}
		t.Fatalf("instance %q not found for flavor %v", name, flavor)
		return ""
	}

	tower := RegistryForFlavor(nil, database.WoWFlavor{database.FlavorNightmareOfUrsol}).EntryByName("Tower of Karazhan")
	require.NotNil(t, tower)
	require.ElementsMatch(t, []string{"Lower Tower of Karazhan", "Upper Tower of Karazhan"}, tower.DerivedNames)

	require.Equal(t, instances.InstanceCategoryDungeon, categoryFor(database.WoWFlavor{database.FlavorVanilla}, "Scarlet Monastery"))
	require.Equal(t, instances.InstanceCategoryRaid, categoryFor(database.WoWFlavor{database.FlavorVanilla, database.FlavorVanillaPlus}, "Scarlet Monastery"))
	require.Equal(t, instances.InstanceCategoryRaid, categoryFor(database.WoWFlavor{database.FlavorTBC}, "Karazhan"))
	require.Equal(t, instances.InstanceCategoryRaid, categoryFor(database.WoWFlavor{database.FlavorWrath}, "Sunwell Plateau"))
}

func instanceDetailByName(t *testing.T, reg *Registry, name string) InstanceDetail {
	t.Helper()
	for _, detail := range reg.AllInstanceDetails() {
		if detail.Name == name {
			return detail
		}
	}
	t.Fatalf("instance %q not found", name)
	return InstanceDetail{}
}

func intPtr(value int) *int {
	return &value
}

func TestOldIronforgeLunaticOnly(t *testing.T) {
	t.Parallel()

	const name = "Old Ironforge"
	for _, flavor := range []database.WoWFlavor{
		{database.FlavorVanilla, database.FlavorLunatic},
		{database.FlavorVanilla, database.FlavorNightmareOfUrsol, database.FlavorLunatic},
		{database.FlavorVanilla},
		{database.FlavorVanilla, database.FlavorNightmareOfUrsol},
		{database.FlavorWrath},
	} {
		t.Run(flavor.CanonicalKey(), func(t *testing.T) {
			t.Parallel()

			reg := RegistryForFlavor(slog.Default(), flavor)
			details := reg.AllInstanceDetails()
			index := slices.IndexFunc(details, func(d InstanceDetail) bool { return d.Name == name })
			z := zone.Zone{Name: name, IsInstance: true, InstanceType: "party"}
			inst := reg.GetInstance(t.Context(), false, z, unitdb.New(flavor), flavor)
			if !flavor.Has(database.FlavorLunatic) {
				require.Equal(t, -1, index)
				require.Nil(t, inst)
				return
			}

			require.GreaterOrEqual(t, index, 0)
			require.Equal(t, instances.InstanceCategoryDungeon, details[index].Category)
			require.NotNil(t, inst)
			require.Equal(t, name, inst.Name())
			overworld := zone.Zone{Name: name, InstanceType: "none"}
			require.Nil(t, reg.GetInstance(t.Context(), false, overworld, unitdb.New(flavor), flavor))
		})
	}
}
