package database_test

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func TestListRecentInstanceGroupsPagesRunsAndRanksRepresentative(t *testing.T) {
	t.Parallel()

	_, store, realmID := setupParsesTest(t)
	ctx := testutil.Context(t, testutil.WaitMedium)

	userID := uuid.New()
	_, err := store.InsertUser(ctx, database.InsertUserParams{
		ID:       userID,
		Username: "recent-user",
	})
	require.NoError(t, err)

	insertInstance := func(name string, uploadedAt time.Time, bossEncounters, trashEncounters int) uuid.UUID {
		t.Helper()

		logGroupID := uuid.New()
		_, err := store.InsertWoWLogGroup(ctx, database.InsertWoWLogGroupParams{
			ID:        logGroupID,
			Owner:     userID,
			LogType:   database.LogTypeV1,
			CreatedAt: database.Timestamptz(uploadedAt),
			UpdatedAt: database.Timestamptz(uploadedAt),
		})
		require.NoError(t, err)
		require.NoError(t, store.InsertParsedLogGroup(ctx, logGroupID))

		instanceID := uuid.New()
		_, err = store.InsertInstance(ctx, database.InsertInstanceParams{
			ID:           instanceID,
			RealmID:      realmID,
			LogGroupID:   logGroupID,
			Name:         name,
			HashedSlug:   pgtype.Text{String: instanceID.String(), Valid: true},
			Capabilities: []string{},
		})
		require.NoError(t, err)

		encounterIndex := 0
		insertEncounter := func(boss bool) {
			t.Helper()
			startTime := uploadedAt.Add(time.Duration(encounterIndex) * time.Minute)
			encounterIndex++
			_, err := store.InsertEncounter(ctx, database.InsertEncounterParams{
				ID:         uuid.New(),
				InstanceID: instanceID,
				Name:       "Encounter",
				KillType:   database.KillTypeClean,
				Remaining:  guid.GUIDs{},
				Boss:       boss,
				StartTime:  database.Timestamptz(startTime),
				EndTime:    database.Timestamptz(startTime.Add(30 * time.Second)),
			})
			require.NoError(t, err)
		}
		for range bossEncounters {
			insertEncounter(true)
		}
		for range trashEncounters {
			insertEncounter(false)
		}

		return instanceID
	}

	baseTime := time.Date(2026, 9, 1, 18, 0, 0, 0, time.UTC)

	groupAnchorID := insertInstance("Molten Core", baseTime.Add(2*time.Hour), 1, 5)
	mostBossesID := insertInstance("Molten Core", baseTime.Add(2*time.Hour), 2, 0)
	representativeID := insertInstance("Molten Core", baseTime.Add(2*time.Hour), 2, 1)
	require.NoError(t, store.SetDuplicateGroupIDs(ctx, database.SetDuplicateGroupIDsParams{
		DuplicateGroupID: uuid.NullUUID{UUID: groupAnchorID, Valid: true},
		Ids:              []uuid.UUID{groupAnchorID, mostBossesID, representativeID},
	}))

	secondRunID := insertInstance("Blackwing Lair", baseTime.Add(time.Hour), 1, 0)
	_ = insertInstance("Zul'Gurub", baseTime, 1, 0)

	params := database.ListRecentInstanceGroupsParams{
		StartTime:  database.Timestamptz(baseTime.Add(-time.Hour)),
		EndTime:    database.Timestamptz(baseTime.Add(4 * time.Hour)),
		LimitCount: 1,
	}

	rows, err := store.ListRecentInstanceGroups(ctx, params)
	require.NoError(t, err)
	require.Len(t, rows, 3, "the run limit should still return every duplicate upload")
	require.Equal(t, representativeID, rows[0].ID, "most bosses, then most encounters, selects the representative")
	require.ElementsMatch(t, []uuid.UUID{groupAnchorID, mostBossesID, representativeID}, []uuid.UUID{
		rows[0].ID,
		rows[1].ID,
		rows[2].ID,
	})

	params.OffsetCount = 1
	rows, err = store.ListRecentInstanceGroups(ctx, params)
	require.NoError(t, err)
	require.Len(t, rows, 1, "offset should skip one logical run, not one upload")
	require.Equal(t, secondRunID, rows[0].ID)
}

func TestListRecentInstanceGroupsFiltersToRunsWithPositions(t *testing.T) {
	t.Parallel()

	_, store, realmID := setupParsesTest(t)
	ctx := testutil.Context(t, testutil.WaitMedium)

	userID := uuid.New()
	_, err := store.InsertUser(ctx, database.InsertUserParams{ID: userID, Username: "recent-positions-user"})
	require.NoError(t, err)

	baseTime := time.Date(2026, 9, 1, 18, 0, 0, 0, time.UTC)
	insertInstance := func(name string, uploadedAt time.Time, capabilities []string) uuid.UUID {
		t.Helper()
		logGroupID := uuid.New()
		_, err := store.InsertWoWLogGroup(ctx, database.InsertWoWLogGroupParams{
			ID:        logGroupID,
			Owner:     userID,
			LogType:   database.LogTypeV1,
			CreatedAt: database.Timestamptz(uploadedAt),
			UpdatedAt: database.Timestamptz(uploadedAt),
		})
		require.NoError(t, err)
		require.NoError(t, store.InsertParsedLogGroup(ctx, logGroupID))
		instanceID := uuid.New()
		_, err = store.InsertInstance(ctx, database.InsertInstanceParams{
			ID:           instanceID,
			RealmID:      realmID,
			LogGroupID:   logGroupID,
			Name:         name,
			HashedSlug:   pgtype.Text{String: instanceID.String(), Valid: true},
			Capabilities: capabilities,
		})
		require.NoError(t, err)
		return instanceID
	}

	withPositionsID := insertInstance("Wailing Caverns", baseTime, []string{"unit-resources", "unit-position"})
	_ = insertInstance("Molten Core", baseTime.Add(time.Hour), []string{"interrupt"})

	params := database.ListRecentInstanceGroupsParams{
		StartTime: database.Timestamptz(baseTime.Add(-time.Hour)),
		EndTime:   database.Timestamptz(baseTime.Add(4 * time.Hour)),
	}
	rows, err := store.ListRecentInstanceGroups(ctx, params)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.False(t, rows[0].HasPositions, "newest run first, recorded without positions")
	require.True(t, rows[1].HasPositions)

	params.HasPositions = true
	rows, err = store.ListRecentInstanceGroups(ctx, params)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, withPositionsID, rows[0].ID)
	require.True(t, rows[0].HasPositions)
}

func TestListRecentInstanceGroupsPreferReplayOrdersReplaysThenVideos(t *testing.T) {
	t.Parallel()

	_, store, realmID := setupParsesTest(t)
	ctx := testutil.Context(t, testutil.WaitMedium)

	userID := uuid.New()
	_, err := store.InsertUser(ctx, database.InsertUserParams{ID: userID, Username: "recent-prefer-user"})
	require.NoError(t, err)

	baseTime := time.Date(2026, 9, 1, 18, 0, 0, 0, time.UTC)
	insertInstance := func(name string, uploadedAt time.Time, capabilities []string, video bool) uuid.UUID {
		t.Helper()
		logGroupID := uuid.New()
		_, err := store.InsertWoWLogGroup(ctx, database.InsertWoWLogGroupParams{
			ID:        logGroupID,
			Owner:     userID,
			LogType:   database.LogTypeV1,
			CreatedAt: database.Timestamptz(uploadedAt),
			UpdatedAt: database.Timestamptz(uploadedAt),
		})
		require.NoError(t, err)
		require.NoError(t, store.InsertParsedLogGroup(ctx, logGroupID))
		instanceID := uuid.New()
		_, err = store.InsertInstance(ctx, database.InsertInstanceParams{
			ID:           instanceID,
			RealmID:      realmID,
			LogGroupID:   logGroupID,
			Name:         name,
			HashedSlug:   pgtype.Text{String: instanceID.String(), Valid: true},
			Capabilities: capabilities,
		})
		require.NoError(t, err)
		if video {
			require.NoError(t, store.InsertStampedYoutubeVideo(ctx, database.InsertStampedYoutubeVideoParams{
				LogInstanceID: uuid.NullUUID{UUID: instanceID, Valid: true},
				InstanceSlug:  pgtype.Text{String: instanceID.String(), Valid: true},
				CreatedAt:     database.Timestamptz(uploadedAt),
				ExportedAt:    database.Timestamptz(uploadedAt),
				VideoUrl:      "https://www.youtube.com/watch?v=" + name,
				Payload:       []database.VideoTimestamp{},
			}))
		}
		return instanceID
	}

	positions := []string{"unit-position"}
	// Inserted oldest to newest; the plain runs are the newest uploads.
	oldReplayID := insertInstance("old-replay", baseTime, positions, false)
	oldVideoID := insertInstance("old-video", baseTime.Add(1*time.Minute), []string{}, true)
	newReplayID := insertInstance("new-replay", baseTime.Add(2*time.Minute), positions, true)
	newVideoID := insertInstance("new-video", baseTime.Add(3*time.Minute), []string{}, true)
	oldOtherID := insertInstance("old-other", baseTime.Add(4*time.Minute), []string{}, false)
	newOtherID := insertInstance("new-other", baseTime.Add(5*time.Minute), []string{}, false)

	params := database.ListRecentInstanceGroupsParams{
		StartTime: database.Timestamptz(baseTime.Add(-time.Hour)),
		EndTime:   database.Timestamptz(baseTime.Add(time.Hour)),
	}
	ids := func(rows []database.ListRecentInstanceGroupsRow) []uuid.UUID {
		out := make([]uuid.UUID, 0, len(rows))
		for _, row := range rows {
			out = append(out, row.ID)
		}
		return out
	}

	rows, err := store.ListRecentInstanceGroups(ctx, params)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{newOtherID, oldOtherID, newVideoID, newReplayID, oldVideoID, oldReplayID}, ids(rows),
		"without prefer_replay the order is newest first")

	params.PreferReplay = true
	want := []uuid.UUID{newReplayID, oldReplayID, newVideoID, oldVideoID, newOtherID, oldOtherID}
	rows, err = store.ListRecentInstanceGroups(ctx, params)
	require.NoError(t, err)
	require.Equal(t, want, ids(rows), "replays, then videos, then the rest, each newest first")

	params.LimitCount = 2
	var paged []uuid.UUID
	for offset := int32(0); offset < int32(len(want)); offset += params.LimitCount {
		params.OffsetCount = offset
		rows, err = store.ListRecentInstanceGroups(ctx, params)
		require.NoError(t, err)
		paged = append(paged, ids(rows)...)
	}
	require.Equal(t, want, paged, "paging walks the same preferred order without gaps or repeats")
}

func TestListTopRaidRunsRanksFullRaidClearsByKillTimeParse(t *testing.T) {
	t.Parallel()

	_, store, realmID := setupParsesTest(t)
	ctx := testutil.Context(t, testutil.WaitMedium)

	userID := uuid.New()
	_, err := store.InsertUser(ctx, database.InsertUserParams{ID: userID, Username: "top-raids-user"})
	require.NoError(t, err)

	const (
		lookbackDays  int16 = 60
		policyVersion int16 = 1
		queryVersion  int16 = 2
	)
	now := time.Now().UTC()

	type run struct {
		name        string
		category    string
		startTime   time.Time
		fullClear   bool
		bossParses  []float64
		bossStatus  string
		duplicateOf uuid.UUID
		guildID     uuid.UUID
	}
	insertRun := func(r run) uuid.UUID {
		t.Helper()

		logGroupID := uuid.New()
		_, err := store.InsertWoWLogGroup(ctx, database.InsertWoWLogGroupParams{
			ID:        logGroupID,
			Owner:     userID,
			LogType:   database.LogTypeV1,
			CreatedAt: database.Timestamptz(r.startTime),
			UpdatedAt: database.Timestamptz(r.startTime),
		})
		require.NoError(t, err)
		require.NoError(t, store.InsertParsedLogGroup(ctx, logGroupID))

		instanceID := uuid.New()
		_, err = store.InsertInstance(ctx, database.InsertInstanceParams{
			ID:           instanceID,
			RealmID:      realmID,
			LogGroupID:   logGroupID,
			Name:         r.name,
			HashedSlug:   pgtype.Text{String: instanceID.String(), Valid: true},
			Capabilities: []string{},
			StartTime:    database.Timestamptz(r.startTime),
			EndTime:      database.Timestamptz(r.startTime.Add(time.Hour)),
			Category:     pgtype.Text{String: r.category, Valid: true},
			GuildID:      uuid.NullUUID{UUID: r.guildID, Valid: r.guildID != uuid.Nil},
		})
		require.NoError(t, err)
		store.InsertInstancePlayers(ctx, []database.InsertInstancePlayersParams{
			{InstanceID: instanceID, UnitGuid: guid.GUID(1), Name: "Tanky", Level: 60, Class: database.WowPlayableClassWARRIOR, Race: database.WowPlayableRaceOrc},
			{InstanceID: instanceID, UnitGuid: guid.GUID(2), Name: "Stabby", Level: 60, Class: database.WowPlayableClassWARRIOR, Race: database.WowPlayableRaceOrc},
			{InstanceID: instanceID, UnitGuid: guid.GUID(3), Name: "Healy", Level: 60, Class: database.WowPlayableClassPRIEST, Race: database.WowPlayableRaceTroll},
		}).Exec(func(_ int, err error) { require.NoError(t, err) })

		runID := instanceID
		if r.duplicateOf != uuid.Nil {
			runID = r.duplicateOf
			require.NoError(t, store.SetDuplicateGroupIDs(ctx, database.SetDuplicateGroupIDsParams{
				DuplicateGroupID: uuid.NullUUID{UUID: runID, Valid: true},
				Ids:              []uuid.UUID{runID, instanceID},
			}))
		}

		if r.fullClear {
			end := r.startTime.Add(time.Hour)
			require.NoError(t, store.InsertInstanceSpeedrun(ctx, database.InsertInstanceSpeedrunParams{
				InstanceID:           instanceID,
				InstanceName:         r.name,
				RealmID:              realmID,
				Qualified:            true,
				StartTime:            database.Timestamptz(r.startTime),
				CompletionTime:       database.Timestamptz(end),
				DurationMs:           time.Hour.Milliseconds(),
				RankedStartTime:      database.Timestamptz(r.startTime),
				RankedCompletionTime: database.Timestamptz(end),
				RankedDurationMs:     pgtype.Int8{Int64: time.Hour.Milliseconds(), Valid: true},
				Proof:                []byte("{}"),
			}))
		}

		score, err := store.InsertTimeParseScore(ctx, database.InsertTimeParseScoreParams{
			InstanceID:    instanceID,
			RunID:         runID,
			LogGroupID:    uuid.NullUUID{UUID: logGroupID, Valid: true},
			RealmID:       realmID,
			Cutoff:        database.Timestamptz(r.startTime),
			WindowStart:   database.Timestamptz(r.startTime.AddDate(0, 0, -int(lookbackDays))),
			LookbackDays:  lookbackDays,
			PolicyVersion: policyVersion,
			QueryVersion:  queryVersion,
		})
		require.NoError(t, err)

		status := r.bossStatus
		if status == "" {
			status = "ok"
		}
		for i, parse := range r.bossParses {
			bossStart := r.startTime.Add(time.Duration(i) * 5 * time.Minute)
			encounter, err := store.InsertEncounter(ctx, database.InsertEncounterParams{
				ID:         uuid.New(),
				InstanceID: instanceID,
				Name:       "Boss",
				KillType:   database.KillTypeClean,
				Remaining:  guid.GUIDs{},
				Boss:       true,
				StartTime:  database.Timestamptz(bossStart),
				EndTime:    database.Timestamptz(bossStart.Add(time.Minute)),
			})
			require.NoError(t, err)
			require.NoError(t, store.InsertTimeParseBossScore(ctx, database.InsertTimeParseBossScoreParams{
				TimeParseScoreID:   score.ID,
				EncounterID:        encounter.ID,
				EncounterName:      "Boss",
				DurationMs:         time.Minute.Milliseconds(),
				ServerPreciseScore: parse,
				ServerDisplayScore: int16(parse),
				ServerStatus:       status,
				RealmStatus:        "ok",
			}))
		}
		return instanceID
	}

	recent := now.Add(-24 * time.Hour)
	guild, err := store.UpsertGuild(ctx, database.UpsertGuildParams{Name: "Salty Dogs", RealmID: realmID, CreatedAt: database.Timestamptz(now)})
	require.NoError(t, err)
	goodID := insertRun(run{name: "Molten Core", category: "raid", startTime: recent, fullClear: true, bossParses: []float64{80, 90}, guildID: guild.ID})
	bestID := insertRun(run{name: "Blackwing Lair", category: "raid", startTime: recent.Add(-time.Hour), fullClear: true, bossParses: []float64{99, 95}})
	// A second upload of the best run scores lower; the run is listed once, by its best upload.
	insertRun(run{name: "Blackwing Lair", category: "raid", startTime: recent, fullClear: true, bossParses: []float64{60}, duplicateOf: bestID})
	// None of these belong on the board.
	insertRun(run{name: "Molten Core", category: "raid", startTime: recent, fullClear: false, bossParses: []float64{100}})
	insertRun(run{name: "Stratholme", category: "dungeon", startTime: recent, fullClear: true, bossParses: []float64{100}})
	insertRun(run{name: "Molten Core", category: "raid", startTime: now.AddDate(0, 0, -20), fullClear: true, bossParses: []float64{100}})
	insertRun(run{name: "Molten Core", category: "raid", startTime: recent, fullClear: true, bossParses: []float64{100}, bossStatus: "sample_too_small"})

	params := database.ListTopRaidRunsParams{
		LookbackDays:  lookbackDays,
		PolicyVersion: policyVersion,
		QueryVersion:  queryVersion,
		StartTime:     database.Timestamptz(now.AddDate(0, 0, -7)),
		LimitCount:    10,
	}
	rows, err := store.ListTopRaidRuns(ctx, params)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.Equal(t, bestID, rows[0].ID)
	require.InDelta(t, 97, rows[0].KillTimeParse, 0.001)
	require.EqualValues(t, 2, rows[0].BossKills)
	require.EqualValues(t, 3, rows[0].PlayerCount)
	require.JSONEq(t, `{"WARRIOR": 2, "PRIEST": 1}`, string(rows[0].ClassCounts))
	require.Equal(t, goodID, rows[1].ID)
	require.InDelta(t, 85, rows[1].KillTimeParse, 0.001)

	params.InstanceNames = []string{"Molten Core"}
	rows, err = store.ListTopRaidRuns(ctx, params)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, goodID, rows[0].ID)
	params.InstanceNames = nil

	// Each sort column, in both directions. The good run is the later, lower-scoring one.
	for _, order := range []struct {
		sortBy    string
		ascending bool
		first     uuid.UUID
	}{
		{sortBy: "parse", ascending: true, first: goodID},
		{sortBy: "date", ascending: false, first: goodID},
		{sortBy: "date", ascending: true, first: bestID},
	} {
		params.SortBy, params.Ascending = order.sortBy, order.ascending
		rows, err = store.ListTopRaidRuns(ctx, params)
		require.NoError(t, err)
		require.Len(t, rows, 2)
		require.Equal(t, order.first, rows[0].ID, "sort %s ascending=%v", order.sortBy, order.ascending)
	}
	params.SortBy, params.Ascending = "", false

	// The guild filter matches any part of the name, ignoring case.
	params.GuildName = "salty"
	rows, err = store.ListTopRaidRuns(ctx, params)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, goodID, rows[0].ID)
	params.GuildName = "nobody"
	rows, err = store.ListTopRaidRuns(ctx, params)
	require.NoError(t, err)
	require.Empty(t, rows)
}
