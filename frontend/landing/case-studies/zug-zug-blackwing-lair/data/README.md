# Zug Zug data, 14 December 2026

These research tables are separate from the landing page bundle. See the
[landing README](../../../README.md#guild-case-studies) for sources and calculations.
Times are UTC. Blanks mean unavailable, not zero. `alias` is a consistent random
character key across this snapshot. Character GUIDs are omitted.
`player_classes.csv` links aliases to public character names, including for performance and loot records.

| CSV | Unit |
| --- | --- |
| runs | One BWL report. Filter on qualified and complete before comparing clear times. |
| checkpoints | One boss kill in speedrun order, including elapsed time from the prior kill or start. |
| encounters | One pull, including trash and wipes. Damage and healing cover ranked kills only. |
| roster | One character per BWL report. |
| player_classes | One row per character across all raids. Join `name` and `player_class` to other tables by `alias`. |
| guild_history | Consecutive raid observations with the same guild tag per character. |
| roster_overlap | One report pair, with shared roster count and smaller roster size. |
| player_kills | One character's ranking record per scored kill. Healing rate includes absorbs. |
| life_events | One death or revive transition, with time from the encounter start. |
| attendance | One cross-raid report, with space-separated character aliases. Excludes Onyxia. |
| attendance_roles | One rostered character per accessible report, with primary role and fight counts. |
| fight_roles | One character per ranked boss kill across all six raids, with class, spec and role. |
| loot | One recorded item stack per loot entry, including trades. Excludes Onyxia. |

Join on `report_slug`, then `encounter_id` and `alias` where available. The October 14
BWL run lacks a roster and has only summary and checkpoint data. The November 6
run is incomplete. Scored windows can differ from elapsed encounter times.
Team labels A to D are inferred schedules, not official guild assignments.

## Loot

`loot.csv` contains all 19,711 entries returned by Chronicle's
`/api/v1/raidlogs/instances/{report_slug}/loot` for the 203 attendance reports
with a slug. The three reports without slugs have unknown loot, not zero loot.
Join to `attendance.csv` by `report_slug`. Sum `quantity` for item counts.
`quality` uses 2 (uncommon), 3 (rare), 4 (epic) and 5 (legendary).

`source_alias` is the original looter and `recipient_alias` the recorded recipient.
Different aliases indicate a trade, not a second drop. Both use the snapshot's
character keys. For characters indistinguishable by attendance alone and absent
from the BWL roster table, matching aliases were assigned randomly within each
identical attendance group and used consistently across reports.

These are report-level records, not verified boss drops. Some timestamps precede
raid start, and 15 entries involve characters outside that report's roster.

## Historical parses

`runs` and `attendance` include the server clear-time parse and the average
of available boss kill-time parses, not player scores. `checkpoints` includes
server kill-time parses. The two public clear and boss downloads include the
same fields for the featured team. `player_kills` adds DPS and HPS parses by
specialization. These use Chronicle's historical 60-day comparisons from
`/api/v1/rankings/instances/{id}/time-parses` and `/parses?metric=dps|hps`.

`*_parse` is the displayed score (0 to 100, higher is better), `*_parse_precise`
the underlying score. `*_rank` is position in the comparison sample of
`*_sample_size`. Keep `low_confidence` separate from `ok` when comparing runs.
`history_only` means guild history supplied a precise score without a linked
report. The display value is rounded and rank and sample size are unknown.
Other statuses explain blank scores, including missing snapshots (`not_computed`),
small samples, missing metrics and unknown specs. Blanks are not zero parses.

## Attendance by role

Count `attendance_roles` rows by `report_slug` and `primary_role` for raid
headcounts. Count distinct aliases for weekly reach. A character can play
more than one role in a week. `team` is populated only for BWL.

`primary_role` is the most frequent role (`tank`, `heal`, `dps`) on ranked
boss kills in that report. Ties are `mixed` (52 appearances). Eight attendees
without ranked kills are `unknown`. The three reports without rosters are
excluded. Use the three fight counts to identify role switches even without a tie.

`fight_roles` preserves Chronicle's per-fight classifications from
`/api/v1/raidlogs/instances/{report_slug}/ranking-records`, not declared guild
assignments. It excludes trash and wipes. Five rows marked `in_roster=False`
are not counted in attendance. Join on `report_slug` and `alias`, adding
`encounter_id` for fight-level joins with `player_kills`.

## First observed attendance

Filter `roster.csv` on `is_first_observed=True` for each character's first
recorded BWL. In `attendance_roles.csv`, the same flag resets for each raid
name, not for team or role changes. Group by `report_slug` and `primary_role`
to count newcomers by role. `first_started_utc` and `first_report_slug`
identify that first report on every row. `appearance_number` starts at 1
and counts recorded appearances, including incomplete runs.

This measures first appearance in available Zug Zug rosters since July 27,
not first-ever experience. Earlier raids, missing rosters and runs with other
guilds are not covered.

## Guild history

`guild_name` in `roster` and `attendance_roles` comes from the character's
`combatant_info` events for that report, not the current Armory or raid host.
All 1,357 BWL appearances have a single recorded guild. Across other raids,
six appearances have no tag (blank, not proof of being guildless) and two
show conflicting tags (both listed with ` | ` between them).

`guild_history` groups consecutive observations across all six raids by alias.
`first_raid_utc` and `last_raid_utc` are the first and last raid starts with
that tag in the sequence, not exact join or leave dates. A different, blank
or conflicting tag breaks the sequence. Gaps between raids are unobserved.
