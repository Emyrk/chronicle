# Zug Zug on ChromieCraft: the road to Algalon

Zug Zug has two raid teams that share ten characters: Tuggin n Zuggin (NA,
25-player on Thursdays UTC) and zEUg zEUg (EU, 25-player on Sundays). Each runs
its own 10-player groups. Tuggin n Zuggin's 10-player groups killed Algalon on
their 20th pull, the eighth of
[November 23](https://chromie.chronicleclassic.com/instances/TLO38I0jtWffgxLC),
after 19 wipes. Its 25 killed him on its 36th pull, on
[December 17](https://chromie.chronicleclassic.com/instances/74UTJDcPMTDdSt4d), after 35 wipes. The zEUg zEUg
10 has five Algalon wipes.

## Snapshot

42 listed Ulduar reports, September 10 through December 17, 2026 UTC. Source:
[ChromieCraft guild history](https://chromie.chronicleclassic.com/api/v1/guilds/01311f37-91fd-4c16-837d-696c5fdf56ce/speedruns/history?instance_name=Ulduar&since_days=730),
retrieved December 16. Encounter labels (`variant`) were refreshed later that day, after three reports were
replaced by a duplicate upload of the same raid and others were reparsed: `encounter_id` values are those of the
first retrieval. The December 17 report was added the same evening: it has no rows in `algalon.csv` or
`survival.csv`, and its `guild_name` in `roster.csv` is blank. These are observed reports, not necessarily every attempt
or a single team. Separate by raid_size (instance capacity, not headcount).
Join by report_slug, then encounter_id where present. Names are public in-game
character names, not account identifiers. Blank fields mean unavailable.

- runs: history duration and completion, instance roster size, server clear parse and boss counts.
- encounters: every boss-flagged encounter, including elders, resets and partials. Kill and clear parses are historical server display scores, including low confidence.
- progression: per boss and size. First target timestamp is pull start, not death time.
- roster: instance players with combatant_info guild tags, not current guilds.
- deaths: player slain events on boss pulls, including wipes. A player may die repeatedly.
- player_kills: ranking-records with a boss encounter ID. No individual wipe performance inferred.
- loot: report loot records, not verified boss drops. Source and recipient names require roster matches.

## Reading the evidence

`variant` preserves Chronicle's encounter label. `evidence=variant` means
hard, towers_4, trees_3, lights_1 or lights_0. Only clean kills with these
labels count in runs.hard_kills. `other_variant` includes intermediate and
normal settings. `standalone` identifies Algalon separately. `animus` marks
Vezax pulls with hostile Saronite Animus (entry 33524) and no target label.
These five wipes have direct activation evidence. In `encounters.csv`, `unknown` evidence means the report has no label for that encounter.

Progression targets include variant, standalone and animus. No wipe had an
explicit variant. Only Algalon and Vezax have classified wipes in this pass.
Zero target wipes does not imply a first-pull kill. All wipes include bosses
without optional modes. Exclude resets and partials from wipe and clean totals.

## Mode transitions (second pass)

`modes.csv` adds activation evidence to the pull history for ten bosses.
Use `mode` for the case study. The earlier `progression` and `runs` counts
above deliberately exclude the added aura evidence. For each size and boss,
`previous_clean_mode` preserves the last clean kill, including unknowns.
First observed changes are not proof of intent or a stable team.

We matched applied aura events during each encounter: Emergency Mode on
Mimiron units 33432, 33651 or 33670 and Heartbreak on XT-002 (33293).
These signals agree with all 33 explicitly hard kills for those two bosses
and add 15 otherwise unlabeled kills and 49 wipes. Absence proves nothing.

`mode` trusts Chronicle's label on kills: a clean kill with no `variant` is `normal`, aura or not, and
`activation` keeps the aura for reference. Four reports label no kill at all (September 13, 22 and 27, and the
10-player raid of October 8); their kills are `unknown`. Wipes carry no label, so their `mode` still comes from the aura.

## Algalon and display tables

`algalon.csv` lists characters directly observed in damage, healing, slain or
resurrection events within each Algalon encounter. Deaths and revivals are
space-separated millisecond offsets from the pull start. Blank event lists
mean no such events recorded. Counts do not assume a full raid. Observed
activity is not proof of an assignment or of participation for the entire pull.

`algalon_health.csv` gives the damage Algalon took on each pull, from the report's damage events.
`kill_damage` is the damage he took on the kill in that raid size, and `health_left_pct` is the share of it a
pull fell short by. The reports do not record his maximum health.

Run `python3 case-studies/zug-zug-ulduar/snapshot.py` from frontend/landing
(Python 3.11+) after changing CSVs. This rebuilds the page snapshot. It excludes
resets, partial results and deaths outside pull boundaries. Earlier kill credit
requires a character ranking on a hard kill ending before the selected report
started. Characters are matched by name on this realm, not across accounts.

## Chart exports

`snapshot.py` also generates the following tables. Lockouts start Wednesday
at 08:00 UTC. Assign reports by start time, not the date of each individual
kill. The last lockout is incomplete. Join using `report_slug`, `encounter_id`
and character name (`name` or `player_name`) as appropriate.

- `weekly`: report counts by size, distinct characters and cross-size overlap.
- `calendar`: one row per report with lockout start, team and kills on the ten-boss map.
  `team` is `zeug` (zEUg zEUg) for a 25-player report that starts on a Sunday (UTC),
  otherwise `tuggin` (Tuggin n Zuggin). A 10-player report takes the team whose 25-player roster shares more of
  its characters.
- `attendance`: one character per report with their most frequent ranked role.
- `experience`: prior ranked hard kills across sizes per attendee and optional boss.
- `attempts`: map pulls numbered by size and boss. Gaps are measured from the
  previous pull end for that boss within the same report, including intervening activity.
- `milestones`: UTC pull starts and classified kill counts after the first hard kill.
- `survival`: Algalon alive counts at start, each life event and end. Read in
  file order for simultaneous events. Offsets are milliseconds from pull start.
