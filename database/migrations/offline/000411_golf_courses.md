# Golf courses: out-of-band index preparation

Migration 411 gives every course its own three daily attempts and active round.
That replaces two unique keys on `golf_rounds` and adds one index for the
leaderboards. It runs during startup, so index builds on a large table would
block golf writes and delay availability.

Production row counts are not available in this checkout. Ranked golf is new and
each account could store at most three rounds a day, so the table is probably
small. Confirm that with the preview before you decide.

1. Run `000411_preview.sql` on the target database. Record the estimated rows,
   sizes, index definitions and long-running transactions.
2. If the operator accepts a short write block on a small table, deploy without
   preparation. The migration builds the indexes itself.
3. Otherwise run `000411_prepare_golf_indexes.sql` outside a transaction, one
   statement at a time, in a low-traffic window. Concurrent builds still scan the
   table, use disk and IO, generate WAL and wait for older transactions. The
   running release is unaffected because its existing keys are stricter.
4. Run the preview again. Check that all three new indexes are valid and ready
   and that their definitions match the preparation script. `IF NOT EXISTS`
   skips by name alone, so an invalid or different index would go unnoticed.
   Drop a bad index with `DROP INDEX CONCURRENTLY` and rebuild it.
5. Deploy. The migration skips the prepared indexes and only changes the
   catalog. It needs a brief exclusive lock and gives up after waiting 5 seconds.
   A timeout leaves the schema unchanged, so retry once the blocking transaction
   has finished.

The score range uses `NOT VALID`, so no existing rows are scanned. You can run
`ALTER TABLE golf_rounds VALIDATE CONSTRAINT golf_rounds_check` later. It scans
the table without blocking writes.

Rolling back keeps the new keys. The previous release works with them, although
it shares one allowance across courses and offers only Ragefire Chasm.
