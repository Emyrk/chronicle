package database_test

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestPlayerCounterLeadersFollowListedRepresentative(t *testing.T) {
	t.Parallel()
	pool, store, realm := setupParsesTest(t)
	ctx := testutil.Context(t, testutil.WaitMedium)
	tenant, err := store.InsertTenant(ctx, database.InsertTenantParams{ID: uuid.New(), Name: "Player counters", AvailableFormats: []string{}})
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `UPDATE wow_servers SET tenant_id=$1 WHERE id=(SELECT server_id FROM wow_server_realms WHERE id=$2)`, tenant.ID, realm)
	require.NoError(t, err)
	anchor, duplicate := uuid.New(), uuid.New()
	start := time.Date(2027, 1, 2, 0, 0, 0, 0, time.UTC)
	insertRankingRunSource(t, pool, store, realm, anchor, start, "Lucifron")
	insertRankingRunSource(t, pool, store, realm, duplicate, start.Add(time.Second), "Lucifron", "Magmadar")
	ids := []uuid.UUID{anchor, duplicate}
	require.NoError(t, store.SetDuplicateGroupIDs(ctx, database.SetDuplicateGroupIDsParams{DuplicateGroupID: uuid.NullUUID{UUID: anchor, Valid: true}, Ids: ids}))
	// A run crossing midnight still started on January 1 and must not count.
	old := uuid.New()
	insertRankingRunSource(t, pool, store, realm, old, start.Add(-time.Second), "Lucifron")
	oldSources, err := store.RankingRunSources(ctx, []uuid.UUID{old})
	require.NoError(t, err)
	require.Len(t, oldSources, 1)
	upsertRankingRunSource(t, store, oldSources[0])
	for id, count := range map[uuid.UUID]int32{anchor: 20, duplicate: 3, old: 50} {
		require.NoError(t, store.InsertInstancePlayerCounter(ctx, database.InsertInstancePlayerCounterParams{InstanceID: id, PlayerGuid: "P", StatKey: "critters_killed", Value: count}))
	}
	refresh := func() {
		t.Helper()
		sources, err := store.RankingRunSources(ctx, ids)
		require.NoError(t, err)
		require.Len(t, sources, 1)
		upsertRankingRunSource(t, store, sources[0])
	}
	leaders := func(tenantID uuid.UUID, filter uuid.NullUUID) []database.ListPlayerCounterLeadersRow {
		t.Helper()
		rows, err := store.ListPlayerCounterLeaders(ctx, database.ListPlayerCounterLeadersParams{TenantID: tenantID, RealmID: filter, StatKey: "critters_killed"})
		require.NoError(t, err)
		return rows
	}
	refresh()
	rows := leaders(tenant.ID, uuid.NullUUID{})
	require.Len(t, rows, 1)
	require.Equal(t, int64(3), rows[0].Value)
	require.Empty(t, leaders(uuid.New(), uuid.NullUUID{}))
	require.Empty(t, leaders(tenant.ID, uuid.NullUUID{UUID: uuid.New(), Valid: true}))
	_, err = pool.Exec(ctx, `UPDATE wow_log_groups SET unlisted=true WHERE id=(SELECT log_group_id FROM log_instances WHERE id=$1)`, duplicate)
	require.NoError(t, err)
	require.Empty(t, leaders(tenant.ID, uuid.NullUUID{}))
	refresh()
	rows = leaders(tenant.ID, uuid.NullUUID{UUID: realm, Valid: true})
	require.Len(t, rows, 1)
	require.Equal(t, int64(20), rows[0].Value)
}
