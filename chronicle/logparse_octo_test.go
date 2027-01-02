package chronicle

import (
	"testing"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func TestOctoUploadRealm(t *testing.T) {
	t.Parallel()
	db, _ := dbtestutil.NewDB(t)
	ctx := t.Context()
	newTenant := func(slug string) uuid.UUID {
		t.Helper()
		tenant, err := db.InsertTenant(ctx, database.InsertTenantParams{ID: uuid.New(), Slug: pgtype.Text{String: slug, Valid: true}, Name: slug, IncludeInAll: true, AvailableFormats: []string{"v22-cleu"}})
		require.NoError(t, err)
		return tenant.ID
	}
	octo := newTenant("octo")
	forever := newTenant("forever")
	server, err := db.InsertWoWServer(ctx, database.InsertWoWServerParams{ID: uuid.New(), Name: "Octo"})
	require.NoError(t, err)
	require.NoError(t, db.SetServerTenant(ctx, database.SetServerTenantParams{ID: server.ID, TenantID: uuid.NullUUID{UUID: octo, Valid: true}}))
	realm, err := db.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{ID: uuid.New(), ServerID: server.ID, Name: "N'Zoth"})
	require.NoError(t, err)
	data := []byte(`12/1/2026 12:00:01.000-8  SPELL_CAST_SUCCESS,Player-4021-00000001,"Tester--Normal-US",0x518,0,0000000000000000,nil,0,0,686,"Shadow Bolt",0x20`)
	_, err = octoUploadRealm(ctx, db, octo, data)
	require.ErrorContains(t, err, "no OctoWoW realm")
	update := database.UpdateWoWServerRealmParams{ID: realm.ID, Name: realm.Name, V22RealmID: pgtype.Int4{Int32: 4021, Valid: true}}
	_, err = db.UpdateWoWServerRealm(ctx, update)
	require.NoError(t, err)
	for _, tenant := range []uuid.UUID{uuid.Nil, forever} {
		got, err := octoUploadRealm(ctx, db, tenant, data)
		require.NoError(t, err)
		require.Nil(t, got)
		require.Equal(t, "Normal-US", scanRealmName(database.LogFormatV22Cleu, database.WoWFlavor{database.FlavorWoWForever}, data))
	}
	got, err := octoUploadRealm(ctx, db, octo, data)
	require.NoError(t, err)
	require.Equal(t, realm.ID, got.ID)
	_, err = octoUploadRealm(ctx, db, octo, append(data, []byte("\n12/1/2026 12:00:02.000-8  EVENT,Player-4022-00000001")...))
	require.ErrorContains(t, err, "multiple player realms")
	_, err = db.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{ID: uuid.New(), ServerID: server.ID, Name: "Duplicate", V22RealmID: update.V22RealmID})
	require.True(t, database.IsUniqueViolation(err))
	update.V22RealmID = pgtype.Int4{}
	_, err = db.UpdateWoWServerRealm(ctx, update)
	require.NoError(t, err)
	_, err = octoUploadRealm(ctx, db, octo, data)
	require.ErrorContains(t, err, "no OctoWoW realm")
}
