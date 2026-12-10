# Forever level-60 raid preparation

## Evidence and scope

Blizzard's `wowf` build **1.60.1.71346**, remote US/enUS base DB2 data,
provides these `Map` rows:

| Instance | Map ID | InstanceType | Players / encounters |
| --- | ---: | ---: | --- |
| The Barrow Deeps | 3052 | 2 (raid) | 10 / 8 |
| Hyjal Summit | 2981 | 2 (raid) | 20 / 13 |
| Onyxia's Lair | 249 | 2 (raid) | 40 / 1 |

The new raids' player and encounter counts come from the guides below, not
`Map.MaxPlayers`, which is zero for both new maps. These are **map IDs**, not
Wowhead zone/AreaTable IDs or creature entries. The Forever Hyjal map is not
TBC's Battle for Mount Hyjal (map 534).

Reproduce the map lookup with the external `wowdata` tool used by the
[Forever game-data importer](wow-forever-game-data.md):

```sh
wowdata db2 search Map --field MapName_lang --query Barrow \
  --source remote --region us --product wowf \
  --build 1.60.1.71346 --locale enUS
# Repeat with --query Hyjal or --query Onyxia.
```

The parser registers the two new zones only for the Forever flavor, including
`Barrow Deeps` as a name alias for the client's `The Barrow Deeps`. Boss identities are **provisional database/criteria matches**, accepted for early
recognition, not verified against live combat logs. There are **no progression or
speedrun rules**. The supported-instance comments expose the incomplete actor
coverage and unverified kill/wipe detection. Creature and vehicle templates are
scoped to the relevant raid and Forever flavor, never pets or gameobjects.

Onyxia retains the existing Classic definition: map 249, boss entry 10184,
Warder 12129 and Whelp 11262. The map and DungeonEncounter row (1084, Onyxia)
are present in this Forever build. Creature entries remain the Classic baseline,
not confirmed from a Forever raid log. Three phases are one encounter, not three
bosses.

## Published encounter rosters

Sources:

- [Wowhead: Barrow Deeps overview](https://www.wowhead.com/forever/guide/raids/barrow-deeps-overview)
- [Wowhead: Hyjal Summit overview](https://www.wowhead.com/forever/guide/raids/hyjal-summit-overview)

These guides warn that encounter order is unconfirmed. The lists below are
rosters, **not progression order**.

### The Barrow Deeps

- Chillhowl
- Khalith the Dreadspinner
- Amethrax
- Ravus and Darlissa
- Elder Tangleclaw
- Well of Sorrow
- Del'lynar Songwood
- Sonya Darkhallow

Ravus and Darlissa share one encounter. The number of creature entries need not
match the encounter count. The guide describes Well of Sorrow, Del'lynar Songwood,
and Sonya Darkhallow as behind the Brooch of the Wardens gate.

### Hyjal Summit

- Bandalar
- Time-Lost Battalion
- Old Gloomlurker
- Kathris the Haunted
- Elder Minderel
- Council of Thorns
- The Wild King
- Ancient of Decay
- Sylvestris Dusksong
- Gharalis the Abyssal
- Anara Chillwind
- Tracker Stillwind
- Nythus the Dreambound

The guide suspects The Wild King is the final encounter but does not confirm it.
Council and battalion membership and completion conditions still need evidence.

## Provisional boss identity sources

Exact NPC names and creature IDs were checked against Wowhead's Forever tooltip
endpoint. Encounter associations use the KFC Forever encyclopedia's boss criteria
for build **1.60.1.70205**, except Darlissa, found through Wowhead search and tooltip.
Each row links its tooltip and, where available, criteria page. Tooltip map lists
were empty, so they do not independently establish raid membership. No live raid
logs were available. These are provisional associations, not confirmed mechanics.

### The Barrow Deeps identities

| Creature ID / tooltip | Exact NPC name | Encounter | Association source |
| --- | --- | --- | --- |
| [259867](https://nether.wowhead.com/forever/tooltip/npc/259867) | Chillhowl | Chillhowl | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259867) |
| [259902](https://nether.wowhead.com/forever/tooltip/npc/259902) | Khalith the Dreadspinner | Khalith the Dreadspinner | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259902) |
| [259907](https://nether.wowhead.com/forever/tooltip/npc/259907) | Amethrax | Amethrax | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259907) |
| [259905](https://nether.wowhead.com/forever/tooltip/npc/259905) | Ravus | Ravus and Darlissa | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259905) |
| [259906](https://nether.wowhead.com/forever/tooltip/npc/259906) | Darlissa | Ravus and Darlissa | Wowhead search + tooltip; provisional pair |
| [259904](https://nether.wowhead.com/forever/tooltip/npc/259904) | Elder Tangleclaw | Elder Tangleclaw | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259904) |
| [259866](https://nether.wowhead.com/forever/tooltip/npc/259866) | Well of Sorrow | Well of Sorrow | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259866) |
| [259911](https://nether.wowhead.com/forever/tooltip/npc/259911) | Del'lynar Songwood | Del'lynar Songwood | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259911) |
| [259912](https://nether.wowhead.com/forever/tooltip/npc/259912) | Sonya Darkhallow | Sonya Darkhallow | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259912) |

### Hyjal Summit identities

| Creature ID / tooltip | Exact NPC name | Encounter | Association source |
| --- | --- | --- | --- |
| [249790](https://nether.wowhead.com/forever/tooltip/npc/249790) | Bandalar, Summit Guardian | Bandalar | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/249790) |
| [250070](https://nether.wowhead.com/forever/tooltip/npc/250070) | Old Gloomlurker | Old Gloomlurker | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250070) |
| [250077](https://nether.wowhead.com/forever/tooltip/npc/250077) | Kathris | Kathris the Haunted | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250077) |
| [253861](https://nether.wowhead.com/forever/tooltip/npc/253861) | Elder Minderel | Elder Minderel | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/253861) |
| [250082](https://nether.wowhead.com/forever/tooltip/npc/250082) | Elder Sendariel | Council of Thorns | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250082) |
| [250079](https://nether.wowhead.com/forever/tooltip/npc/250079) | Valdrus Blackthorne | The Wild King | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250079) |
| [250076](https://nether.wowhead.com/forever/tooltip/npc/250076) | Ancient of Decay | Ancient of Decay | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250076) |
| [257638](https://nether.wowhead.com/forever/tooltip/npc/257638) | Sylvestris Dusksong | Sylvestris Dusksong | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/257638) |
| [250075](https://nether.wowhead.com/forever/tooltip/npc/250075) | Gharalis the Abyssal | Gharalis the Abyssal | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250075) |
| [249787](https://nether.wowhead.com/forever/tooltip/npc/249787) | Anara Chillwind | Anara Chillwind | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/249787) |
| [250074](https://nether.wowhead.com/forever/tooltip/npc/250074) | Tracker Stillwind | Tracker Stillwind | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250074) |
| [250078](https://nether.wowhead.com/forever/tooltip/npc/250078) | Nythus the Dreambound | Nythus the Dreambound | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/250078) |

Time-Lost Battalion has no identified actors and is not registered. Elder Sendariel
is the only identified Council of Thorns actor; remaining members are unknown.
Ravus and Darlissa retain distinct NPC names but share one encounter name.
Immediate boss-death termination is disabled for both paired actors and Elder
Sendariel using the existing opt-out. This is not a completion algorithm and does
not validate generic kill/wipe results. Counts remain 8 and 13 encounters, not
counts of registered creature entries. No trash identities or custom mechanics
are inferred.

## Still needed from release logs

The earlier `wowf` 1.60.1.71346 DB2 investigation found empty `JournalInstance`
and `JournalEncounter` tables, no `DungeonEncounter` rows for maps 3052 or 2981,
and no `Creature.Name_lang` result for Chillhowl. The online NPC records above
supersede the earlier search gap, but do not replace log evidence.

1. Collect raw `ZONE_INFO`/`ZONE_CHANGE`, encounter boundary, and boss combat lines,
   plus the instance's **Copy unknowns** export with sample GUIDs.
2. Validate these provisional entries against Forever GUIDs and raid membership.
   Do not substitute encounter IDs, item IDs, display IDs, or map IDs.
3. Identify Time-Lost Battalion and every Council actor, and establish paired,
   council, phase, kill, wipe, and completion behavior from logs.
4. Add parser fixtures for kills and wipes before claiming validated detection.
   Establish progression order and ranking/speedrun rules separately with evidence.

Do not infer trash or boss IDs by proximity to another creature's numeric entry.
