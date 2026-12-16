# Welf and the new sword

Public [Armory history](https://octo.chronicleclassic.com/armory/N'Zoth/0x000000003B9C3D06?tab=activity) captured December 16, 2026 on OctoWoW. All times are UTC. The page uses a fixed editorial snapshot, not live rankings.

| File | Rows | Source and interpretation |
| --- | ---: | --- |
| [parses.csv](parses.csv) | 159 | Character rankings, `parses?metric=dps`. Kill time, raid, boss, DPS, precise percentile, rank, comparison pool size and report URL. |
| [snapshots.csv](snapshots.csv) | 100 | Armory `gear-history`. One row per report snapshot, not per raid night. |
| [equipment.csv](equipment.csv) | 1,900 | All 19 zero-based gear slots per snapshot. Join on `instance_id`. Slot 15 is the main hand. Empty slots have item ID 0. |
| [loot.csv](loot.csv) | 107 | Armory `loot?limit=200`. Each row records one receipt, including the stack quantity. |
| [molten_core_nights.csv](molten_core_nights.csv) | 11 | Developer API `raidlogs/instances/{report}/ranking-records`, one row per Molten Core night from September 20. `median_parse` and `top_parse` are over the night's twelve boss kills, `parses_95_plus` counts the kills at 95 or more, and `best_*` is the best-ranked kill. `boss_dps` is damage on the bosses over the seconds those fights lasted. |
| [molten_core_kills.csv](molten_core_kills.csv) | 132 | The same records, one row per boss kill: parse, rank, comparison pool (Fury Warrior kills of that boss), DPS and fight length. |

## Reading the story

The page charts `median_parse` and `top_parse` per night against September 20 (median 94.5, top 100). The two rank 1s are Sulfuron Harbinger on October 11 and Golemagg on November 1, both with the Obsidian Edged Blade (18822) in every Molten Core gear snapshot. A parse moves with the raid as well as the player: the twelve bosses took 447 seconds of fighting on October 11 and 1,097 on November 10. Several uploads can cover one raid, so ranks and pool sizes differ slightly between `parses.csv` and the night files.

Bonereaver's Edge (17076) appears in loot at 16:02:54 on December 13, after eleven of that night's twelve bosses. The first snapshot showing it is at 16:16:53 and Thaurissan dies at 16:20:29. Upload clocks differ, so do not infer the exact equip time. One Molten Core boss, Onyxia and one Zul'Gurub are all the new sword has: too little to compare the two swords.
