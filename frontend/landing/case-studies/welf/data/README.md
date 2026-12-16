# Welf and the old sword

Public [Armory history](https://octo.chronicleclassic.com/armory/N'Zoth/0x000000003B9C3D06?tab=activity) captured December 16, 2026 on OctoWoW. All times are UTC. The page uses a fixed editorial snapshot, not live rankings.

| File | Rows | Source and interpretation |
| --- | ---: | --- |
| [parses.csv](parses.csv) | 159 | Character rankings, `parses?metric=dps`. Kill time, raid, boss, DPS, precise percentile, rank, comparison pool size and report URL. |
| [snapshots.csv](snapshots.csv) | 100 | Armory `gear-history`. One row per report snapshot, not per raid night. |
| [equipment.csv](equipment.csv) | 1,900 | All 19 zero-based gear slots per snapshot. Join on `instance_id`. Slot 15 is the main hand. Empty slots have item ID 0. |
| [loot.csv](loot.csv) | 107 | Armory `loot?limit=200`. Each row records one receipt, including the stack quantity. |

## Reading the comparison

Filter the parses to Molten Core and sort by UTC. The charts show every ranked Golemagg and Sorcerer-Thane Thaurissan kill returned, rounded to whole DPS. Use the unrounded values for comparisons. The page lists the report slugs directly so the site does not ship these CSVs in its JavaScript.

Bonereaver's Edge (17076) appears in loot at 16:02:54 on December 13. The first snapshot showing it is at 16:16:53. The ranked report `FI3utp7SxqlT1OGE` shows the sword at 16:19:27 and Thaurissan dies at 16:20:29. Golemagg died at 15:44:17, before the swap. Upload clocks differ, so do not infer the exact equip time or count multiple uploads as separate kills.

Thaurissan is the only ranked Molten Core kill after the first new-sword snapshot. Compare 1,105.05 DPS to 477.38 on December 6 (+131.48%) or the median of the six earlier kills, 1,026.47 (+7.66%). Neither comparison controls for buffs, fight length, gear changes or raid composition.
