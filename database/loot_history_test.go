package database_test

import (
	"fmt"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func TestCharacterLootHistory(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	db, _ := dbtestutil.NewDB(t)
	server, err := db.InsertWoWServer(ctx, database.InsertWoWServerParams{ID: uuid.New(), Name: "loot"})
	require.NoError(t, err)
	realm, err := db.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{ID: uuid.New(), ServerID: server.ID, Name: "loot"})
	require.NoError(t, err)
	user, err := db.InsertUser(ctx, database.InsertUserParams{ID: uuid.New(), Username: "loot"})
	require.NoError(t, err)
	at := time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)
	instance := func(private bool) uuid.UUID {
		t.Helper()
		group, err := db.InsertWoWLogGroup(ctx, database.InsertWoWLogGroupParams{ID: uuid.New(), Owner: user.ID, LogType: database.LogTypeV1, Unlisted: private, CreatedAt: database.Timestamptz(at), UpdatedAt: database.Timestamptz(at)})
		require.NoError(t, err)
		require.NoError(t, db.InsertParsedLogGroup(ctx, group.ID))
		id := uuid.New()
		_, err = db.InsertInstance(ctx, database.InsertInstanceParams{ID: id, RealmID: realm.ID, LogGroupID: group.ID, Name: "Raid", HashedSlug: pgtype.Text{String: id.String(), Valid: true}, Capabilities: []string{}})
		require.NoError(t, err)
		return id
	}
	first, duplicate, later, private := instance(false), instance(false), instance(false), instance(true)
	require.NoError(t, db.SetDuplicateGroupIDs(ctx, database.SetDuplicateGroupIDsParams{DuplicateGroupID: uuid.NullUUID{UUID: first, Valid: true}, Ids: []uuid.UUID{first, duplicate, private}}))
	loot := func(inst uuid.UUID, realmID uuid.UUID, player int64, item, quantity, suffix int32, minute int) {
		t.Helper()
		ts := database.Timestamptz(at.Add(time.Duration(minute) * time.Minute))
		batch := db.InsertInstanceLoot(ctx, []database.InsertInstanceLootParams{{InstanceID: inst, RealmID: realmID, SourceGuid: player, SourceTs: ts, ReceivedGuid: player, ReceivedTs: ts, ItemID: item, ItemName: fmt.Sprint(item), Quantity: quantity, LootSuffix: suffix}})
		batch.Exec(func(_ int, err error) { require.NoError(t, err) })
		require.NoError(t, batch.Close())
	}
	// Two genuine drops survive, duplicate uploads do not, and suffixes group by item.
	loot(first, realm.ID, 42, 900001, 2, 1, 10)
	loot(first, realm.ID, 42, 900001, 3, 2, 20)
	loot(duplicate, realm.ID, 42, 900001, 2, 1, 11)
	loot(duplicate, realm.ID, 42, 900001, 3, 2, 21)
	loot(later, realm.ID, 42, 900001, 4, 3, 30)
	// A private upload cannot replace the earliest public link or add quantity/items.
	loot(private, realm.ID, 42, 900001, 100, 1, 1)
	loot(private, realm.ID, 42, 999999, 1, 0, 2)
	loot(later, realm.ID, 43, 999998, 1, 0, 3)
	loot(later, uuid.New(), 42, 999997, 1, 0, 4)
	// Unknown quality items and more than the recent endpoint's 200-item cap survive.
	for i := int32(0); i < 205; i++ {
		loot(later, realm.ID, 42, 910000+i, 1, 0, 40+int(i))
	}
	rows, err := db.GetCharacterLootHistory(ctx, database.GetCharacterLootHistoryParams{RealmID: realm.ID, ReceivedGuid: 42, DatasetID: uuid.New()})
	require.NoError(t, err)
	require.Len(t, rows, 206)
	row := rows[len(rows)-1]
	require.Equal(t, int32(900001), row.ItemID)
	require.Equal(t, int32(9), row.Quantity)
	require.Equal(t, first, row.InstanceID)
	require.Equal(t, first.String(), row.InstanceSlug.String)
	require.True(t, row.ReceivedTs.Time.Equal(at.Add(10*time.Minute)))
	require.Equal(t, int32(0), row.Quality)
	empty, err := db.GetCharacterLootHistory(ctx, database.GetCharacterLootHistoryParams{RealmID: realm.ID, ReceivedGuid: 999, DatasetID: uuid.New()})
	require.NoError(t, err)
	require.Empty(t, empty)
}
