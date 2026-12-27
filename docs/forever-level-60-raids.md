# Forever level-60 raid preparation

## Evidence and scope

Blizzard's `wowf` build **1.60.1.71346**, remote US/enUS base DB2 data,
provides these `Map` rows:

| Instance | Map ID | InstanceType | Players / encounters |
| --- | ---: | ---: | --- |
| The Barrow Deeps | 3052 | 2 (raid) | 10 / 8 required + 1 optional |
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
`Barrow Deeps` as a name alias for the client's `The Barrow Deeps`. Most boss
identities remain **provisional database/criteria matches**. Well of Sorrow and
Chillhowl are now log-confirmed in The Barrow Deeps, with failed attempts only.
The Barrow Deeps enables boss performance rankings and a boss-only full-clear
speedrun: kill all bosses except optional Umbrinoth, including both Ravus and Darlissa, with no trash quota
or required kill order. Its lockout resets once per week (user-confirmed).
Progression order remains unverified. Hyjal now uses the explicitly approved
provisional all-boss speedrun policy below. Supported-instance comments expose
the guessed Council/Battalion requirements and unverified completion mechanics. Creature and vehicle templates are
scoped to the relevant raid and Forever flavor, never pets or gameobjects.

Onyxia retains the existing Classic definition: map 249, boss entry 10184,
Warder 12129 and Whelp 11262. The map and DungeonEncounter row (1084, Onyxia)
are present in this Forever build. Creature entries remain the Classic baseline,
not confirmed from a Forever raid log. Three phases are one encounter, not three
bosses.

## Barrow Deeps rankings rollout

The approved calibration uses career weight 1, matching Turtle's Lower Tower of
Karazhan. Well of Sorrow, Del'lynar Songwood, and Sonya Darkhallow each award two
Renown; the other five encounters award one each, totaling eleven per full clear.
Ravus and Darlissa award once as a shared encounter. These awards do not imply a
verified progression order.

Migration `000403` adds configuration only, scoped to `vanilla` plus
`wow-forever`. The current modern parser preserves difficulty 243 as instance
type, without a difficulty name or player count, so the career cohort is `''/0`,
not an invented `Normal/10`. It does not backfill historical results. After
deployment, reparse existing reports and let the ratings pipeline process the
new evidence. No production reparse or ratings rebuild has been performed as
part of this change.

## Hyjal Summit ratings calibration

The approved calibration is career weight **1.5** and **one Renown per encounter**
across the thirteen-encounter roster below, totaling **13 Renown per full clear**.
Council of Thorns and Time-Lost Battalion each award once as a shared encounter,
not once per actor. This puts both the full-clear Renown total and career weight
above The Barrow Deeps (11 Renown and weight 1).

These settings are scoped to Forever. TBC's different Hyjal Summit boss roster,
Renown awards, and career configuration must remain unchanged. Configuring the
published roster does not establish missing creature identities or completion
mechanics, and must not be used as evidence that a full-clear speedrun qualifies.

### Provisional Hyjal full-clear speedrun policy

The user approved trying an all-boss policy until a good full-clear log is
available. There is no trash quota or required kill order. The tracker requires
**16 distinct actor requirements across 13 encounters**:

- Every previously registered individual boss, retaining Kathris entry 250077.
- Each suspected Council member separately: 250082, 250083, 250084, and 250085.
- Time-Lost Battalion Controller 263564 as a provisional completion proxy.

Each requirement needs one recorded kill. Repeated kills of one Council member
cannot substitute for a different member, and a missing Battalion controller
keeps the run incomplete. The Council and controller proof labels explicitly
say **provisional**. The configured encounter count and Renown total remain 13.

**Known risk:** the controller may never die, so legitimate clears may remain
incomplete. Council membership and completion are also guesses. The current
tracker accumulates kills across the run; these rules do not prove a successful
single Council attempt. Do not present this policy as log-validated full-clear
detection. Replace the guesses after reviewing a successful full-clear log.

### Flavor-specific career policies

TBC and Forever both use the career tuple `Hyjal Summit / '' / 0`. The career
configuration key therefore includes the sorted `required_flavors` set, allowing
the two policies to coexist without changing the public career identity.
Upserts address that exact flavor policy. If multiple policies match one career
tuple for the selected flavors, resolution fails closed instead of combining or
silently choosing a policy. There is no implicit most-specific-policy override.

Migration `000405` changes the career configuration key and seeds the Forever
roster, awards, and weight. It does not rewrite historical scores or scan raid
history. Existing reports need reparsing after deployment to emit performance
evidence, followed by normal ratings processing.

**Deployment prerequisite:** run the count/size preview in the migration against
production before deployment. Production cardinality and index size could not be
verified during implementation. Replacing the primary key needs an exclusive
lock and rebuilds its index; the five-second lock timeout bounds acquisition,
not index-build time. Migration failure blocks service startup, so confirm the
configuration table is small and free of long-running conflicting transactions.
No production migration, reparse, or ratings rebuild was performed here.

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
- Umbrinoth (optional)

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
Council membership and full-clear requirements still need evidence.

### Hyjal completion research, 2026-12-11

The supplied `combatlog-2a68f70d-db5a-4063-947d-04c2d31739d8.txt` confirms
Bandalar and Old Gloomlurker kills, and failed Ancient of Decay and Gharalis
attempts. Its Hyjal zone markers use map 2981 and numeric difficulty 242; the
parser retains that as instance type, not a named difficulty or player-count
cohort. Gharalis uses Vehicle GUIDs. It contains no successful Battalion or
Council encounter, so full-clear speedrun requirements remain unverified.

The log observes four possible Council actors with hostile flags, aura events,
and spell casts, but no damage or deaths:

| Entry | Name | Forever tooltip title |
| --- | --- | --- |
| [250082](https://nether.wowhead.com/forever/tooltip/npc/250082) | Elder Sendariel | Druid of Thorns |
| [250083](https://nether.wowhead.com/forever/tooltip/npc/250083) | Lady Starsong | Augur of Thorns |
| [250084](https://nether.wowhead.com/forever/tooltip/npc/250084) | Baelin Ashleaf | Naturalist of Thorns |
| [250085](https://nether.wowhead.com/forever/tooltip/npc/250085) | Mave Whisperwind | Priestess of Thorns |

Their titles and clustered tooltip locations in zone 16597 support investigating
Council membership, not assuming a complete four-death requirement. Only
Sendariel has the existing criteria association with Council of Thorns.

The Forever tooltip identifies [263564](https://nether.wowhead.com/forever/tooltip/npc/263564)
as **Time-Lost Battalion Controller**, with no map data. This NPC is absent from
the supplied log. A controller name is not proof of a killable boss or completion
condition. Its death is used only as an explicitly approved provisional proxy,
not a verified completion signal.

The log also contains [254472 Kathris](https://nether.wowhead.com/forever/tooltip/npc/254472)
in combat during Gharalis attempts. This is distinct from provisional boss
250077. Do not substitute it or require both without phase/encounter evidence.
A successful Council and Battalion log, plus clarification of these Kathris
entries, is needed to replace the provisional speedrun guesses with verified rules.

## Provisional boss identity sources

Exact NPC names and creature IDs were checked against Wowhead's Forever tooltip
endpoint. Encounter associations use the KFC Forever encyclopedia's boss criteria
for build **1.60.1.70205**, except Darlissa, found through Wowhead search and tooltip.
Each row links its tooltip and, where available, criteria page. Tooltip map lists
were empty, so they do not independently establish raid membership. These were
provisional associations without live raid logs. The Barrow evidence below now
confirms two identities, but does not establish successful completion mechanics.

### The Barrow Deeps identities

| Creature ID / tooltip | Exact NPC name | Encounter | Association source |
| --- | --- | --- | --- |
| [259867](https://nether.wowhead.com/forever/tooltip/npc/259867) | Chillhowl | Chillhowl | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259867); log-confirmed below |
| [259913](https://www.wowhead.com/forever/npc=259913/umbrinoth) | Umbrinoth | Umbrinoth | User-reported optional boss, not required for speedruns |
| [259902](https://nether.wowhead.com/forever/tooltip/npc/259902) | Khalith the Dreadspinner | Khalith the Dreadspinner | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259902) |
| [259907](https://nether.wowhead.com/forever/tooltip/npc/259907) | Amethrax | Amethrax | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259907) |
| [259905](https://nether.wowhead.com/forever/tooltip/npc/259905) | Ravus | Ravus and Darlissa | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259905) |
| [259906](https://nether.wowhead.com/forever/tooltip/npc/259906) | Darlissa | Ravus and Darlissa | Wowhead search + tooltip; provisional pair |
| [259904](https://nether.wowhead.com/forever/tooltip/npc/259904) | Elder Tangleclaw | Elder Tangleclaw | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259904) |
| [259866](https://nether.wowhead.com/forever/tooltip/npc/259866) | Well of Sorrow | Well of Sorrow | [Criteria](https://kfcguild.online/tools/forever/encyclopedia/bosses/259866); log-confirmed below |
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

Report UC76-EKPZ3hLPk7z (2026-12-27) records Time-Lost Battalion as encounter
3339. Vaelorian (250081), Basaltus (250080), and Astraea (261790) died in that
order. The successful END arrived 4.806 seconds after Astraea died. Keep the
three bosses in one encounter through END. Controller 263564 appears as an
owner in advanced combat data and has no death event. The provisional speedrun
requirement still needs separate review.

Council of Thorns
provisionally includes entries 250082, 250083, 250084, and 250085. These additions
are trial rules, not newly verified encounter membership or completion evidence.
Ravus and Darlissa retain distinct NPC names but share one encounter name.
Immediate boss-death termination is disabled for both paired actors and all four
suspected Council members using the existing opt-out. This is not a completion algorithm and does
not validate generic kill/wipe results. Counts remain 8 and 13 encounters, not
counts of registered creature entries. No custom mechanics are inferred.

## Khalith and Arrax completion evidence

`combatlog-8757fa8b-609e-415a-aaf5-0f6aa72546d4.txt` contains five
Khalith attempts, four wipes and one kill. On December 14 at 00:55:37,
Khalith (259902) dies while Broodweaver Arrax (271308) survives. Arrax
continues fighting, and `ENCOUNTER_END` reports failure at 00:55:48.
On the final attempt, Arrax dies at 01:06:13, Khalith dies at 01:06:15,
and the encounter reports success.

Both actors belong to the existing **Khalith the Dreadspinner** encounter.
Neither actor's death alone completes it. The explicit encounter result
remains authoritative, matching the requirement that all bosses in the
encounter must be defeated. This uses the existing paired-boss death opt-out,
not a change to completion behavior for unrelated encounters.

The same log supports scoped identities for Deathvenom Spider, Coiled Gallows,
Deathvenom Crawler, Deepfrost Weaver, Deepfrost Matriarch, Deepfrost Spiderling,
and Crystal Revenant as ordinary hostiles. Larva is a neutral level-1 critter
with 8 max health. Field Repair Bot 74A and Traveler's Sign have summon-only
utility evidence. Amethyst Wall has only self-casts/auras at 42 max health.
Those three remain scripted objects, with recorded ownership preserved.

Deepscar Brute 274258 is deliberately not registered here: its raw GUID
belongs to outdoor map 1 despite stale Barrow zone metadata. It is distinct
from the already registered Barrow Deeps entry 266598.

## Barrow Deeps log evidence

Source: `combatlog-0a695ba8-2775-404c-a00d-c7396fc7bfd2.txt`, recorded
December 9, 2026, build 1.60.1, project 18, CLEU version 22 with advanced logging.
The full player log is not checked in. `ZONE_CHANGE` reports map **3052**, name
**The Barrow Deeps**, and numeric difficulty **243**. The Barrow factory accepts
this observed numeric value as well as `raid`; no Hyjal difficulty is inferred.

| Creature entry | Encounter ID | Name | Attempts | Group size | Outcomes |
| --- | --- | --- | ---: | ---: | --- |
| 259866 | 3483 | Well of Sorrow | 4 | 10 | All `ENCOUNTER_END` success 0 |
| 259867 | 3491 | Chillhowl | 5 | 10 | All `ENCOUNTER_END` success 0 |

These two NPC names, entries, and raid membership are log-confirmed. **There are
no boss kills in this evidence.** All other boss identities remain provisional.
Small anonymized excerpts in `combatlog/parser/blizzard/modern/testdata/forever_barrow_*_wipes.log`
retain every failed encounter boundary and sampled boss damage, including the
raw numeric difficulty and trailing END duration. They test all nine wipes
through raw parsing, GUID normalization, reordering, and instance finalization.
They omit player deaths, so a failed boundary must yield a wipe independently
of inferred player deaths. They are not full combat replay fixtures.

### Log-backed creature identities

All of these entries are scoped to Forever's Barrow Deeps, including vehicles
in the creature-template namespace. They do not classify pets or gameobjects
with colliding entry bits. No new global category rules are added.

| Entry | Exact NPC name | Classification | Observed evidence |
| --- | --- | --- | --- |
| 260151 | Hoarfrost Revenant | Ordinary, hostile, not a boss | Hostile flags and damage |
| 260152 | Frost Elemental | Ordinary, hostile, not a boss | Hostile flags and damage |
| 260154 | Frost Giant | Ordinary, hostile, not a boss | Hostile flags and damage |
| 260433 | Fungal Abomination | Ordinary, hostile, not a boss | Hostile flags; self aura/cast only, no damage observed |
| 260451 | Forlorn Sentinel | Ordinary, hostile, not a boss | Hostile flags and damage |
| 260452 | Phantom Druid | Ordinary, hostile, not a boss | Hostile flags and damage |
| 260455 | Doomed Naturalist | Ordinary, hostile, not a boss | Hostile flags and damage |
| 260456 | Spectral Wildkin | Ordinary, hostile, not a boss | Hostile flags and damage |
| 264891 | Corrupted Tear | Ordinary, hostile, not a boss | Hostile flags and damage; summoned by Well of Sorrow via 1293401 |
| 265648 | Blistering Carbuncle | Ordinary, hostile, not a boss | Hostile flags; self aura/cast only, no damage observed |
| 265713 | Fungal Brute | Ordinary, hostile, not a boss | Hostile flags; self aura/cast only, no damage observed |
| 266590 | Deepscar Yeti | Ordinary, hostile, not a boss | Hostile flags and damage |
| 266592 | Deepscar Wendigo | Ordinary, hostile, not a boss | Hostile flags and damage |
| 266595 | Deepscar Seer | Ordinary, hostile, not a boss | Hostile flags and damage |
| 266598 | Deepscar Brute | Ordinary, hostile, not a boss | Hostile flags and damage |
| 266749 | Ice Elemental | Ordinary, hostile, not a boss | Hostile flags and damage |
| 271356 | Stone Giant | Ordinary, hostile, not a boss | Hostile flags and damage |
| 271381 | Rime Elemental | Ordinary, hostile, not a boss | Hostile flags and damage |
| 271408 | Fel Pollutant | Ordinary, hostile, not a boss | Hostile flags and damage |
| 271410 | Cosmetic Pure Tear | Scripted object, unknown affiliation, not battle-capable | Only summoned by Fel Pollutant via 1308413, `(DNT) Summon Cosmetic Tear` |
| 271414 | Cosmetic Tear | Scripted object, unknown affiliation, not battle-capable | Only summoned by Fel Pollutant via 1308426, `(DNT) Summon Cosmetic Tear` |
| 266345 | Spider | Critter, unknown affiliation, not battle-capable | Level 1, max health 8 in `SWING_DAMAGE_LANDED`; player overkill and `UNIT_DIED` |

The three fungal entries have hostile flags (`0xa48`) but were not observed
fighting. Blistering Carbuncle only has Curative Spores aura observations;
Fungal Brute has Curative Spores aura/cast events; Fungal Abomination has Curative
Spores casts and Putrescent Aura. Registration records their known identity and
hostile affiliation, without assigning boss roles, completion rules, or custom
activity behavior. Summon ownership is preserved, not used to turn cosmetic
tears into guardians or combatants.

## Still needed from release logs

The earlier `wowf` 1.60.1.71346 DB2 investigation found empty `JournalInstance`
and `JournalEncounter` tables, no `DungeonEncounter` rows for maps 3052 or 2981,
and no `Creature.Name_lang` result for Chillhowl. The online NPC records above
supersede the earlier search gap, but do not replace log evidence.

1. Collect raw `ZONE_INFO`/`ZONE_CHANGE`, encounter boundary, and boss combat lines,
   plus the instance's **Copy unknowns** export with sample GUIDs.
2. Validate the remaining provisional entries against Forever GUIDs and raid membership.
   Do not substitute encounter IDs, item IDs, display IDs, or map IDs.
3. Identify every Council actor and establish paired,
   council, phase, kill, wipe, and completion behavior from logs.
4. Collect kills and add full combat fixtures before claiming validated completion.
   Establish progression order and ranking/speedrun rules separately with evidence.

Do not infer trash or boss IDs by proximity to another creature's numeric entry.
