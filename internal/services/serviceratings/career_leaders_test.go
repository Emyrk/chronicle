package serviceratings

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/testutil"
)

type careerNamesStore struct {
	database.Store
	rows []database.ListLeaderboardCareerPlayerNamesRow
}

func (s careerNamesStore) ListLeaderboardCareerPlayerNames(_ context.Context, _ database.ListLeaderboardCareerPlayerNamesParams) ([]database.ListLeaderboardCareerPlayerNamesRow, error) {
	return s.rows, nil
}

func TestCareerBoardNamesGuildIdentity(t *testing.T) {
	t.Parallel()
	realm := uuid.New()
	guild := uuid.NewString()
	store := careerNamesStore{rows: []database.ListLeaderboardCareerPlayerNamesRow{
		{RealmID: realm, SubjectID: "player", PlayerName: "Aeloria", GuildName: "Moonlit Vanguard", GuildID: guild},
		{RealmID: realm, SubjectID: "unguilded", PlayerName: "Unguilded"},
	}}
	names, err := CareerBoardNames(testutil.Context(t, testutil.WaitShort), store, false, []CareerBoardEntry{
		{RealmID: realm, SubjectID: "player"},
		{RealmID: realm, SubjectID: "unguilded"},
	})
	require.NoError(t, err)
	require.Equal(t, guild, names[CareerSubjectKey{Realm: realm, ID: "player"}].GuildID)
	require.Equal(t, "Moonlit Vanguard", names[CareerSubjectKey{Realm: realm, ID: "player"}].GuildName)
	require.Empty(t, names[CareerSubjectKey{Realm: realm, ID: "unguilded"}].GuildID)
}
