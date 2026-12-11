package leaderboardconfig_test

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/leaderboardconfig"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

var foreverHyjalBosses = []string{
	"Bandalar", "Time-Lost Battalion", "Old Gloomlurker", "Kathris the Haunted",
	"Elder Minderel", "Council of Thorns", "The Wild King", "Ancient of Decay",
	"Sylvestris Dusksong", "Gharalis the Abyssal", "Anara Chillwind", "Tracker Stillwind", "Nythus the Dreambound",
}

func TestForeverHyjalConfiguration(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	db, _ := dbtestutil.NewDB(t)
	flavors := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	rows, err := leaderboardconfig.Resolve(ctx, db, flavors, nil)
	require.NoError(t, err)
	var bosses, members []string
	total := 0.0
	for _, r := range rows {
		if r.InstanceName != "Hyjal Summit" {
			continue
		}
		switch r.Kind {
		case "boss":
			bosses = append(bosses, r.EncounterName)
			require.True(t, r.HasPoints)
			require.Equal(t, 1.0, r.Points)
			total += r.Points
		case "member":
			members = append(members, r.EncounterName)
			require.Equal(t, "default", r.SetKey)
			require.EqualValues(t, len(members), r.Position)
		case "variant":
			t.Fatal("no invented difficulty cohort")
		}
	}
	require.ElementsMatch(t, foreverHyjalBosses, bosses)
	require.Equal(t, foreverHyjalBosses, members)
	require.Equal(t, 13.0, total)
	pool, err := leaderboardconfig.ResolveCareer(ctx, db, uuid.New(), flavors, nil)
	require.NoError(t, err)
	v := careerVariant(t, pool, "Hyjal Summit", "", 0)
	require.Equal(t, 1.5, *v.Weight)
	require.True(t, v.IncludeAverage)
	require.True(t, v.IncludeRenown)
	require.False(t, v.Active)
	require.ElementsMatch(t, foreverHyjalBosses, v.AverageBosses)
	require.Len(t, v.RenownBosses, 13)
	for _, f := range []database.WoWFlavor{{database.FlavorVanilla}, {database.FlavorWoWForever}, {database.FlavorVanilla, database.FlavorNightmareOfUrsol}, {database.FlavorWrath}} {
		rows, err := leaderboardconfig.Resolve(ctx, db, f, nil)
		require.NoError(t, err)
		for _, r := range rows {
			require.NotEqual(t, "Hyjal Summit", r.InstanceName)
		}
		pool, err := leaderboardconfig.ResolveCareer(ctx, db, uuid.New(), f, nil)
		require.NoError(t, err)
		for _, v := range pool.Variants {
			require.NotEqual(t, "Hyjal Summit", v.Instance)
		}
	}
	tbc, err := leaderboardconfig.Resolve(ctx, db, database.WoWFlavor{database.FlavorTBC}, nil)
	require.NoError(t, err)
	var tbcBosses, tbcMembers []string
	for _, r := range tbc {
		if r.InstanceName != "Hyjal Summit" {
			continue
		}
		if r.Kind == "boss" {
			tbcBosses = append(tbcBosses, r.EncounterName)
			points := 3.0
			if r.EncounterName == "Archimonde" {
				points = 7
			}
			require.Equal(t, points, r.Points)
		}
		if r.Kind == "member" {
			tbcMembers = append(tbcMembers, r.EncounterName)
		}
	}
	require.ElementsMatch(t, []string{"Rage Winterchill", "Anetheron", "Kaz'rogal", "Azgalor", "Archimonde"}, tbcBosses)
	require.Equal(t, []string{"Rage Winterchill", "Anetheron", "Kaz'rogal", "Azgalor", "Archimonde"}, tbcMembers)
}

func TestCareerFlavorScopedUpsertAndAmbiguity(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	db, _ := dbtestutil.NewDB(t)
	before, err := db.ListLeaderboardCareerVariants(ctx, []string{"vanilla"})
	require.NoError(t, err)
	config := database.UpsertLeaderboardCareerVariantParams{InstanceName: "Molten Core", RequiredFlavors: []string{"vanilla", "wow-forever"}, IncludeAverage: true, IncludeRenown: true, Weight: pgtype.Float8{Float64: 1.5, Valid: true}}
	require.NoError(t, db.UpsertLeaderboardCareerVariant(ctx, config))
	after, err := db.ListLeaderboardCareerVariants(ctx, []string{"vanilla"})
	require.NoError(t, err)
	require.Equal(t, before, after, "upsert must not replace another flavor's policy")
	config.Weight.Float64 = 2
	require.NoError(t, db.UpsertLeaderboardCareerVariant(ctx, config))
	policies, err := db.ListLeaderboardCareerVariants(ctx, []string{"vanilla", "wow-forever"})
	require.NoError(t, err)
	count := 0
	for _, p := range policies {
		if p.InstanceName == "Molten Core" {
			count++
			if len(p.RequiredFlavors) == 2 {
				require.Equal(t, 2.0, p.Weight.Float64)
			}
		}
	}
	require.Equal(t, 2, count)
	pool, err := leaderboardconfig.ResolveCareer(ctx, db, uuid.New(), database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}, nil)
	require.ErrorContains(t, err, "ambiguous career configuration")
	require.Empty(t, pool.Variants, "never return a partial or double-counted pool")
}

func TestForeverHyjalMigrationRoundTrip(t *testing.T) {
	t.Parallel()
	ctx := testutil.Context(t, testutil.WaitLong)
	pg, _ := dbtestutil.NewPGXPool(t)
	db := database.New(pg)
	flavors := []database.WoWFlavor{{database.FlavorTBC}, {database.FlavorVanilla, database.FlavorWoWForever}}
	before := make([][]database.ResolveLeaderboardConfigurationRow, len(flavors))
	careerBefore := make([][]database.LeaderboardCareerVariant, len(flavors))
	for i, f := range flavors {
		var err error
		before[i], err = leaderboardconfig.Resolve(ctx, db, f, nil)
		require.NoError(t, err)
		careerBefore[i], err = db.ListLeaderboardCareerVariants(ctx, f.Strings())
		require.NoError(t, err)
	}
	for _, direction := range []string{"down", "up"} {
		err := executeForeverHyjalMigration(t, ctx, pg, direction)
		require.NoError(t, err)
		for i, f := range flavors {
			rows, err := leaderboardconfig.Resolve(ctx, db, f, nil)
			require.NoError(t, err)
			careers, err := db.ListLeaderboardCareerVariants(ctx, f.Strings())
			require.NoError(t, err)
			if direction == "up" || i == 0 {
				require.Equal(t, before[i], rows)
				require.Equal(t, careerBefore[i], careers)
			} else {
				for _, r := range rows {
					require.NotEqual(t, "Hyjal Summit", r.InstanceName)
				}
				for _, c := range careers {
					require.NotEqual(t, "Hyjal Summit", c.InstanceName)
				}
			}
		}
	}
}

func foreverHyjalMigration(t *testing.T, direction string) string {
	t.Helper()
	data, err := os.ReadFile("../../database/migrations/000405_forever_hyjal_ratings." + direction + ".sql")
	require.NoError(t, err)
	return strings.ReplaceAll(strings.ReplaceAll(string(data), "BEGIN;", ""), "COMMIT;", "")
}

func TestForeverHyjalRollbackPreservesEdits(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct{ name, sql string }{
		{"award", "UPDATE leaderboard_boss_renown SET points=9 WHERE layer_key='wow-forever' AND instance_name='Hyjal Summit' AND encounter_name='Bandalar'"},
		{"weight", "UPDATE leaderboard_career_variants SET weight=9 WHERE instance_name='Hyjal Summit' AND required_flavors=ARRAY['vanilla','wow-forever']"},
		{"flags", "UPDATE leaderboard_career_variants SET include_average=false WHERE instance_name='Hyjal Summit' AND required_flavors=ARRAY['vanilla','wow-forever']"},
		{"flavors", "UPDATE leaderboard_career_variants SET required_flavors=ARRAY['wow-forever'] WHERE instance_name='Hyjal Summit' AND required_flavors=ARRAY['vanilla','wow-forever']"},
		{"additional_policy", "INSERT INTO leaderboard_career_variants (instance_name, difficulty_name, max_players, required_flavors, include_average, include_renown, weight) VALUES ('Molten Core', '', 0, ARRAY['vanilla','wow-forever'], true, true, 2)"},
		{"membership", "UPDATE leaderboard_member_overrides SET position=99 WHERE layer_key='wow-forever' AND instance_name='Hyjal Summit' AND encounter_name='Bandalar'"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			ctx := testutil.Context(t, testutil.WaitLong)
			pg, _ := dbtestutil.NewPGXPool(t)
			_, err := pg.Exec(ctx, tc.sql)
			require.NoError(t, err)
			// Snapshot every career policy, including an edited flavor no longer applicable to Forever.
			var before, after string
			snapshot := `SELECT jsonb_build_object('career',(SELECT jsonb_agg(to_jsonb(c) ORDER BY instance_name,difficulty_name,max_players,required_flavors) FROM leaderboard_career_variants c),'awards',(SELECT jsonb_agg(to_jsonb(r) ORDER BY layer_key,instance_name,encounter_name) FROM leaderboard_boss_renown r),'members',(SELECT jsonb_agg(to_jsonb(m) ORDER BY layer_key,instance_name,set_key,encounter_name) FROM leaderboard_member_overrides m))::text`
			require.NoError(t, pg.QueryRow(ctx, snapshot).Scan(&before))
			err = executeForeverHyjalMigration(t, ctx, pg, "down")
			require.Error(t, err)
			require.NoError(t, pg.QueryRow(ctx, snapshot).Scan(&after))
			require.Equal(t, before, after)
		})
	}
}

// DDL runs as the original owner in this isolated test database only. The local
// role change and migration are atomic, including failures restoring the old PK.
func executeForeverHyjalMigration(t *testing.T, ctx context.Context, pool *pgxpool.Pool, direction string) error {
	t.Helper()
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, "SET LOCAL ROLE NONE"); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, foreverHyjalMigration(t, direction)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Earlier migration tests must remove the later dependent seed first. Retain the
// current schema so current generated upsert queries remain usable in fixtures.
func removeForeverHyjalSeeds(t *testing.T, ctx context.Context, pool *pgxpool.Pool) {
	t.Helper()
	sql := strings.Split(foreverHyjalMigration(t, "down"), "ALTER TABLE")[0]
	_, err := pool.Exec(ctx, sql)
	require.NoError(t, err)
}
