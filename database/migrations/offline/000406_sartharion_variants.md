# Sartharion variants: automatic stored-evidence cutover

Sartharion is one progression and rating boss. `drakes_0` through `drakes_3`
are exact variant cohorts; All/Combined omits the variant filter and pools all
four. The Hard mode shortcut selects `drakes_3`. Renown uses one award regardless
of drake count: 7 points for 10-player and 11 for 25-player, the sum of the former
four awards.

**Raw combat logs and manual reparses are not required.** The historical migration
uses stored encounter participants and the encounter names recorded by the old
parser.

## Historical mapping

| Captured legacy name | New name | Successful-kill variant |
|---|---|---|
| Sartharion | Sartharion | Count stored participating drakes |
| Sartharion (1 Drake) | Sartharion | `drakes_1` |
| Sartharion (2 Drakes) | Sartharion | `drakes_2` |
| Sartharion (3 Drakes) | Sartharion | `drakes_3` |

The mapping is captured once by the migration, before new-version writers run.
Older parsers used bare `Sartharion` for every tier. The migration therefore
counts distinct participating drake entries from `log_instance_encounter_hostiles`
joined to `log_instance_units`, matching the detector's stored participant evidence.
Require Sartharion and complete unit mappings before inferring zero drakes. The
suffixed legacy names provide a fallback where participant evidence is absent.
A bare name with missing evidence remains unknown, never automatically zero.

Already-classified encounters remain classified; wipes and resets are renamed
but stay unclassified. Standalone drake encounters remain unchanged. Encounter
IDs, kill outcomes, timestamps, raid sizes, difficulty and combat event streams
are not reconstructed or altered.

## Deployment and repair

Migration 406 widens variant constraints without historical validation scans and
updates the small leaderboard configuration tables. Constraint replacement still
takes locks with a five-second lock timeout.

Migration 407 (`000407_sartharion_history`) captures the old mapping and converts
stored source encounters and ranking rows. It records durable repair work in the
same transaction. The `repair-sartharion-history` worker on the rankings queue
uses existing membership, canonical-run publication, parse-score and summary
workers. It does not copy renamed rows directly into published rating tables.
The repair runs in bounded transactions with durable group/instance checkpoints;
startup and periodic kickoff can recover unfinished work after a restart.

Membership refresh for the captured population must complete before historical
parse recomputation is released. Otherwise a partial new cohort could produce
an authoritative percentile. Existing saved parse receipts, Combined results and
exact results must all be invalidated through the repair, with the existing
score locks, before recomputation. Removing only receipts does not force a score
rebuild. Time-parse contracts and summary aggregates also require refresh.

**Historical saved percentiles will be recalculated.** Source metric amounts and
fight durations are preserved, but the pooled boss identity and exact cohorts
change. This is not a promise to preserve the old locked percentile values.
Partial outcomes stay partial, including the original example report; a stored
identity migration cannot reconstruct missing acolyte deaths.

Use the approved short maintenance window. Stop old parser/scoring workers and
drain old mutation-capable replicas before the cutover so they cannot write
legacy names or bypass the new scoring barrier after the migration snapshot.
Apply the migrations, start the new version, and allow its repair and downstream
publication jobs to drain. Do not roll the new version alongside old workers.
No manual SQL, preview script, or admin reparse requests are required. During repair, boards and report parses can
be incomplete or temporarily stale; deployment alone is not proof that publication
has finished.

## Production scope and startup risk

Read-only inspection on 2026-12-01 found the following in the legacy environment:

- 211 Obsidian Sanctum instances and 193 successful Sartharion encounters.
- 3,136 ranking rows across Obsidian Sanctum, about 1,042 KiB of tuple payload.
- 3,393 Combined parse results, 168 receipts and 1,769 parse memberships.
- No existing exact-variant memberships or results for those instances.
- All 193 successful Sartharion encounters have complete stored participant
  evidence. Of the 139 plain-name successes, 14 have zero drakes, 11 have one,
  69 have two and 45 have three. Suffix-named encounters agree with the stored
  participant counts. Do not classify plain names as zero without this evidence.
- No canonical ranking-key collisions were found among the 1,266 Sartharion-family
  ranking rows. The remaining Obsidian Sanctum ranking rows belong to other fights.
- The underlying shared tables contain about 922,000 encounters, 3.06 million
  rankings and 4.61 million parse results. Never rewrite or scan those broadly
  merely to change this one raid.

Instance-ID indexes exist for encounters, rankings, parse receipts and exact
results. The source conversion should write on the order of a few megabytes of
rows/indexes/WAL at this scope, not rewrite the entire history tables. This is an
estimate, not measured production WAL or runtime. The larger membership and
publication work runs after startup. Lock contention can still delay or fail
startup; use the migration's lock timeout and monitor blocking transactions.
Recheck the read-only preview before deployment if the population has grown.

## Monitoring

After migration 407, inspect the durable checkpoints:

```sql
SELECT count(*) AS encounters_captured FROM sartharion_history_encounters;
SELECT memberships_done, count(*) FROM sartharion_history_groups GROUP BY memberships_done;
SELECT scores_enqueued, count(*) FROM sartharion_history_instances GROUP BY scores_enqueued;
SELECT * FROM sartharion_history_state;
SELECT state, count(*) FROM river_job
WHERE kind = 'repair-sartharion-history' GROUP BY state;
```

All captured groups must finish membership refresh before score jobs are
released. `scores_enqueued` and `summaries_enqueued` mean downstream jobs were
scheduled, not that their results have been published. Check the normal parse,
time-parse, rating and career queues and the acceptance checks below as well.
Do not manually mark checkpoints complete to bypass a failed repair. Investigate
the job error and retry through River; committed checkpoints make retry resumable.

## Acceptance after queues drain

- Reports show `Sartharion` and the correct drake-count badge.
- Progression shows one boss, not four mutually exclusive encounters.
- Migrated kills retain their existing board eligibility. For eligible classified
  kills, All and the exact tier include the kill; adjacent tiers do not. Unknown
  historical or failed attempts do not acquire a false exact tier.
- Hard mode selects only three drakes. Exact DPS/HPS report parses never fall
  back to Combined percentiles when exact publication is unavailable.
- Canonical Sartharion contributes only one 7/11 Renown award per applicable kill
  count. Disabled legacy subjects do not add another award.
- Old suffixed performance/rating/parse evidence is removed or rebuilt, including
  player and guild paths. Canonical duplicate selection remains correct.
- Source fight durations, damage/healing totals and outcomes are unchanged.
- No raw-file access or log-reparse jobs were needed by the historical repair.

The canonical identity merges per-boss speedrun name scopes. It does not add
exact-variant speedrun boards or Obsidian Sanctum full-clear speedrun rules.

## Rollback

A code rollback alone cannot recreate old published cohorts. Migration 406's down
migration deliberately retains the widened domain and canonical configuration;
re-enabling legacy names while new canonical evidence exists could double-count
Renown. Retain the migration's captured mapping and repair state for investigation.
Plan any data/config rollback together with a bounded evidence rebuild, not a
reparse of unavailable raw files. Do not change already-published historical
scores or source identities by ad hoc SQL while repair workers are active.
