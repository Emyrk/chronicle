package servicerankings_test

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/chronicle/riverqueue"
	"github.com/Emyrk/chronicle/chronicle/riverqueue/parseargs"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/services/servicerankings"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
	"github.com/stretchr/testify/require"
)

func TestSartharionHistoryMigrationAndRepair(t *testing.T) {
	t.Parallel()
	ctx := servicetenant.AdminBypass(testutil.Context(t, testutil.WaitLong))
	pool := newSingleConnectionPool(t)
	store := database.New(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	newFixture := func() scoringFixture {
		f := setupScoringFixture(t, pool, store)
		exec(`UPDATE wow_servers s SET name=$2 FROM wow_server_realms r WHERE r.server_id=s.id AND r.id=$1`, f.realmID, uuid.NewString())
		exec(`UPDATE wow_server_realms SET name=$2 WHERE id=$1`, f.realmID, uuid.NewString())
		return f
	}
	cases := []struct{ name, outcome, variant string }{
		{"Sartharion", "clean", ""}, {"Sartharion", "clean", "drakes_0"}, {"Sartharion", "clean", "drakes_1"}, {"Sartharion", "clean", "drakes_2"}, {"Sartharion", "clean", "drakes_3"}, {"Sartharion (1 Drake)", "clean", "drakes_1"},
		{"Sartharion (2 Drakes)", "partial", "drakes_2"}, {"Sartharion (3 Drakes)", "clean", "drakes_3"},
		{"Sartharion (3 Drakes)", "wipe", ""}, {"Sartharion (2 Drakes)", "reset", ""},
	}
	fixtures := make([]scoringFixture, 0, len(cases))
	scoreWorker := &servicerankings.WorkerComputeParseScores{Store: store, Logger: slog.Default()}
	for _, tc := range cases {
		f := newFixture()
		fixtures = append(fixtures, f)
		insertRanking(t, ctx, store, f.instanceID, f.realmID, "player", "Player", 100, 50, time.Now().Add(-time.Hour))
		exec(`UPDATE log_instances SET name='Obsidian Sanctum' WHERE id=$1`, f.instanceID)
		exec(`UPDATE log_instance_encounters SET name=$2,kill_type=$3 WHERE instance_id=$1`, f.instanceID, tc.name, tc.outcome)
		exec(`UPDATE encounter_dps_rankings SET instance_name='Obsidian Sanctum',encounter_name=$2 WHERE instance_id=$1`, f.instanceID, tc.name)
		if tc.name == "Sartharion" && tc.variant != "" {
			entries := []int{28860}
			for n, entry := range []int{30449, 30451, 30452} {
				if int(tc.variant[len(tc.variant)-1]-'0') > n {
					entries = append(entries, entry)
				}
			}
			for _, entry := range entries {
				id := fmt.Sprintf("0xF130%06X000001", entry)
				exec(`INSERT INTO log_instance_units(instance_id,unit_guid,name,entry) VALUES($1,$2,'hostile',$3)`, f.instanceID, id, entry)
				exec(`INSERT INTO log_instance_encounter_hostiles(encounter_id,id,periods,boss) SELECT id,$2,'[]'::jsonb,true FROM log_instance_encounters WHERE instance_id=$1`, f.instanceID, id)
			}
		}
		refreshScoringMemberships(t, ctx, store, f.logGroupID)
		require.NoError(t, scoreWorker.Work(ctx, &river.Job[parseargs.ArgsComputeParseScores]{Args: parseargs.ArgsComputeParseScores{InstanceID: f.instanceID}}))
	}
	unrelated := newFixture()
	insertRanking(t, ctx, store, unrelated.instanceID, unrelated.realmID, "other", "Other", 100, 0, time.Now().Add(-time.Hour))
	require.NoError(t, scoreWorker.Work(ctx, &river.Job[parseargs.ArgsComputeParseScores]{Args: parseargs.ArgsComputeParseScores{InstanceID: unrelated.instanceID}}))
	// Explicit classified canonical evidence is never retroactively turned into 0D.
	classified := newFixture()
	insertRanking(t, ctx, store, classified.instanceID, classified.realmID, "known", "Known", 100, 0, time.Now().Add(-time.Hour))
	exec(`UPDATE log_instances SET name='Obsidian Sanctum' WHERE id=$1`, classified.instanceID)
	exec(`UPDATE log_instance_encounters SET name='Sartharion',encounter_variant='drakes_2' WHERE instance_id=$1`, classified.instanceID)
	exec(`UPDATE encounter_dps_rankings SET instance_name='Obsidian Sanctum',encounter_name='Sartharion',encounter_variant='drakes_2' WHERE instance_id=$1`, classified.instanceID)
	// Seed a real tenant-backed old projection, not just raw ranking evidence.
	tenant := uuid.New()
	old := fixtures[5]
	exec(`INSERT INTO tenants(id,name) VALUES($1,'History tenant')`, tenant)
	exec(`UPDATE wow_servers s SET tenant_id=$2 FROM wow_server_realms r WHERE r.server_id=s.id AND r.id=$1`, old.realmID, tenant)
	exec(`UPDATE log_instances SET max_players=10 WHERE id=$1`, old.instanceID)
	exec(`UPDATE encounter_dps_rankings SET max_players=10 WHERE instance_id=$1`, old.instanceID)
	_, err := servicerankings.RefreshRankingRuns(ctx, store, []uuid.UUID{old.instanceID})
	require.NoError(t, err)
	var observations int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM leaderboard_player_observations WHERE tenant_id=$1 AND encounter_name='Sartharion (1 Drake)'`, tenant).Scan(&observations))
	require.Positive(t, observations)
	// Multiple uploads from different log groups can share one tenant and logical run.
	runID := uuid.New()
	for _, duplicate := range fixtures[7:] {
		exec(`UPDATE wow_servers s SET tenant_id=$2 FROM wow_server_realms r WHERE r.server_id=s.id AND r.id=$1`, duplicate.realmID, tenant)
		exec(`UPDATE log_instances SET duplicate_group_id=$2 WHERE id=$1`, duplicate.instanceID, runID)
	}
	// Recreate the one-time migration against retained evidence, not raw logs.
	paths, err := filepath.Glob("../../../database/migrations/*_sartharion_history.up.sql")
	require.NoError(t, err)
	require.Len(t, paths, 1)
	migration, err := os.ReadFile(paths[0])
	require.NoError(t, err)
	conn, err := pool.Acquire(ctx)
	require.NoError(t, err)
	_, err = conn.Exec(ctx, `RESET ROLE; DROP TABLE sartharion_history_encounters,sartharion_history_groups,sartharion_history_instances,sartharion_history_state; DELETE FROM river_job WHERE kind='repair-sartharion-history'`)
	if err == nil {
		_, err = conn.Exec(ctx, string(migration))
	}
	_, resetErr := conn.Exec(ctx, `ROLLBACK; SET ROLE chronicle`)
	conn.Release()
	require.NoError(t, err)
	require.NoError(t, resetErr)
	var dirtyRuns int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM leaderboard_dirty_runs WHERE tenant_id=$1 AND run_id=$2`, tenant, runID).Scan(&dirtyRuns))
	require.Equal(t, 1, dirtyRuns)
	var queued int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM river_job WHERE kind='repair-sartharion-history' AND state='available'`).Scan(&queued))
	require.Equal(t, 1, queued, "migration automatically schedules registered repair kind")
	for i, tc := range cases {
		var name, variant string
		require.NoError(t, pool.QueryRow(ctx, `SELECT name,COALESCE(encounter_variant,'') FROM log_instance_encounters WHERE instance_id=$1`, fixtures[i].instanceID).Scan(&name, &variant))
		require.Equal(t, "Sartharion", name)
		require.Equal(t, tc.variant, variant)
	}
	// A new OS upload is outside the historical worklist but shares its cohorts.
	fresh := newFixture()
	exec(`UPDATE log_instances SET name='Obsidian Sanctum' WHERE id=$1`, fresh.instanceID)
	blocked, err := store.SartharionHistoryScoringBlocked(ctx, fresh.instanceID)
	require.NoError(t, err)
	require.True(t, blocked)
	blocked, err = store.SartharionHistoryScoringBlocked(ctx, unrelated.instanceID)
	require.NoError(t, err)
	require.False(t, blocked)
	// Pending migration cannot be bypassed by an already queued parse computation.
	require.Error(t, scoreWorker.Work(ctx, &river.Job[parseargs.ArgsComputeParseScores]{Args: parseargs.ArgsComputeParseScores{InstanceID: fixtures[0].instanceID}}))
	// A worker that cannot enqueue must roll back deletion and its checkpoint.
	repair := &servicerankings.WorkerRepairSartharionHistory{Store: store}
	for range len(fixtures) + 1 {
		more, err := repair.Step(ctx)
		require.NoError(t, err)
		require.True(t, more)
	}
	_, err = repair.Step(ctx)
	require.ErrorContains(t, err, "transactional queue")
	receipts, err := store.GetParseScoreReceiptForInstance(ctx, fixtures[0].instanceID)
	require.NoError(t, err)
	require.NotEmpty(t, receipts)
	client, err := river.NewClient(riverpgxv5.New(pool), &river.Config{Logger: slog.Default()})
	require.NoError(t, err)
	q := &riverqueue.Queues{Client: client}
	// Finishing old jobs can remain River-running after releasing their SQL lock.
	// Replacement jobs must have distinct arguments or River uniqueness loses work.
	oldParse, err := client.Insert(ctx, parseargs.ArgsComputeParseScores{InstanceID: fixtures[0].instanceID}, nil)
	require.NoError(t, err)
	oldTime, err := client.Insert(ctx, parseargs.ArgsComputeTimeParseScores{InstanceID: fixtures[0].instanceID, Force: true}, nil)
	require.NoError(t, err)
	exec(`UPDATE river_job SET state='running',attempted_at=now() WHERE id IN ($1,$2)`, oldParse.Job.ID, oldTime.Job.ID)
	repair.Queue = q
	for i := 0; i < 20; i++ {
		more, err := repair.Step(ctx)
		require.NoError(t, err)
		if !more {
			break
		}
		require.Less(t, i, 19)
	}
	blocked, err = store.SartharionHistoryScoringBlocked(ctx, fresh.instanceID)
	require.NoError(t, err)
	require.False(t, blocked)
	for _, kind := range []string{parseargs.KindComputeParseScores, parseargs.KindComputeTimeParseScores} {
		var jobs int
		require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM river_job WHERE kind=$1 AND args->>'instance_id'=$2`, kind, fixtures[0].instanceID.String()).Scan(&jobs))
		require.Equal(t, 2, jobs)
	}
	var before int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM river_job`).Scan(&before))
	more, err := repair.Step(ctx)
	require.NoError(t, err)
	require.False(t, more)
	var after int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM river_job`).Scan(&after))
	require.Equal(t, before, after, "completed repair is idempotent")
	for _, f := range fixtures {
		receipts, err := store.GetParseScoreReceiptForInstance(ctx, f.instanceID)
		require.NoError(t, err)
		require.Empty(t, receipts)
		results, err := store.GetParseScoreResultsForInstance(ctx, f.instanceID)
		require.NoError(t, err)
		require.Empty(t, results)
		require.NoError(t, scoreWorker.Work(ctx, &river.Job[parseargs.ArgsComputeParseScores]{Args: parseargs.ArgsComputeParseScores{InstanceID: f.instanceID}}))
	}
	_, err = servicerankings.RefreshRankingRuns(ctx, store, []uuid.UUID{old.instanceID})
	require.NoError(t, err)
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM leaderboard_player_observations WHERE tenant_id=$1 AND encounter_name='Sartharion (1 Drake)'`, tenant).Scan(&observations))
	require.Zero(t, observations)
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM leaderboard_variant_player_observations WHERE tenant_id=$1 AND encounter_name='Sartharion' AND encounter_variant='drakes_1'`, tenant).Scan(&observations))
	require.Positive(t, observations)
	var exact int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM parse_variant_memberships WHERE encounter_name='Sartharion'`).Scan(&exact))
	require.Equal(t, 8, exact)
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM parse_variant_results WHERE encounter_name='Sartharion'`).Scan(&exact))
	require.Positive(t, exact)
	receipts, err = store.GetParseScoreReceiptForInstance(ctx, unrelated.instanceID)
	require.NoError(t, err)
	require.NotEmpty(t, receipts)
	var summary int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM river_job WHERE kind='refresh-rankings-summary-tenant' AND args->>'tenant_id'=$1 AND args->>'force'='true'`, uuid.Nil.String()).Scan(&summary))
	require.Equal(t, 1, summary)
}

func TestSartharionHistoryRegisteredQueueConsumesMigrationJob(t *testing.T) {
	t.Parallel()
	ctx := servicetenant.AdminBypass(testutil.Context(t, testutil.WaitLong))
	pool, _ := dbtestutil.NewPGXPool(t)
	store := database.New(pool)
	q, err := riverqueue.New(ctx, riverqueue.Options{Pool: pool, Logger: slog.Default()})
	require.NoError(t, err)
	worker := &servicerankings.WorkerRepairSartharionHistory{Store: store, Queue: q}
	riverqueue.AddWorker(q, worker)
	riverqueue.AddWorker(q, &servicerankings.WorkerRefreshRankingsSummaryTenant{Store: store, Logger: slog.Default()})
	q.AddQueue(riverqueue.QueueRankings, river.QueueConfig{MaxWorkers: 1})
	// Simulate an existing deployment's migration enqueue, not a manual API call.
	_, err = pool.Exec(ctx, `INSERT INTO river_job(kind,args,queue,priority,max_attempts) VALUES('repair-sartharion-history','{}','rankings',2,25)`)
	require.NoError(t, err)
	require.NoError(t, q.Start(ctx))
	t.Cleanup(func() { _ = q.Stop(context.Background()) })
	require.Eventually(t, func() bool {
		var done bool
		err := pool.QueryRow(ctx, `SELECT summaries_enqueued FROM sartharion_history_state WHERE singleton`).Scan(&done)
		return err == nil && done
	}, 10*time.Second, 20*time.Millisecond)
}
