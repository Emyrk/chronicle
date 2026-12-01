package servicerankings

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Emyrk/chronicle/chronicle/riverqueue"
	"github.com/Emyrk/chronicle/chronicle/riverqueue/parseargs"
	"github.com/Emyrk/chronicle/chronicle/riverqueue/riverconst"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/parsepolicy"
	"github.com/Emyrk/chronicle/internal/services/serviceratings"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/timeparsepolicy"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
)

type ArgsRepairSartharionHistory struct{}

func (ArgsRepairSartharionHistory) Kind() string { return "repair-sartharion-history" }
func (ArgsRepairSartharionHistory) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: riverconst.QueueRankings, Priority: riverconst.PriorityHigh, MaxAttempts: 25}
}

// One durable migration-owned job, one bounded transaction per invocation. No raw
// log access. The group barrier must finish before ANY instance is rescored.
type WorkerRepairSartharionHistory struct {
	river.WorkerDefaults[ArgsRepairSartharionHistory]
	Store database.Store
	Queue *riverqueue.Queues
}

func (w *WorkerRepairSartharionHistory) Work(ctx context.Context, _ *river.Job[ArgsRepairSartharionHistory]) error {
	// Yield between bounded transactions; even a large history never owns one
	// transaction or River invocation for the complete cohort rebuild.
	for range 25 {
		more, err := w.Step(ctx)
		if err != nil {
			return err
		}
		if !more {
			return nil
		}
	}
	return river.JobSnooze(time.Second)
}

func (w *WorkerRepairSartharionHistory) Step(ctx context.Context) (bool, error) {
	ctx = servicetenant.AdminBypass(ctx)
	more := false
	err := w.Store.InTx(ctx, func(tx database.Store) error {
		if err := tx.LockSartharionHistoryRepair(ctx); err != nil {
			return err
		}
		group, err := tx.NextSartharionHistoryGroup(ctx)
		if err == nil {
			if _, err := tx.RefreshParseScoreMembershipsForLogGroup(ctx, database.RefreshParseScoreMembershipsForLogGroupParams{LogGroupID: group, PolicyVersion: parsepolicy.PolicyVersion, QueryVersion: parsepolicy.QueryVersion}); err != nil {
				return err
			}
			if _, err := tx.RefreshTimeParseClearTimeMembershipsForLogGroup(ctx, database.RefreshTimeParseClearTimeMembershipsForLogGroupParams{LogGroupID: group, PolicyVersion: timeparsepolicy.PolicyVersion, QueryVersion: timeparsepolicy.QueryVersion}); err != nil {
				return err
			}
			if _, err := tx.RefreshTimeParseBossKillMembershipsForLogGroup(ctx, database.RefreshTimeParseBossKillMembershipsForLogGroupParams{LogGroupID: group, PolicyVersion: timeparsepolicy.PolicyVersion, QueryVersion: timeparsepolicy.QueryVersion}); err != nil {
				return err
			}
			more = true
			return tx.CompleteSartharionHistoryGroup(ctx, group)
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		raw, ok := database.PGXTx(tx)
		if !ok || raw == nil || w.Queue == nil || w.Queue.Client == nil {
			return fmt.Errorf("sartharion repair requires transactional queue")
		}
		insert := func(args river.JobArgs) error { _, err := w.Queue.InsertTx(ctx, raw, args, nil); return err }
		instance, err := tx.NextSartharionHistoryInstance(ctx)
		if err == nil {
			// Same lock as BOTH compute workers. A previously queued/running compute
			// either finishes before this deletion or observes the durable barrier.
			if err := tx.AcquireParseScoreLock(ctx, instance.InstanceID.String()); err != nil {
				return err
			}
			tenants, err := tx.SartharionHistoryScoreTenants(ctx, instance.InstanceID)
			if err != nil {
				return err
			}
			if err := tx.ClearSartharionHistoryScores(ctx, instance.InstanceID); err != nil {
				return err
			}
			if err := serviceratings.EnqueueSourceRepairTx(ctx, tx, []uuid.UUID{instance.InstanceID, instance.RunID}); err != nil {
				return err
			}
			if err := serviceratings.EnqueueCanonicalRefreshTx(ctx, tx, w.Queue, []uuid.UUID{instance.InstanceID, instance.RunID}); err != nil {
				return err
			}
			for _, tenant := range tenants {
				if err := insert(parseargs.ArgsComputeParseScores{InstanceID: instance.InstanceID, TenantID: tenant, RetryReason: "sartharion-history-402"}); err != nil {
					return err
				}
				if err := insert(parseargs.ArgsComputeTimeParseScores{InstanceID: instance.InstanceID, TenantID: tenant, Force: true, RepairKey: "sartharion-history-402"}); err != nil {
					return err
				}
			}
			more = true
			return tx.CompleteSartharionHistoryInstance(ctx, instance.InstanceID)
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		pending, err := tx.SartharionHistorySummariesPending(ctx)
		if err != nil || !pending {
			return err
		}
		tenants, err := tx.SartharionHistorySummaryTenants(ctx)
		if err != nil {
			return err
		}
		for _, tenant := range tenants {
			if err := insert(ArgsRefreshRankingsSummaryTenant{TenantID: tenant, Force: true}); err != nil {
				return err
			}
		}
		return tx.CompleteSartharionHistorySummaries(ctx)
	}, nil)
	return more, err
}
