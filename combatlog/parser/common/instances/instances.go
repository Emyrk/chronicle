package instances

import (
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/creatures"
	"github.com/Emyrk/chronicle/database"
)

// Factory variables expose the *CommonFactory for each instance, allowing
// access to metadata (zone names, hostile entries) without instantiating.
// The corresponding function variables (e.g. Deadmines = DeadminesFactory.New)
// are preserved for backward compatibility.
var (
	OldIronforgeFactory = &CommonFactory{
		Name:          "Old Ironforge",
		Category:      InstanceCategoryDungeon,
		ZoneNames:     []string{"old ironforge"},
		InstanceTypes: []string{"party"},
		Hostiles:      FromMap(map[uint32]Identity{}),
	}

	WindhornCanyonFactory = &CommonFactory{
		Name:      "Windhorn Canyon",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"windhorn canyon"},
		Hostiles:  FromMap(WindhornCanyonHostiles()),
	}

	DeadminesFactory = &CommonFactory{
		Name:      "Deadmines",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"the deadmines", "deadmines", "死亡矿井"},
		MapIDs:    []uint32{36},
		Hostiles:  DeadminesHostiles,
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return DeadminesSpeedrunRequirements(fl)
		},
	}

	ShadowfangKeepFactory = &CommonFactory{
		Name:             "Shadowfang Keep",
		Category:         InstanceCategoryDungeon,
		ZoneNames:        []string{"shadowfang keep", "影牙城堡"},
		MapIDs:           []uint32{33},
		Hostiles:         ShadowfangKeepHostiles,
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings { return ShadowfangKeepSpeedrunRequirements(fl) },
	}

	WailingCavernsFactory = &CommonFactory{
		Name:             "Wailing Caverns",
		Category:         InstanceCategoryDungeon,
		ZoneNames:        []string{"wailing caverns", "哀嚎洞穴"},
		MapIDs:           []uint32{43},
		Hostiles:         FromMap(WailingCavernsHostiles()),
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings { return WailingCavernsSpeedrunRequirements(fl) },
	}

	RazorfenKraulFactory = &CommonFactory{
		Name:      "Razorfen Kraul",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"razorfen kraul", "剃刀沼泽"},
		MapIDs:    []uint32{47},
		Hostiles:  FromMap(RazorfenKraulHostiles()),
	}

	ScarletMonasteryCathedralFactory = &CommonFactory{
		Name:      "Scarlet Monastery Cathedral",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"scarlet monastery cathedral", "血色修道院-大教堂"},
		Hostiles:  FromMap(CathedralHostiles()),
	}

	ScarletMonasteryLibraryFactory = &CommonFactory{
		Name:      "Scarlet Monastery Library",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"scarlet monastery library", "血色修道院-图书馆"},
		Hostiles:  FromMap(SMLibraryHostiles()),
	}

	ScarletMonasteryGraveyardFactory = &CommonFactory{
		Name:      "Scarlet Monastery Graveyard",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"scarlet monastery graveyard", "血色修道院-墓地"},
		Hostiles:  FromMapFunc(SMGraveyardHostiles),
		DerivedName: func(flavor database.WoWFlavor) *MultiInstanceZone {
			if !flavor.Has(database.FlavorWrath) {
				return nil
			}
			return NewMultiInstanceZone(map[string][]uint32{
				"Headless Horseman": {
					23682,
				},
			})
		},
	}

	ScarletMonasteryArmoryFactory = &CommonFactory{
		Name:      "Scarlet Monastery Armory",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"scarlet monastery armory", "血色修道院-军械库"},
		Hostiles:  FromMap(SMArmoryHostiles()),
	}

	ScarletMonasteryArmoryVPRaid = &CommonFactory{
		Name:      "Scarlet Monastery",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"scarlet monastery"},
		Hostiles:  FromMap(VanillaPlusSMRaidHostiles()),
		BossCount: func(database.WoWFlavor) *int {
			count := 8
			return &count
		},
		FlavoredRankings: func(database.WoWFlavor) *rankings.Rankings {
			return VanillaPlusScarletMonasterySpeedrunRequirements()
		},
	}

	AllScarletMonasteryFactory = &CommonFactory{
		MultiZone: true,
		Name:      "Scarlet Monastery",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"scarlet monastery"},
		DerivedName: func(database.WoWFlavor) *MultiInstanceZone {
			return NewMultiInstanceZone(map[string][]uint32{
				// Use wing-specific trash to split before ENCOUNTER_START. Shared
				// Myrmidons, Defenders, Monks and Chaplains cannot identify a wing.
				"Scarlet Monastery Cathedral": {3976, 3977, 4542, 4301, 4302, 4300},
				"Scarlet Monastery Library":   {3974, 61983, 6487},
				"Scarlet Monastery Armory":    {3975, 4297, 4289, 4290},
				"Scarlet Monastery Graveyard": {3983, 4543},
				//"Gates of Scarlet Monastery":  {25221, 25222, 25243, 25245},
			})
		},
		Hostiles: AllScarletMonestery,
	}

	BlackrockSpireFactory = &CommonFactory{
		Name:     "Blackrock Spire",
		Category: InstanceCategoryDungeon,
		DerivedName: func(database.WoWFlavor) *MultiInstanceZone {
			return NewMultiInstanceZone(map[string][]uint32{
				"Upper Blackrock Spire": {
					10363, // "General Drakkisath"
					10430, // The Beast
					10339, // Gyth
					10429, // Warchief Rend Blackhand
					9816,  // "Pyroguard Emberseer"
				},
			})
		},
		ZoneNames: []string{"blackrock spire",
			"黑石塔",   // Blackrock Spire
			"黑石塔下层", // Lower
			"黑石塔上层", // "upper"
		},
		MapIDs:   []uint32{229},
		Hostiles: FromMapFunc(blackrockSpireHostilesForFlavor),
		// Forever can report a Pyroguard Emberseer wipe during the Incarcerator pull.
		IgnoredEncounterBoundaries: map[int32]struct{}{3062: {}},
	}

	MoltenCoreFactory = &CommonFactory{
		Name:      "Molten Core",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"molten core", "熔火之心"},
		MapIDs:    []uint32{409},
		Hostiles:  MoltenCoreIdentifier,
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return &rankings.Rankings{
				DamageByEncounter: MoltenCoreDamageTargets(fl),
				Speedrun: &rankings.SpeedrunRules{
					Requirements: MoltenCoreSpeedrunRequirements(fl),
					LevelRange:   Level60Cap(fl),
				},
			}
		},
	}

	TowerOfKarazhanFactory = &CommonFactory{
		Name:     "Tower of Karazhan",
		Category: InstanceCategoryRaid,
		DerivedName: func(database.WoWFlavor) *MultiInstanceZone {
			return NewMultiInstanceZone(map[string][]uint32{
				"Lower Tower of Karazhan": {61222, 61221, 61224, 61223, 61225},
				"Upper Tower of Karazhan": {61939, 61951, 59961, 93333, 61946, 61958, 59967, 59981, 59991},
			})
		},
		DerivedRankings: map[string]func(database.WoWFlavor) *rankings.Rankings{
			"Lower Tower of Karazhan": func(fl database.WoWFlavor) *rankings.Rankings {
				var damageRules map[string]rankings.DamageTargets
				if fl.Has(database.FlavorNightmareOfUrsol) {
					damageRules = map[string]rankings.DamageTargets{
						"Clawlord Howlfang": {Mode: rankings.DamageTargetsBossOnly},
						"Grizikil":          {Mode: rankings.DamageTargetsBossOnly},
						"Moroes":            {Mode: rankings.DamageTargetsBossOnly},
					}
				}
				return &rankings.Rankings{
					DamageByEncounter: damageRules,
					Speedrun: &rankings.SpeedrunRules{
						Requirements: LowerTowerOfKarazhanSpeedrunRequirements(),
					},
				}
			},
			"Upper Tower of Karazhan": func(database.WoWFlavor) *rankings.Rankings {
				return &rankings.Rankings{
					// Unrelated trash can be pulled or kited before these encounters.
					// Rank only the boss and its encounter adds, preserving the full log.
					DurationByEncounter: map[string]rankings.DamageTargets{
						"King": {Mode: rankings.DamageTargetsEntries, EntryIDs: []uint32{
							59967,        // King
							59972, 49015, // Pawn, Withering Pawn
							59971, 49013, // Bishop, Decaying Bishop
							59970, 49012, // Rook, Broken Rook
							59968, 49014, // Knight, Malfunctioning Knight
							59969, // Ghastly Horseman
							59953, // Queen
						}},
						"Kruul": {Mode: rankings.DamageTargetsEntries, EntryIDs: []uint32{
							59991, // Kruul
							59990, // Nether Infernal
						}},
					},
					Speedrun: &rankings.SpeedrunRules{
						Requirements: UpperTowerOfKarazhanSpeedrunRequirements(),
					},
				}
			},
		},
		ZoneNames: []string{
			"tower of karazhan", "the rock of desolation",
			"卡拉赞之塔", // Tower of Karazhan
			"荒芜巨岩",  // "Desolate Giant Rock"
		},
		Hostiles: FromMap(TowerOfKarazhanHostiles()),
	}

	OnyxiaFactory = &CommonFactory{
		Name:      "Onyxia's Lair",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"onyxia's lair", "奥妮克希亚的巢穴"},
		MapIDs:    []uint32{249},
		Hostiles:  OnyxiaHostiles,
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			if fl.Has(database.FlavorChromieCraft) {
				return &rankings.Rankings{}
			}
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{
					Requirements: OnyxiasLairSpeedrunRequirements(fl),
					LevelRange:   Level60Cap(fl),
				},
			}
		},
	}

	RagefireChasmFactory = &CommonFactory{
		Name:      "Ragefire Chasm",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"ragefire chasm", "怒焰裂谷"},
		MapIDs:    []uint32{389},
		Hostiles:  FromMapFunc(RagefireChasmHostiles),
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return RagefireChasmSpeedrunRequirements(fl)
		},
	}

	ZulGurubFactory = &CommonFactory{
		Name:              "Zul'Gurub",
		Category:          InstanceCategoryRaid,
		ZoneNames:         []string{"zul'gurub", "祖尔格拉布"},
		MapIDs:            []uint32{309},
		Hostiles:          ZulGurubHostiles,
		ProgressionBosses: ZulGurubProgressionBosses,
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{
					Requirements: ZulGurubSpeedrunRequirements(fl),
					LevelRange:   Level60Cap(fl),
				},
				DurationByEncounter: map[string]rankings.DamageTargets{
					"Gahz'ranka": {Mode: rankings.DamageTargetsBossOnly},
					// Include both Mandokir and Ohgan, but exclude nearby trash.
					"Bloodlord Mandokir": {Mode: rankings.DamageTargetsEntries, EntryIDs: []uint32{11382, 14988}},
				},
			}
		},
	}

	EmeraldSanctumFactory = &CommonFactory{
		Name:      "Emerald Sanctum",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"emerald sanctum", "翡翠圣殿"},
		MapIDs:    []uint32{807},
		Hostiles:  FromMap(EmeraldSanctumHostiles()),
		ProgressionBosses: func(database.WoWFlavor) []string {
			return []string{"Erennius", "Solnius", "Solnius (Hard Mode)"}
		},
		RankingEncounterSets: func(database.WoWFlavor) []RankingEncounterSet {
			return []RankingEncounterSet{
				{Encounters: []string{"Erennius", "Solnius"}},
				{ID: "hard", Label: "Hard Mode", Encounters: []string{"Solnius (Hard Mode)"}},
			}
		},
		FlavoredRankings: func(database.WoWFlavor) *rankings.Rankings {
			return &rankings.Rankings{}
		},
	}

	BlackrockDepthsFactory = &CommonFactory{
		Name:      "Blackrock Depths",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"blackrock depths", "黑石深渊"},
		MapIDs:    []uint32{230},
		Hostiles:  FromMap(BlackrockDepthsHostiles()),
	}

	ScholomanceFactory = &CommonFactory{
		Name:      "Scholomance",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"scholomance", "通灵学院"},
		MapIDs:    []uint32{289},
		Hostiles:  ScholomanceIdentifier,
	}

	TempleOfAhnQirajFactory = &CommonFactory{
		Name:      "Temple of Ahn'Qiraj",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"ahn'qiraj", "temple of ahn'qiraj", "ahn'qiraj temple", "安其拉神庙", "安其拉"},
		MapIDs:    []uint32{531},
		Hostiles:  FromMap(TempleOfAhnQirajHostiles()),
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{
					Requirements: TempleOfAhnQirajSpeedrunRequirements(),
					LevelRange:   Level60Cap(fl),
				},
			}
		},
	}

	RuinsOfAhnQirajFactory = &CommonFactory{
		Name:      "Ruins of Ahn'Qiraj",
		Category:  InstanceCategoryRaid,
		ZoneNames: []string{"ruins of ahn'qiraj", "安其拉废墟"},
		MapIDs:    []uint32{509},
		Hostiles:  FromMap(RuinsOfAhnQirajHostiles()),
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{
					Requirements: RuinsOfAhnQirajSpeedrunRequirements(),
					LevelRange:   Level60Cap(fl),
				},
			}
		},
	}

	BlackwingLairFactory = &CommonFactory{
		Name:              "Blackwing Lair",
		Category:          InstanceCategoryRaid,
		ZoneNames:         []string{"blackwing lair", "黑翼之巢"},
		MapIDs:            []uint32{469},
		Hostiles:          BlackwingLairHostiles,
		ProgressionBosses: BlackwingLairProgressionBosses,
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			// Unsupported flavors have no egg transition; keep their full duration.
			durationRules := map[string]rankings.DamageTargets{"Razorgore the Untamed": {}}
			if creatures.RazorgoreEggThreshold(fl) > 0 {
				durationRules["Razorgore the Untamed"] = rankings.DamageTargets{PhaseKey: creatures.RazorgorePhaseKeyP2}
			}
			return &rankings.Rankings{
				DurationByEncounter: durationRules,
				DamageByEncounter:   BlackwingLairDamageTargets(),
				Speedrun: &rankings.SpeedrunRules{
					Requirements: BlackwingLairSpeedrunRequirements(fl),
					LevelRange:   Level60Cap(fl),
				},
			}
		},
	}

	NaxxramasFactory = &CommonFactory{
		Name:     "Naxxramas",
		Category: InstanceCategoryRaid,
		ZoneNames: []string{
			"naxxramas",
			"the upper necropolis",
			"纳克萨玛斯", // Naxxramas
			"上层大墓地", // Upper Necropolis
		},
		MapIDs:   []uint32{533},
		Hostiles: FromMapFunc(NaxxramasHostiles),
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{
					Requirements: NaxxramasSpeedrunRequirements(),
					LevelRange:   Level60Cap(fl),
				},
			}
		},
	}

	StratholmeFactory = &CommonFactory{
		Name:      "Stratholme",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"stratholme", "斯坦索姆"},
		MapIDs:    []uint32{329},
		Hostiles:  FromMap(StratholmeHostiles()),
	}

	BlackMorassFactory = &CommonFactory{
		Name:      "Black Morass",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"the black morass", "黑色沼泽"},
		MapIDs:    []uint32{269},
		Hostiles:  FromMap(TheBlackMorassHostiles()),
	}

	DireMaulFactory = &CommonFactory{
		Name:      "Dire Maul",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"dire maul", "厄运之槌"},
		MapIDs:    []uint32{429},
		Hostiles:  FromMap(DireMaulHostiles()),
	}

	StormwindVaultFactory = &CommonFactory{
		Name:      "Stormwind Vault",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"stormwind vault", "暴风城地牢"},
		Hostiles:  FromMap(StormwindVaultHostiles()),
	}

	StockadesFactory = &CommonFactory{
		Name:      "Stormwind Stockade",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"stormwind stockade", "the stockade", "监狱"},
		Hostiles:  FromMap(StockadeHostiles()),
		MapIDs:    []uint32{34},
	}

	SunkenTempleFactory = &CommonFactory{
		Name:      "Sunken Temple",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"sunken temple", "the temple of atal'hakkar", "阿塔哈卡神庙"},
		MapIDs:    []uint32{109},
		Hostiles:  FromMap(SunkenTempleHostiles()),
	}

	TimbermawHoldFactory = &CommonFactory{
		Name:          "Timbermaw Hold",
		Category:      InstanceCategoryRaid,
		ZoneNames:     []string{"timbermaw hold", "木喉要塞"},
		InstanceTypes: []string{"raid"},
		Hostiles:      FromMap(TimbermawHoldHostiles()),
		FlavoredRankings: func(fl database.WoWFlavor) *rankings.Rankings {
			return &rankings.Rankings{
				Speedrun: &rankings.SpeedrunRules{
					Requirements: TimbermawHoldSpeedrunRequirements(),
					LevelRange:   Level60Cap(fl),
				},
			}
		},
	}

	FrostmaneHollowFactory = &CommonFactory{
		Name:      "Frostmane Hollow",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"frostmane hollow"},
		Hostiles:  FromMap(FrostmaneHollowHostiles()),
	}

	ZulFarrakFactory = &CommonFactory{
		Name:      "Zul'Farrak",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"zul'farrak", "祖尔法拉克"},
		MapIDs:    []uint32{209},
		Hostiles:  ZulFarrakIdentifier,
	}

	BlackfathomDeepsFactory = &CommonFactory{
		Name:      "Blackfathom Deeps",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"blackfathom deeps"},
		MapIDs:    []uint32{48},
		Hostiles:  FromMapFunc(BlackfathomDeepsHostiles),
	}

	UldamanFactory = &CommonFactory{
		Name:      "Uldaman",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"uldaman"},
		MapIDs:    []uint32{70},
		Hostiles:  FromMap(UldamanHostiles()),
		// Forever reports The Lost Dwarves complete when only the first dwarf dies.
		IgnoredEncounterBoundaries: map[int32]struct{}{548: {}},
	}

	GnomereganFactory = &CommonFactory{
		Name:      "Gnomeregan",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"gnomeregan"},
		MapIDs:    []uint32{90},
		Hostiles:  FromMap(GnomereganHostiles()),
	}

	RazorfenDownsFactory = &CommonFactory{
		Name:      "Razorfen Downs",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"razorfen downs"},
		MapIDs:    []uint32{129},
		Hostiles:  FromMap(RazorfenDownsHostiles()),
	}

	MaraudonFactory = &CommonFactory{
		Name:      "Maraudon",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"maraudon"},
		MapIDs:    []uint32{349},
		Hostiles:  FromMap(MaraudonHostiles()),
	}

	ExcavationSiteWetlandsFactory = &CommonFactory{
		Name:      "Excavation Site: Wetlands",
		ZoneNames: []string{"excavation site: wetlands", "挖掘场：湿地"},
		MapIDs:    []uint32{2998},
		Hostiles:  FromMap(ExcavationSiteWetlandsHostiles()),
	}

	// RuinsOfLordaeronFactory is the WoW Forever "Ruins of Lordaeron" dungeon.
	// The combat log reports the zone as "Ruins of Lordaeron" (map 2999).
	RuinsOfLordaeronFactory = &CommonFactory{
		Name:      "Ruins of Lordaeron",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"ruins of lordaeron"},
		MapIDs:    []uint32{2999},
		Hostiles:  FromMap(RuinsOfLordaeronHostiles()),
	}

	DalaranFactory = &CommonFactory{
		Name:      "City of Dalaran",
		Category:  InstanceCategoryDungeon,
		ZoneNames: []string{"dalaran"},
		MapIDs:    []uint32{2959},
		Hostiles:  FromMap(DalaranHostiles()),
	}
)

var (
	TheDrownedCityFactory = &CommonFactory{
		Name:      "The Drowned City",
		ZoneNames: []string{"the drowned city"},
		Category:  InstanceCategoryDungeon,
		Hostiles:  FromMap(TheDrownedCityHostiles()),
		MapIDs:    []uint32{2970},
	}
)

var KrolDokStrongholdFactory = &CommonFactory{
	Name:      "Krol'dok Stronghold",
	ZoneNames: []string{"krol'dok stronghold"},
	Hostiles:  FromMap(KrolDokStrongholdHostiles()),
	Category:  InstanceCategoryDungeon,
	MapIDs:    []uint32{3039},
}

//["Ahn'Qiraj"] = "安其拉",
//["Blackfathom Deeps"] = "黑暗深渊",
//["The Crescent Grove"] = "新月林地", -- TurtleWOW
//["Dire Maul (East)"] = "厄运之槌（东）",
//["Dire Maul (West)"] = "厄运之槌（西）",
//["Dire Maul (North)"] = "厄运之槌（北）",
//["Gilneas City"] = "吉尔尼斯城", --TurtleWOW
//["Gnomeregan"] = "诺莫瑞根",
//["Hateforge Quarry"] = "仇恨熔炉采石场", -- TurtleWOW
//["Karazhan Crypt"] = "卡拉赞墓穴", -- TurtleWOW
//["Lower Karazhan Halls"] = "卡拉赞下层大厅", -- TurtleWOW
//["Maraudon"] = "玛拉顿",
//["Razorfen Downs"] = "剃刀高地",
//["Uldaman"] = "奥达曼",
//["Winterspring"] = "冬泉谷",
//["Zul'Farrak"] = "祖尔法拉克",
//["Shadowfang Keep"] = "影牙城堡",
