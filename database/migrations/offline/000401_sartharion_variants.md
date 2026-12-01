# Sartharion variants: historical cutover

Sartharion is one progression and rating boss. `drakes_0` through `drakes_3`
are exact variant cohorts; All/Combined omits the variant filter and pools all
four. The Hard mode shortcut selects `drakes_3`. Renown uses the single
configured Sartharion award, regardless of drake count: 7 points for 10-player
and 11 for 25-player, the sum of the former four awards.

## Deployment is not a historical rewrite

Migration 401 extends variant constraints without validating historical rows and
updates the small leaderboard configuration tables. It does not rename source
history, rewrite rankings, or rebuild published ratings during startup. Constraint
replacement still takes table locks; the migration uses a short lock timeout.

The old suffixed boss identities and encounter sets are disabled by the config
cutover. Existing history is not automatically included under the new identity.
Expect incomplete historical boards while reparsing and publication are pending.
Do not treat deployment alone as a completed data migration.

Production counts and WAL estimates were not available during implementation.
The Railway public database connection was unresolved. Run `000401_preview.sql`
on the actual database before approving the historical rollout. It reports
relation estimates, indexes, realm-scoped encounter counts, retained upload sizes,
and proposed request batches. Read-only counts can still scan history; they have
a statement timeout and must be scheduled appropriately.

## Reparse through the existing replacement pipeline

1. Deploy the code and configuration before submitting migration jobs.
2. Run the preview with `-v realm_id=<uuid>` for one target realm. Record affected
   upload counts, retained bytes, source availability, write load, free disk,
   replication lag and queue depth. Estimate parse/WAL costs from a representative
   canary rather than from encounter counts alone. Uploads may include other raids.
3. Start with one retained successful Sartharion upload. Use the existing admin
   log reparse action or authenticated `POST /api/v1/admin/logs/reparse` with
   `{"log_ids":["<log-group-uuid>"]}`. The preview only emits suggested requests;
   it does not make network calls or enqueue work. Use the normal admin session
   and origin/CSRF requirements. Never put session credentials in committed files.
4. Wait for replacement parsing, canonical-run repair, exact parse publication,
   boss rating publication and career/Renown recomputation to finish. Reparse
   captures previous ranking identities before replacement and carries them into
   repair. Do not replace that path with direct SQL renames: derived evidence,
   parse memberships and published old subjects must be removed as well.
5. Verify the canary against the checks below, then submit reviewed batches of at
   most ten uploads, one batch at a time. The batch size bounds enqueueing, not
   total worker concurrency. Pause if queue latency, lock waits, WAL volume or
   replication lag exceeds the operator's approved budget. Inspect each response's
   `failed` entries; an HTTP 200 is not proof that every group was enqueued.
6. Repeat the preview and inspect published results after queues drain. Record
   uploads blocked by retention or parse errors separately. Do not fabricate a
   variant for unavailable source data or declare those uploads migrated.

The selected-log endpoint preserves the realm from upload metadata. Verify realm
assignment on the canary before continuing. Resolve missing metadata through the
existing explicit realm-override reparse workflow, not a guessed realm.

No historical rename is necessary before reparsing. In particular, don't infer
`drakes_0` merely from a historical bare `Sartharion` row with a NULL variant.
Reparse recomputes the classification from encounter evidence. A bare NULL row
is unclassified until that happens.

## Canary acceptance

- Report boss name is `Sartharion`, with the correct drake-count variant badge.
- Progression shows one boss, not four mutually exclusive bosses.
- All includes the kill, its exact tier includes it, and adjacent tiers do not.
- Hard mode selects only three drakes. DPS and HPS report parses use that tier
  when exact publication is available; missing exact data does not reuse Combined.
- Only canonical Sartharion contributes to Renown, using its configured full
  award. Previously published legacy subjects must not add another award.
- Old suffixed performance rows and rating/parse evidence for the replaced upload
  are absent. Check player and guild paths, not just the report name.
- Duplicate uploads still choose the canonical run correctly. Verify with a known
  duplicate before broad rollout.
- Encounter timestamps, kill outcome, raid size and difficulty are unchanged by
  variant classification. The independent acolyte cleanup fix may change partial
  to clean when it is deployed too.

The canonical identity merges per-boss speedrun name scopes. It does not create
new exact-variant speedrun boards, and no full-clear speedrun rules are added for
Obsidian Sanctum. Historical name-scoped results need the same replacement rollout.

## Rollback

Stop new reparse submissions first. The down migration intentionally retains the
widened constraints and canonical configuration; it cannot safely reconstruct old
identities or re-enable their Renown awards while new data exists. Reverting
application code alone does not reconstruct old source identities or published
cohorts. A full data rollback requires reparsing retained sources with
the old implementation and rebuilding their derived evidence through the normal
replacement pipeline. Keep rollout records so the affected uploads are known.
