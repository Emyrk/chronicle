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
`Barrow Deeps` as a name alias for the client's `The Barrow Deeps`. It intentionally
has **no creature identities or speedrun rules for either new raid yet**.
Registration establishes zone recognition and raid categorization, not working
boss detection. The supported-instance comments expose this limitation.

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

## Still needed from release logs

Neither overview supplies boss NPC links. Wowhead's Forever search for Chillhowl
returned an item and guides, not a boss NPC record. This build's `JournalInstance`
and `JournalEncounter` tables were empty, and `DungeonEncounter` had no rows for
maps 3052 or 2981. A `Creature.Name_lang` search for Chillhowl also returned no rows.
These gaps do not establish that the server has no creature templates.

Before adding boss detection:

1. Collect raw `ZONE_INFO`/`ZONE_CHANGE`, encounter boundary, and boss combat lines,
   plus the instance's **Copy unknowns** export with sample GUIDs.
2. Extract creature entries from the Forever GUIDs. Do not substitute encounter IDs,
   item IDs, display IDs, map IDs, or a similarly named NPC from another version.
3. Map every member of multi-unit encounters and establish kill/completion conditions.
4. Add verified hostile identities, parser fixtures for kills and wipes, and only
   then progression order and ranking/speedrun rules.

Do not infer trash or boss IDs by proximity to another creature's numeric entry.
