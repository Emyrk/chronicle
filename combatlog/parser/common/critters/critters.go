package critters

import "github.com/Emyrk/chronicle/combatlog/parser/guid"

// ClassicDB 1.12.1 z2815: creature_template entries with CreatureType = 8.
var critters = map[uint32]string{
	1:     "Waypoint (Only GM can see it)",
	385:   "Horse",
	582:   "Old Blanchy",
	620:   "Chicken",
	721:   "Rabbit",
	883:   "Deer",
	890:   "Fawn",
	1262:  "White Ram",
	1352:  "Fluffy",
	1412:  "Squirrel",
	1420:  "Toad",
	1932:  "Black Sheep",
	1933:  "Sheep",
	2098:  "Ram",
	2110:  "Black Rat",
	2442:  "Cow",
	2620:  "Prairie Dog",
	2848:  "Glyx Brewright",
	2914:  "Snake",
	3300:  "Adder",
	3444:  "Dig Rat",
	3681:  "Wisp",
	3835:  "Biletoad",
	4075:  "Rat",
	4076:  "Roach",
	4166:  "Gazelle",
	4953:  "Moccasin",
	5689:  "Steed",
	5739:  "Caged Squirrel",
	5740:  "Caged Chicken",
	5741:  "Caged Rabbit",
	5742:  "Caged Toad",
	5743:  "Caged Sheep",
	5866:  "Equipment Squirrel",
	5867:  "Maximum Squirrel",
	5868:  "Evil Squirrel",
	5951:  "Hare",
	6145:  "School of Fish",
	6271:  "Mouse",
	6368:  "Cat",
	6653:  "Huge Toad",
	6827:  "Crab",
	7186:  "A",
	7208:  "Noarm",
	7898:  "Pirate treasure trigger mob",
	8881:  "Riding Ram",
	8963:  "Effsee",
	9600:  "Parrot",
	9658:  "Distract Test",
	9699:  "Fire Beetle",
	9700:  "Lava Crab",
	10016: "Tainted Rat",
	10017: "Tainted Cockroach",
	10441: "Plagued Rat",
	10461: "Plagued Insect",
	10510: "Plagued Slime",
	10536: "Plagued Maggot",
	10541: "Krakle's Thermometer",
	10582: "Dog",
	10685: "Swine",
	10716: "Belfry Bat",
	10779: "Infected Squirrel",
	10780: "Infected Deer",
	11776: "Salome",
	12120: "Plagueland Termite",
	12152: "Voice of Elune",
	12296: "Sickly Gazelle",
	12297: "Cured Gazelle",
	12298: "Sickly Deer",
	12299: "Cured Deer",
	12383: "Nibbles",
	12861: "Wisp (Ghost Visual Only)",
	13016: "Deeprun Rat",
	13017: "Enthralled Deeprun Rat",
	13321: "Frog",
	13338: "Core Rat",
	14361: "Shen'dralar Wisp",
	14681: "Transporter Malfunction",
	14801: "Wild Polymorph Target",
	14881: "Spider",
	14886: "The Good Rabbit",
	14892: "Fang",
	15010: "Jungle Toad",
	15065: "Lady",
	15066: "Cleo",
	15071: "Underfoot",
	15072: "Spike",
	15219: "Trick - Critter",
	15475: "Beetle",
	15476: "Scorpion",
	16030: "Maggot",
	16068: "Larva",
	16369: "Polymorphed Chicken",
	16372: "Polymorphed Sheep",
	16373: "Polymorphed Rat",
	16479: "Polymorph Clone",
	16779: "Polymorphed Cow",
	16998: "Mr. Bigglesworth",
	18078: "The Evil Rabbit",

	// Additional Vanilla entries.
	3680: "Serpentbloom Snake",
	7395: "Cockroach",

	// V+
	25254: "Cockroach",

	// WoW Forever
	263055: "Crab",
	263061: "Toad",
	263064: "Snake",
}

func IsCritter(id guid.GUID) bool {
	if !id.IsCreature() {
		return false
	}

	entry, ok := id.GetEntry()
	if !ok {
		return false
	}

	_, exists := critters[entry]
	return exists
}
