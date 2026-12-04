# Crusader player GUID correction (offline, separately authorized)

**Not a startup migration. No production writes are authorized by these files.**

Requires the parser correction in [PR #2185](https://github.com/Emyrk/chronicle/pull/2185)
to be deployed before reparsing or cleanup. This PR contains only historical repair
tooling and does not change ingestion behavior.

Target only server `f95650f7-d6cf-442c-a920-272f1d74ab6f`, realm
`679d5523-5a22-40e2-b827-61e21ed68e79`, formats `crusader_2_5_3_cc` and `2.4.3-cc-addon`.
The latter includes converted 2.5.3 uploads with prefixed hexadecimal player IDs;
both formats in this exact server/realm require the corrected parser and reparse.
Other servers/realms are outside this repair.
Example: `0x00000001000007F5` → `0x00000000000007F5`.
Original raw log files must remain unchanged. SQL renames alone are incomplete:
`log_instance_events.events` contains gzip-compressed protobuf, including GUIDs.

## 1. Review/authorize and preserve evidence

Production counts were unavailable (public database endpoint unavailable); there
is **no production-size runtime, WAL or downtime estimate**. Run the preview with
a BYPASSRLS/superuser read role on an approved replica/snapshot first:

```sh
psql "$DATABASE_URL" -X -f database/migrations/offline/crusader_player_guids_preview.sql > "$EVIDENCE/preview.txt"
```

Review mapped players, all group formats, missing/deleted raw files, unfinished
multipart uploads, raw/compressed bytes, table/index bytes, free disk, replication
lag and query plans. Fetch/checksum the original storage objects, including parts;
metadata alone cannot prove availability. Review unrelated same-prefix identities
and mixed-realm groups; stop rather than applying this repair to another server.
Preview is a consistent read-only transaction but can scan large tables; cleanup
uses scoped JSON scans of an explicit source/projection allowlist, so arrange a bounded
maintenance window and size it on a restored copy. Get explicit production apply
authorization after impact review. Keep a restorable database + object-storage
backup and point-in-time recovery position. Cleanup is not automatically reversible.

Save the preview mapping and **every target-format scoped group ID** before reparse; save API
request bodies, group parse generations, instance IDs, file hashes, counts, and
metadata/gear snapshots. Produce a headerless, one-column `groups.csv` from the
same reviewed inventory (the query below is read-only):

```sql
SELECT DISTINCT groups.log_group_id FROM (
 SELECT i.log_group_id FROM log_instances i
 WHERE i.realm_id='679d5523-5a22-40e2-b827-61e21ed68e79'
 UNION SELECT m.log_group_id FROM server_upload_meta m
 WHERE m.realm_id='679d5523-5a22-40e2-b827-61e21ed68e79'
) groups JOIN wow_log_groups g ON g.id=groups.log_group_id
WHERE g.format::text IN ('crusader_2_5_3_cc', '2.4.3-cc-addon') ORDER BY groups.log_group_id;
```

Use `psql -X -At` to export the query. Verify server/realm relation with preview
first. This manifest must not be regenerated after reparsing to hide missing groups.

## 2. Deploy parser correction, reparse original files

Deploy the Crusader-only parser fix before enqueuing work; stop old-version
workers. Confirm the resolved flavor includes `crusader-storm` for 2.4.3 reparses;
that server tag gates hexadecimal ID normalization, so do not reparse hybrids
with a generic TBC flavor alone. Tenant additional flavors are merged during
normal worker resolution. Pause new uploads/scouting/external-link mutations for this tenant;
allow corrected parser and projection workers to run until drained. Submit only
the reviewed preview manifest through authenticated, authorized admin API:

```
POST /api/v1/admin/logs/reparse
Content-Type: application/json
{"log_ids":["<reviewed-log-group-uuid>"]}
```

Router: `api/api.go`; implementation: `api.AdminBulkReparseLogs`. It checks deleted
storage flags and enqueues reparsing with the upload-meta realm override. It does
not prove raw availability, does not wait for completion, and HTTP 200 can include
per-group failures: inspect `failed`, `enqueued`, job state and worker logs. Never
invoke a broad outdated-parser or all-tenant reparse route for this correction.
Process small batches and monitor object reads, WAL, replication and disk.

Verify each saved group completed a **new parse generation**, has replacement
instances, the correct format/realm, canonical players, preserved metadata and
gear snapshots, and refreshed rankings. Wait for parse/rating/leaderboard/career/
variant/highlight recomputation and dirty queues. Inspect failures/discarded work,
not merely queue length. Cleanup refuses non-completed/non-cancelled River
jobs scoped by tenant/group/instance and running parse/leaderboard dispatchers,
plus tenant dirty queues and unfinished leaderboard operations;
arrange a quiet window rather than deleting queue records to bypass this guard.

## 3. Validate decoded event data, then quiesce all writers

Run the read-only verifier against the exact server/realm after all reparses:

```sh
PGDATABASE=... PGHOST=... PGPORT=... python3 database/migrations/offline/crusader_player_guids_verify.py > "$EVIDENCE/events-verified.json"
```

It uses libpq environment variables (no CLI options). Save its JSON report with group
manifest and API/job receipts. It checks gzip integrity and scans decompressed
protobuf bytes for old GUID strings across **all** selected event streams;
missing streams/empty selection fail. It is conservative (arbitrary text can
match), not a schema-level protobuf decoder; investigate false positives rather
than ignoring them. Independently compare verified instances with all saved groups
and parse generations, confirm completeness and canonical identities, and inspect
representative decoded damage/heal/aura/owner/target events. The SQL cleanup
cannot itself establish compressed-blob consistency.

Stop **all** application replicas, workers, scheduled jobs, uploads, scouting,
external syncs and other writers before the final verifier pass and cleanup.
No data writes may occur between the final verifier and acquiring SQL locks.
Use a BYPASSRLS/superuser maintenance role. The cleanup locks the four identity tables and scoped instance rows
with a five-second lock timeout and 30-minute statement timeout. Other source/
projection safety depends on the explicit stopped-writer maintenance precondition;
these narrow locks are not a substitute for stopping workers. Any lock/guard failure aborts and rolls back. Do not extend timeouts or
ignore guards without reviewing the impact.

## 4. Retire old identities only

In a single fresh `psql -X` session, load the saved manifest and attest **only after**
the preceding verification succeeds:

```sql
\set ON_ERROR_STOP on
CREATE TEMP TABLE crusader_expected_groups(log_group_id uuid PRIMARY KEY);
\copy crusader_expected_groups FROM '/absolute/evidence/groups.csv' CSV
SET chronicle.crusader_decoded_validation = 'verified';
\i database/migrations/offline/crusader_player_guids_cleanup.sql
```

The cleanup does not repair source/projection references. It refuses stale IDs in
instance players/units and owners, encounter summaries and owners, remaining
arrays, hostiles, recorder GUIDs, vehicle/raid JSON, numeric loot, rankings,
performance invalidations, parse score/variant memberships/results, renown facts,
leaderboard observations/facts/subjects/counts/dirty queues and variants, career
identities/subjects (including player subject IDs), career renown facts, and
highlight payloads. The explicit table allowlist scopes by realm, tenant, instance or
encounter and deliberately rejects unknown same-prefix GUIDs too. **Any old gear
history row blocks**, not just rows whose instance survived a reparse. Reparse or
review a separately authorized repair for residuals; do not delete history merely
to pass the guard. Tenant-wide scanning can conservatively block another realm.

Canonical targets must exist. Newer different source observations, newer different
gear/talents, and missing canonical gear/talents block retirement: recover/reparse
the original snapshot, not a guessed merge. Values are not overwritten; identical
observations preserve maximum clocks and earliest creation. Known-value legacy
clock fallback matches `UpsertPlayers` and is frozen before snapshot freshness
advances; scouting-only unknown clocks are not invented. Account links move
in-place preserving UUID (and cosmetic associations); **any target link collision,
even same user, blocks**. Proof subject collisions within the same request or between pending character
requests block;
otherwise their IDs/status/evidence remain. Favorites deliberately deduplicate
onto an existing canonical favorite, keeping its creation time; other favorites
move in-place. Finally old `game_players` rows are deleted. Unmapped old identity
references block. The insert-only career discovery registry is the sole projection exception:
a mapped old player identity is deleted only after facts, subjects and dirty-career
queues are clean. Unmapped old registry keys still block. No score/history rewrites
occur.

## 5. Verify and restart

Re-run preview and verifier; old map should be empty and events clean. Compare
saved link UUIDs/cosmetics/proofs, favorite membership, canonical clocks/metadata,
gear history, ranking and career/variant totals against evidence. Restart every
replica to discard process-local player/armory/event caches; use existing cache
invalidation/rebuild procedures for any external caches. Resume traffic gradually
and monitor parsing/ratings and representative armory/log pages. On a discrepancy,
stop writers and restore/replay the saved recovery point with an approved recovery
plan; do not reverse the GUID mapping blindly.

## Disposable SQL integration test

Load `database/dump.sql` into a fresh empty disposable database whose name ends
in `_test`, then run `crusader_player_guids_test.py` with standard libpq environment
variables. It loads `crusader_player_guids_test.sql` fixtures and exercises preview,
refusal/rollback cases and final identity retirement against the full schema.
The fixtures include both native `crusader_2_5_3_cc` and converted
`2.4.3-cc-addon` logs in the realm. Both belong in the saved manifest and verifier;
converted hexadecimal GUIDs are canonicalized during reparse, while original raw
files remain unchanged. Tests also preserve another server’s prefixed identity.
Never run the test against production/shared data.
