package api

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/api/chronicleproto"
	"github.com/Emyrk/chronicle/api/chronicleproto/types2proto"
	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounterevents"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/dbtestutil"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/testutil"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// The WoW Forever home page toggle: on by default (the migration's default), and the admin
// PUT flips it, reflected in the site config GET the frontend reads.
func TestForeverLandingToggle(t *testing.T) {
	t.Parallel()

	store, _ := dbtestutil.NewDB(t)
	ctx := testutil.Context(t, testutil.WaitShort)

	zed := authz.NewDatabaseOnly(testutil.Logger(t), store)
	handlerAPI := &API{AppContext: ctx, Opts: &Options{Zed: zed, Logger: testutil.Logger(t)}}
	router := chi.NewRouter()
	router.Get("/site-config", handlerAPI.AdminGetSiteConfig)
	router.Put("/site-config", handlerAPI.AdminUpdateSiteConfig)

	get := func() chroniclesdk.SiteConfig {
		t.Helper()
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/site-config", nil))
		require.Equal(t, http.StatusOK, res.Code, res.Body.String())
		var out chroniclesdk.SiteConfig
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &out))
		return out
	}
	put := func(body string) chroniclesdk.SiteConfig {
		t.Helper()
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodPut, "/site-config", strings.NewReader(body)))
		require.Equal(t, http.StatusOK, res.Code, res.Body.String())
		var out chroniclesdk.SiteConfig
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &out))
		return out
	}

	require.True(t, get().ForeverLandingEnabled, "on by default")
	require.False(t, put(`{"forever_landing_enabled":false}`).ForeverLandingEnabled)
	require.False(t, get().ForeverLandingEnabled)
	// An unrelated update leaves it alone.
	require.False(t, put(`{"signups_enabled":true}`).ForeverLandingEnabled)
	require.True(t, put(`{"forever_landing_enabled":true}`).ForeverLandingEnabled)
	require.True(t, get().ForeverLandingEnabled)
}

func TestLandingFeatured(t *testing.T) {
	t.Parallel()

	store, _ := dbtestutil.NewDB(t)
	ctx := testutil.Context(t, testutil.WaitLong)

	start := time.Date(2026, 10, 20, 20, 0, 0, 0, time.UTC)
	end := start.Add(30 * time.Minute)
	instanceID := seedLandingInstance(t, store, start, end, nil, 0)

	zed := authz.NewDatabaseOnly(testutil.Logger(t), store)
	opts := &Options{Zed: zed, Logger: testutil.Logger(t)}
	// Map 33 has a published dungeon mesh; every other map does not.
	handlerAPI := &API{AppContext: ctx, Opts: opts, landingMeshMaps: func(context.Context, uuid.UUID) (map[int32]bool, error) {
		return map[int32]bool{33: true}, nil
	}}
	router := chi.NewRouter()
	router.Get("/landing/featured", handlerAPI.LandingFeatured)
	router.Put("/site-config", handlerAPI.AdminUpdateSiteConfig)

	getFeatured := func() *chroniclesdk.LandingFeaturedRun {
		t.Helper()
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/landing/featured", nil))
		require.Equal(t, http.StatusOK, res.Code, res.Body.String())
		var out chroniclesdk.LandingFeaturedResponse
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &out))
		return out.Featured
	}
	setFeatured := func(id string) int {
		t.Helper()
		body := `{"landing_featured_instance_id":"` + id + `"}`
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodPut, "/site-config", strings.NewReader(body)))
		return res.Code
	}

	require.Nil(t, getFeatured(), "nothing configured and no positional run")

	require.Equal(t, http.StatusOK, setFeatured(instanceID.String()))
	require.Equal(t, &chroniclesdk.LandingFeaturedRun{
		InstanceID:   instanceID,
		InstanceName: "Ruins of Lordaeron",
		DurationMs:   (30 * time.Minute).Milliseconds(),
		PlayerCount:  2,
		Bosses: []chroniclesdk.LandingFeaturedBoss{{
			ID:            butcherKill(t, store, instanceID),
			Name:          "The Butcher",
			Kill:          true,
			StartOffsetMs: (10 * time.Minute).Milliseconds(),
			EndOffsetMs:   (12 * time.Minute).Milliseconds(),
		}},
		Deaths: []chroniclesdk.LandingFeaturedDeath{
			{OffsetMs: (5 * time.Minute).Milliseconds(), VictimName: "Tanky", VictimClass: "WARRIOR"},
			{OffsetMs: (11 * time.Minute).Milliseconds(), VictimName: "Healy", VictimClass: "PRIEST", KillerName: "The Butcher"},
		},
		Encounter: &chroniclesdk.LandingFeaturedEncounter{
			ID:            butcherKill(t, store, instanceID),
			Name:          "The Butcher",
			Kill:          true,
			StartOffsetMs: (10 * time.Minute).Milliseconds(),
			EndOffsetMs:   (12 * time.Minute).Milliseconds(),
		},
	}, getFeatured())

	require.Equal(t, http.StatusBadRequest, setFeatured("not-a-uuid"))
	require.Equal(t, http.StatusBadRequest, setFeatured(uuid.NewString()))

	require.Equal(t, http.StatusOK, setFeatured(""))
	require.Nil(t, getFeatured(), "setting cleared")

	// With nothing configured, the hero plays the newest positional run whose
	// last boss pull has a mesh: its last kill, not a later wipe.
	older := seedLandingInstance(t, store, start.Add(24*time.Hour), end.Add(24*time.Hour), []string{"unit-position"}, 33)
	newer := seedLandingInstance(t, store, start.Add(48*time.Hour), end.Add(48*time.Hour), []string{"unit-position"}, 33,
		database.InsertEncounterParams{Name: "Overseer", Boss: true, KillType: database.KillTypeWipe, MapID: 33,
			StartTime: database.Timestamptz(start.Add(48*time.Hour + 20*time.Minute)), EndTime: database.Timestamptz(start.Add(48*time.Hour + 21*time.Minute))})
	// Newer still, but on a map without a published mesh.
	seedLandingInstance(t, store, start.Add(72*time.Hour), end.Add(72*time.Hour), []string{"unit-position"}, 34)
	handlerAPI.landing.invalidate()
	picked := getFeatured()
	require.NotNil(t, picked)
	require.Equal(t, newer, picked.InstanceID)
	require.Equal(t, &chroniclesdk.LandingFeaturedEncounter{
		ID:            butcherKill(t, store, newer),
		Name:          "The Butcher",
		Kill:          true,
		StartOffsetMs: (10 * time.Minute).Milliseconds(),
		EndOffsetMs:   (12 * time.Minute).Milliseconds(),
	}, picked.Encounter)
	// Every boss pull of the run, kills and wipes, in order, timed from the run's start.
	require.Equal(t, []chroniclesdk.LandingFeaturedBoss{{
		ID:            butcherKill(t, store, newer),
		Name:          "The Butcher",
		Kill:          true,
		StartOffsetMs: (10 * time.Minute).Milliseconds(),
		EndOffsetMs:   (12 * time.Minute).Milliseconds(),
	}, {
		ID:            encounterNamed(t, store, newer, "Overseer"),
		Name:          "Overseer",
		Kill:          false,
		StartOffsetMs: (20 * time.Minute).Milliseconds(),
		EndOffsetMs:   (21 * time.Minute).Milliseconds(),
	}}, picked.Bosses)

	// The admin's featured run wins over the pick, playing its own last boss pull.
	require.Equal(t, http.StatusOK, setFeatured(older.String()))
	overridden := getFeatured()
	require.Equal(t, older, overridden.InstanceID)
	require.Equal(t, butcherKill(t, store, older), overridden.Encounter.ID)
	require.Equal(t, http.StatusOK, setFeatured(""))

	// The deployment default applies while the site setting is empty, and wins over the pick.
	opts.LandingFeaturedID = instanceID
	handlerAPI.landing.invalidate()
	require.Equal(t, instanceID, getFeatured().InstanceID)
}

func TestLandingMontage(t *testing.T) {
	t.Parallel()

	store, _ := dbtestutil.NewDB(t)
	ctx := testutil.Context(t, testutil.WaitLong)

	zed := authz.NewDatabaseOnly(testutil.Logger(t), store)
	opts := &Options{Zed: zed, Logger: testutil.Logger(t)}
	// Maps 33 and 34 have a published dungeon mesh; 35 does not.
	handlerAPI := &API{AppContext: ctx, Opts: opts, landingMeshMaps: func(context.Context, uuid.UUID) (map[int32]bool, error) {
		return map[int32]bool{33: true, 34: true}, nil
	}}
	router := chi.NewRouter()
	router.Get("/landing/featured", handlerAPI.LandingFeatured)
	getEntries := func() chroniclesdk.LandingFeaturedResponse {
		t.Helper()
		handlerAPI.landing.invalidate()
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/landing/featured", nil))
		require.Equal(t, http.StatusOK, res.Code, res.Body.String())
		var out chroniclesdk.LandingFeaturedResponse
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &out))
		return out
	}

	start := time.Date(2026, 10, 20, 20, 0, 0, 0, time.UTC)
	run := func(day int, capabilities []string, mapID int32, board string, duration time.Duration, guilded bool) uuid.UUID {
		t.Helper()
		at := start.Add(time.Duration(day) * 24 * time.Hour)
		id := seedLandingInstance(t, store, at, at.Add(time.Hour), capabilities, mapID)
		seedLandingSpeedrun(t, store, id, board, duration, guilded)
		return id
	}
	positions := []string{"unit-position"}
	// Zul'Gurub's rank-1 run has no positions: its best replayed run (one
	// without a guild, which the board itself leaves out) takes rank 2.
	run(1, nil, 33, "Zul'Gurub", 20*time.Minute, true)
	zg := run(2, positions, 33, "Zul'Gurub", 25*time.Minute, false)
	run(3, positions, 33, "Zul'Gurub", 30*time.Minute, true)
	// Molten Core's best run is replayed: rank 1, so it plays first.
	mc := run(4, positions, 34, "Molten Core", 40*time.Minute, true)
	// Onyxia's Lair has no published mesh: skipped.
	run(5, positions, 35, "Onyxia's Lair", 10*time.Minute, true)
	// The newest positional run, unranked: not in the montage.
	run(6, positions, 33, "", 0, true)

	resp := getEntries()
	require.Len(t, resp.Entries, 2)
	require.Equal(t, mc, resp.Entries[0].InstanceID)
	require.Equal(t, &chroniclesdk.LandingFeaturedSpeedrun{Rank: 1, DurationMs: (40 * time.Minute).Milliseconds()}, resp.Entries[0].Speedrun)
	require.Equal(t, zg, resp.Entries[1].InstanceID)
	require.Equal(t, &chroniclesdk.LandingFeaturedSpeedrun{Rank: 2, DurationMs: (25 * time.Minute).Milliseconds()}, resp.Entries[1].Speedrun)
	require.Equal(t, butcherKill(t, store, zg), resp.Entries[1].Encounter.ID)
	require.NotNil(t, resp.Featured)
	require.Equal(t, mc, resp.Featured.InstanceID)

	// The admin's featured run plays first, without a board place.
	override := seedLandingInstance(t, store, start, start.Add(time.Hour), nil, 0)
	opts.LandingFeaturedID = override
	resp = getEntries()
	require.Equal(t, []uuid.UUID{override, mc, zg}, []uuid.UUID{resp.Entries[0].InstanceID, resp.Entries[1].InstanceID, resp.Entries[2].InstanceID})
	require.Nil(t, resp.Entries[0].Speedrun)
	require.Equal(t, override, resp.Featured.InstanceID)
}

// TestLandingSkipsNearZeroPull checks a near-zero duplicate of the last boss
// pull (the Ruins log ends on a 15 ms Rath'mael pull) neither becomes the
// hero pull nor shows in the boss list, for the pick and the montage alike.
func TestLandingSkipsNearZeroPull(t *testing.T) {
	t.Parallel()

	store, _ := dbtestutil.NewDB(t)
	ctx := testutil.Context(t, testutil.WaitLong)

	zed := authz.NewDatabaseOnly(testutil.Logger(t), store)
	handlerAPI := &API{AppContext: ctx, Opts: &Options{Zed: zed, Logger: testutil.Logger(t)}, landingMeshMaps: func(context.Context, uuid.UUID) (map[int32]bool, error) {
		return map[int32]bool{33: true}, nil
	}}
	router := chi.NewRouter()
	router.Get("/landing/featured", handlerAPI.LandingFeatured)

	start := time.Date(2026, 10, 20, 20, 0, 0, 0, time.UTC)
	dupStart := start.Add(20 * time.Minute)
	id := seedLandingInstance(t, store, start, start.Add(30*time.Minute), []string{"unit-position"}, 33,
		database.InsertEncounterParams{Name: "The Butcher", Boss: true, KillType: database.KillTypeClean, MapID: 33,
			StartTime: database.Timestamptz(dupStart), EndTime: database.Timestamptz(dupStart.Add(15 * time.Millisecond))})
	seedLandingSpeedrun(t, store, id, "Ruins of Lordaeron", 30*time.Minute, true)

	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/landing/featured", nil))
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	var out chroniclesdk.LandingFeaturedResponse
	require.NoError(t, json.Unmarshal(res.Body.Bytes(), &out))
	require.NotNil(t, out.Featured)
	require.Len(t, out.Entries, 1, "the montage plays the run")
	for _, run := range []chroniclesdk.LandingFeaturedRun{*out.Featured, out.Entries[0]} {
		require.Equal(t, id, run.InstanceID)
		require.NotNil(t, run.Encounter)
		require.Equal(t, (10 * time.Minute).Milliseconds(), run.Encounter.StartOffsetMs, "the real kill, not the duplicate")
		require.Equal(t, (12 * time.Minute).Milliseconds(), run.Encounter.EndOffsetMs)
		require.Len(t, run.Bosses, 1, "the duplicate is left out")
		require.Equal(t, run.Encounter.ID, run.Bosses[0].ID)
	}
}

// seedLandingSpeedrun records a qualified speedrun of duration on board's
// speedrun board, for its own guild when guilded. An empty board leaves it
// unranked.
func seedLandingSpeedrun(t *testing.T, store database.Store, instanceID uuid.UUID, board string, duration time.Duration, guilded bool) {
	t.Helper()
	if board == "" {
		return
	}
	ctx := testutil.Context(t, testutil.WaitShort)
	row, err := store.InstanceWithUnlisted(ctx, instanceID)
	require.NoError(t, err)
	inst := row.LogInstancesGuild
	var guildID uuid.NullUUID
	if guilded {
		g, err := store.UpsertGuild(ctx, database.UpsertGuildParams{RealmID: inst.RealmID, Name: "guild-" + instanceID.String()[:8], CreatedAt: inst.StartTime})
		require.NoError(t, err)
		guildID = uuid.NullUUID{UUID: g.ID, Valid: true}
	}
	require.NoError(t, store.InsertInstanceSpeedrun(ctx, database.InsertInstanceSpeedrunParams{
		InstanceID: instanceID, InstanceName: board, RealmID: inst.RealmID,
		GuildID: guildID, Qualified: true,
		StartTime: inst.StartTime, CompletionTime: database.Timestamptz(inst.StartTime.Time.Add(duration)),
		DurationMs: duration.Milliseconds(), Proof: []byte(`{"proof":[]}`),
	}))
}

// butcherKill is the seeded instance's The Butcher encounter.
func butcherKill(t *testing.T, store database.Store, instanceID uuid.UUID) uuid.UUID {
	t.Helper()
	return encounterNamed(t, store, instanceID, "The Butcher")
}

// encounterNamed is the instance's encounter called name.
func encounterNamed(t *testing.T, store database.Store, instanceID uuid.UUID, name string) uuid.UUID {
	t.Helper()
	encounters, err := store.EncountersByInstanceID(testutil.Context(t, testutil.WaitShort), instanceID)
	require.NoError(t, err)
	for _, enc := range encounters {
		if enc.Name == name {
			return enc.ID
		}
	}
	t.Fatalf("no %s encounter on %s", name, instanceID)
	return uuid.Nil
}

// seedLandingInstance seeds a run with a trash pull and a The Butcher kill on
// mapID, plus the extra encounters.
func seedLandingInstance(t *testing.T, store database.Store, start, end time.Time, capabilities []string, mapID int32, extra ...database.InsertEncounterParams) uuid.UUID {
	t.Helper()
	ctx := testutil.Context(t, testutil.WaitMedium)

	serverID, realmID, ownerID, logGroupID, instanceID := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	_, err := store.InsertWoWServer(ctx, database.InsertWoWServerParams{ID: serverID, Name: "server-" + serverID.String()[:8]})
	require.NoError(t, err)
	_, err = store.InsertWoWServerRealm(ctx, database.InsertWoWServerRealmParams{ID: realmID, ServerID: serverID, Name: "realm-" + realmID.String()[:8]})
	require.NoError(t, err)
	_, err = store.InsertUser(ctx, database.InsertUserParams{ID: ownerID, Username: "owner-" + ownerID.String()[:8]})
	require.NoError(t, err)
	uploaded := end.Add(3 * time.Minute)
	_, err = store.InsertWoWLogGroup(ctx, database.InsertWoWLogGroupParams{
		ID: logGroupID, Owner: ownerID, LogType: database.LogTypeV1,
		CreatedAt: database.Timestamptz(uploaded), UpdatedAt: database.Timestamptz(uploaded),
	})
	require.NoError(t, err)
	require.NoError(t, store.InsertParsedLogGroup(ctx, logGroupID))
	_, err = store.InsertInstance(ctx, database.InsertInstanceParams{
		ID: instanceID, RealmID: realmID, LogGroupID: logGroupID,
		Name: "Ruins of Lordaeron", DifficultyName: "Normal", MaxPlayers: 5,
		StartTime: database.Timestamptz(start), EndTime: database.Timestamptz(end),
		Capabilities: append([]string{}, capabilities...),
	})
	require.NoError(t, err)

	tank := guid.GUID(1)
	healer := guid.GUID(2)
	butcher := guid.GUID(0xF130000001000001)
	for _, enc := range append([]database.InsertEncounterParams{
		{Name: "Trash", Boss: false, KillType: database.KillTypeClean, MapID: mapID, StartTime: database.Timestamptz(start.Add(4 * time.Minute)), EndTime: database.Timestamptz(start.Add(6 * time.Minute))},
		{Name: "The Butcher", Boss: true, KillType: database.KillTypeClean, MapID: mapID, StartTime: database.Timestamptz(start.Add(10 * time.Minute)), EndTime: database.Timestamptz(start.Add(12 * time.Minute))},
	}, extra...) {
		enc.ID, enc.InstanceID, enc.Remaining = uuid.New(), instanceID, guid.GUIDs{}
		_, err = store.InsertEncounter(ctx, enc)
		require.NoError(t, err)
	}
	store.InsertInstancePlayers(ctx, []database.InsertInstancePlayersParams{
		{InstanceID: instanceID, UnitGuid: tank, Name: "Tanky", Level: 60, Class: database.WowPlayableClassWARRIOR, Race: database.WowPlayableRaceOrc},
		{InstanceID: instanceID, UnitGuid: healer, Name: "Healy", Level: 60, Class: database.WowPlayableClassPRIEST, Race: database.WowPlayableRaceTroll},
	}).Exec(func(_ int, err error) { require.NoError(t, err) })
	store.InsertInstanceUnits(ctx, []database.InsertInstanceUnitsParams{
		{InstanceID: instanceID, UnitGuid: butcher, Name: "The Butcher", Entry: 1},
	}).Exec(func(_ int, err error) { require.NoError(t, err) })

	// Two encounter segments, encoded the way the parser stores them. The
	// boss's own death is not a player death and must be skipped.
	var raw []byte
	for _, seg := range []struct {
		first  time.Time
		deaths []*messages.Slain
	}{
		{first: start.Add(4 * time.Minute), deaths: []*messages.Slain{{MessageBase: messages.Base(start.Add(5 * time.Minute)), Victim: tank}}},
		{first: start.Add(10 * time.Minute), deaths: []*messages.Slain{
			{MessageBase: messages.Base(start.Add(11 * time.Minute)), Victim: healer, Killer: &butcher},
			{MessageBase: messages.Base(start.Add(12 * time.Minute)), Victim: butcher, Killer: &tank},
		}},
	} {
		b := encounterevents.NewBuilder[*messages.Slain, *chronicleproto.Slain]()
		b.SetZero(seg.first)
		for i, d := range seg.deaths {
			require.NoError(t, encounterevents.AddToBuilder(b, d, int32(i), types2proto.Slain))
		}
		data, err := b.Finalize(uuid.New())
		require.NoError(t, err)
		raw = append(raw, data...)
	}
	var gz bytes.Buffer
	zw := gzip.NewWriter(&gz)
	_, err = zw.Write(raw)
	require.NoError(t, err)
	require.NoError(t, zw.Close())
	store.InsertLogInstanceEvents(ctx, []database.InsertLogInstanceEventsParams{
		{InstanceID: instanceID, Type: database.LogInstanceEventTypeSlain, Events: gz.Bytes()},
	}).Exec(func(_ int, err error) { require.NoError(t, err) })

	return instanceID
}

// The hero only ever shows the requesting tenant's runs: the newest-positional
// fallback and the admin pin both go through the tenant's RLS realm scope
// (site_config, and so the pin, spans every tenant).
func TestLandingFeaturedRespectsTenant(t *testing.T) {
	t.Parallel()

	ctx := testutil.Context(t, testutil.WaitLong)
	url := dbtestutil.NewConnectionURL(t)

	// Seed with RLS bypassed.
	seedCfg, err := pgxpool.ParseConfig(url)
	require.NoError(t, err)
	seedCfg.ConnConfig.RuntimeParams["app.tenant_bypass"] = "true"
	seedPool, err := pgxpool.NewWithConfig(ctx, seedCfg)
	require.NoError(t, err)
	t.Cleanup(seedPool.Close)
	seed := database.New(seedPool)

	start := time.Date(2026, 10, 20, 20, 0, 0, 0, time.UTC)
	ours := seedLandingInstance(t, seed, start, start.Add(time.Hour), []string{"unit-position"}, 33)
	// Another tenant's run: newer, so a tenant-blind "newest" pick would choose it.
	theirs := seedLandingInstance(t, seed, start.Add(24*time.Hour), start.Add(25*time.Hour), []string{"unit-position"}, 33)
	tenantOf := func(instanceID uuid.UUID) uuid.UUID {
		t.Helper()
		tenant := uuid.New()
		_, err := seedPool.Exec(ctx, "INSERT INTO tenants (id, name, include_in_all) VALUES ($1, $2, false)", tenant, "tenant-"+tenant.String()[:8])
		require.NoError(t, err)
		_, err = seedPool.Exec(ctx, `UPDATE wow_servers SET tenant_id = $1
			WHERE id = (SELECT server_id FROM wow_server_realms WHERE id = (SELECT realm_id FROM log_instances WHERE id = $2))`, tenant, instanceID)
		require.NoError(t, err)
		return tenant
	}
	ourTenant := tenantOf(ours)
	tenantOf(theirs)

	// Queries as production runs them: app.tenant_id on the connection, as the chronicle role so RLS applies.
	cfg, err := pgxpool.ParseConfig(url)
	require.NoError(t, err)
	cfg.ConnConfig.RuntimeParams["app.tenant_id"] = ourTenant.String()
	cfg.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		_, err := conn.Exec(ctx, "SET ROLE chronicle")
		return err
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	zed := authz.NewDatabaseOnly(testutil.Logger(t), database.New(pool))
	handlerAPI := &API{AppContext: ctx, Opts: &Options{Zed: zed, Logger: testutil.Logger(t)}, landingMeshMaps: func(context.Context, uuid.UUID) (map[int32]bool, error) {
		return map[int32]bool{33: true}, nil
	}}
	get := func() []uuid.UUID {
		t.Helper()
		handlerAPI.landing.invalidate()
		req := httptest.NewRequest(http.MethodGet, "/landing/featured", nil)
		req = req.WithContext(servicetenant.WithTenantID(req.Context(), ourTenant))
		res := httptest.NewRecorder()
		handlerAPI.LandingFeatured(res, req)
		require.Equal(t, http.StatusOK, res.Code, res.Body.String())
		var out chroniclesdk.LandingFeaturedResponse
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &out))
		ids := make([]uuid.UUID, 0, len(out.Entries))
		for _, entry := range out.Entries {
			ids = append(ids, entry.InstanceID)
		}
		return ids
	}

	require.Equal(t, []uuid.UUID{ours}, get(), "the fallback picks only this tenant's run")

	// A pin on another tenant's run is skipped: not shown, and not fatal to the rest.
	_, err = seedPool.Exec(ctx, "UPDATE site_config SET landing_featured_instance_id = $1 WHERE id = TRUE", theirs)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{ours}, get(), "another tenant's pin is skipped")
}

func TestLandingRun(t *testing.T) {
	t.Parallel()

	store, _ := dbtestutil.NewDB(t)
	ctx := testutil.Context(t, testutil.WaitLong)

	start := time.Date(2026, 10, 20, 20, 0, 0, 0, time.UTC)
	instanceID := seedLandingInstance(t, store, start, start.Add(30*time.Minute), nil, 0)

	handlerAPI := &API{AppContext: ctx, Opts: &Options{Zed: authz.NewDatabaseOnly(testutil.Logger(t), store), Logger: testutil.Logger(t)}}
	router := chi.NewRouter()
	router.Get("/landing/run/{instance_id}", handlerAPI.LandingRun)
	get := func(id string) *httptest.ResponseRecorder {
		t.Helper()
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/landing/run/"+id, nil))
		return res
	}

	res := get(instanceID.String())
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	var run chroniclesdk.LandingFeaturedRun
	require.NoError(t, json.Unmarshal(res.Body.Bytes(), &run))
	require.Equal(t, instanceID, run.InstanceID)
	require.Equal(t, "Ruins of Lordaeron", run.InstanceName)
	require.Len(t, run.Bosses, 1)
	require.Equal(t, "public, max-age=300", res.Header().Get("Cache-Control"))

	// Served from the cache: the same run again.
	again := get(instanceID.String())
	require.Equal(t, http.StatusOK, again.Code)
	require.JSONEq(t, res.Body.String(), again.Body.String())

	require.Equal(t, http.StatusNotFound, get(uuid.NewString()).Code)
	require.Equal(t, http.StatusBadRequest, get("not-a-uuid").Code)
}
