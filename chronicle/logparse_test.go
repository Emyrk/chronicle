package chronicle

import (
	"context"
	"errors"

	"slices"
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
	"github.com/stretchr/testify/require"
)

func TestArmoryProvenanceInstanceID(t *testing.T) {
	t.Parallel()

	instanceID := uuid.New()
	require.Equal(t, instanceID, armoryProvenanceInstanceID(instanceID, false))
	require.Equal(t, uuid.Nil, armoryProvenanceInstanceID(instanceID, true))
}

func TestInitialLogCapabilities(t *testing.T) {
	t.Parallel()

	require.Equal(t,
		[]string{"overheal", "absorb", "unit-resources", "unit-position"},
		initialLogCapabilities(database.LogFormatV22Cleu),
	)
	require.Equal(t,
		[]string{"overheal", "absorb"},
		initialLogCapabilities(database.LogFormatV9Cleu),
	)
	require.Equal(t, []string{"overheal", "absorb"}, initialLogCapabilities(database.LogFormatCrusader253Cc))
}

func TestObservedUnitTelemetryCapabilities(t *testing.T) {
	t.Parallel()

	for _, tt := range []struct {
		name      string
		resources bool
		position  bool
		want      []string
	}{
		{name: "none"},
		{name: "resources", resources: true, want: []string{"unit-resources"}},
		{name: "position", position: true, want: []string{"unit-position"}},
		{name: "resources and position", resources: true, position: true, want: []string{"unit-resources", "unit-position"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			require.Equal(t, tt.want, observedUnitTelemetryCapabilities(tt.resources, tt.position))
		})
	}
}

func TestShouldRecordDPSRankings(t *testing.T) {
	t.Parallel()

	for _, tt := range []struct {
		name      string
		rankings  *rankings.RankingsResult
		shouldRun bool
	}{
		{name: "no ranking result", shouldRun: true},
		{name: "no speedrun result", rankings: &rankings.RankingsResult{}, shouldRun: true},
		{name: "no level requirement", rankings: &rankings.RankingsResult{Speedrun: &rankings.SpeedrunResult{}}, shouldRun: true},
		{name: "level requirement satisfied", rankings: &rankings.RankingsResult{Speedrun: &rankings.SpeedrunResult{LevelRange: &rankings.LevelRangeResult{Satisfied: true}}}, shouldRun: true},
		{name: "any level violation rejects all rankings", rankings: &rankings.RankingsResult{Speedrun: &rankings.SpeedrunResult{LevelRange: &rankings.LevelRangeResult{Satisfied: false}}}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			finalized := &instances.FinalizedInstance{Rankings: tt.rankings}
			require.Equal(t, tt.shouldRun, shouldRecordDPSRankings(finalized))
		})
	}
}

func TestRankingRunRefreshPlanSuccessfulReplacement(t *testing.T) {
	t.Parallel()

	oldInstanceID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	oldRunID := uuid.MustParse("00000000-0000-0000-0000-000000000002")
	newInstanceID := uuid.MustParse("00000000-0000-0000-0000-000000000003")
	newRunID := uuid.MustParse("00000000-0000-0000-0000-000000000004")
	plan := newRankingRunRefreshPlan(ArgsLogParse{
		Replacement:           true,
		PreviousRankingRunIDs: []uuid.UUID{oldRunID, oldInstanceID, oldRunID},
	})

	require.Empty(t, plan.AfterRankingCommit(newRunID, newInstanceID))
	require.Equal(t, []uuid.UUID{oldInstanceID, oldRunID, newInstanceID, newRunID}, plan.Complete())
}

func TestRankingRunRefreshPlanDefersUntilAllRankingWritesCommit(t *testing.T) {
	t.Parallel()

	oldRunID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	firstInstanceID := uuid.MustParse("00000000-0000-0000-0000-000000000002")
	secondInstanceID := uuid.MustParse("00000000-0000-0000-0000-000000000003")
	plan := newRankingRunRefreshPlan(ArgsLogParse{
		Replacement:           true,
		PreviousRankingRunIDs: []uuid.UUID{oldRunID},
	})

	require.Empty(t, plan.AfterRankingCommit(firstInstanceID), "the first committed instance must not enqueue an intermediate refresh")
	require.Empty(t, plan.AfterRankingCommit(secondInstanceID), "the second committed instance must remain part of the same refresh")
	require.Equal(t, []uuid.UUID{oldRunID, firstInstanceID, secondInstanceID}, plan.Complete())
}

func TestReplacementParseFailureRefreshIDs(t *testing.T) {
	t.Parallel()

	oldInstanceID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	oldRunID := uuid.MustParse("00000000-0000-0000-0000-000000000002")
	newInstanceID := uuid.MustParse("00000000-0000-0000-0000-000000000003")
	newRunID := uuid.MustParse("00000000-0000-0000-0000-000000000004")
	args := ArgsLogParse{
		Replacement:           true,
		PreviousRankingRunIDs: []uuid.UUID{oldRunID, oldInstanceID, oldRunID},
	}

	for _, tt := range []struct {
		name         string
		args         ArgsLogParse
		committedIDs []uuid.UUID
		attempt      int
		maxAttempts  int
		err          error
		want         []uuid.UUID
	}{
		{name: "retryable failure waits", args: args, attempt: 1, maxAttempts: 2, err: errors.New("retry")},
		{name: "final attempt cleans old identities", args: args, attempt: 2, maxAttempts: 2, err: errors.New("discard"), want: []uuid.UUID{oldInstanceID, oldRunID}},
		{name: "final attempt cleans old and committed identities", args: args, committedIDs: []uuid.UUID{newRunID, newInstanceID}, attempt: 2, maxAttempts: 2, err: errors.New("discard"), want: []uuid.UUID{oldInstanceID, oldRunID, newInstanceID, newRunID}},
		{name: "cancelled parse cleans old identities", args: args, attempt: 1, maxAttempts: 2, err: river.JobCancel(errors.New("invalid log")), want: []uuid.UUID{oldInstanceID, oldRunID}},
		{name: "ordinary parse never uses replacement cleanup", args: ArgsLogParse{}, attempt: 1, maxAttempts: 1, err: errors.New("discard")},
	} {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			plan := newRankingRunRefreshPlan(tt.args)
			plan.AfterRankingCommit(tt.committedIDs...)
			job := &river.Job[ArgsLogParse]{
				Args: tt.args,
				JobRow: &rivertype.JobRow{
					Attempt:     tt.attempt,
					MaxAttempts: tt.maxAttempts,
				},
			}
			require.Equal(t, tt.want, replacementParseFailureRefreshIDs(context.Background(), job, plan, tt.err))
		})
	}
}

func TestInferTalentSubSpec(t *testing.T) {
	t.Parallel()

	feralTalents := []talents.TalentEntry{
		{Name: "Thick Hide", TabIndex: 0},
		{Name: "Feral Charge", TabIndex: 1},
		{Name: "Feral Instinct", TabIndex: 2},
		{Name: "Improved Shred", TabIndex: 3},
	}
	enhancementTalents := []talents.TalentEntry{
		{Name: "Totemic Alignment", TabIndex: 0},
		{Name: "Ancestral Guardian", TabIndex: 1},
		{Name: "Spirit Armor", TabIndex: 2},
		{Name: "Flurry", TabIndex: 3},
	}
	warriorFuryTalents := []talents.TalentEntry{
		{Name: "Bloodthirst", TabIndex: 0},
	}
	warriorProtectionTalents := []talents.TalentEntry{
		{Name: "Defiance", TabIndex: 0},
	}
	treeData := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{
		1: {Tabs: []talents.TalentTabData{
			{Name: "Fury", Talents: warriorFuryTalents},
			{Name: "Protection", Talents: warriorProtectionTalents},
		}},
		7:  {Tabs: []talents.TalentTabData{{Name: "Enhancement", Talents: enhancementTalents}}},
		11: {Tabs: []talents.TalentTabData{{Name: "Feral Combat", Talents: feralTalents}}},
	}}
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}

	for _, tt := range []struct {
		name    string
		class   string
		spec    string
		flavor  database.WoWFlavor
		talents *combatant.Talents
		want    string
	}{
		{name: "all bear markers is bear", class: "DRUID", spec: "Feral", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 1, 1, 0}, nil}}, want: "Bear"},
		{name: "all bear markers override improved shred", class: "DRUID", spec: "Feral", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 1, 1, 1}, nil}}, want: "Bear"},
		{name: "missing thick hide is cat", class: "DRUID", spec: "Feral", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {0, 1, 1, 0}, nil}}, want: "Cat"},
		{name: "missing feral charge is cat", class: "DRUID", spec: "Feral", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 0, 1, 0}, nil}}, want: "Cat"},
		{name: "missing feral instinct is cat", class: "DRUID", spec: "Feral", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 1, 0, 0}, nil}}, want: "Cat"},
		{name: "otherwise cat", class: "DRUID", spec: "Feral", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {0, 0, 0, 1}, nil}}, want: "Cat"},
		{name: "all enhancement tank markers is tank", class: "SHAMAN", spec: "Enhancement", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 1, 1, 0}, nil}}, want: "Tank"},
		{name: "all enhancement tank markers override dps talent", class: "SHAMAN", spec: "Enhancement", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 1, 1, 1}, nil}}, want: "Tank"},
		{name: "missing totemic alignment is dps", class: "SHAMAN", spec: "Enhancement", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {0, 1, 1, 0}, nil}}, want: "DPS"},
		{name: "missing ancestral guardian is dps", class: "SHAMAN", spec: "Enhancement", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 0, 1, 0}, nil}}, want: "DPS"},
		{name: "missing spirit armor is dps", class: "SHAMAN", spec: "Enhancement", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 1, 0, 0}, nil}}, want: "DPS"},
		{name: "otherwise enhancement dps", class: "SHAMAN", spec: "Enhancement", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {0, 0, 0, 1}, nil}}, want: "DPS"},
		{name: "defiance and bloodthirst is fury prot", class: "WARRIOR", spec: "Fury", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1}, {1}}}, want: "Fury Prot"},
		{name: "missing defiance has no sub spec", class: "WARRIOR", spec: "Fury", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1}, {0}}}},
		{name: "missing bloodthirst has no sub spec", class: "WARRIOR", spec: "Fury", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {0}, {1}}}},
		{name: "otherwise fury has no sub spec", class: "WARRIOR", spec: "Fury", flavor: flavor, talents: &combatant.Talents{}},
		{name: "arms warrior has no sub spec", class: "WARRIOR", spec: "Arms", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1}, {1}}}},
		{name: "protection warrior has no sub spec", class: "WARRIOR", spec: "Protection", flavor: flavor, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1}, {1}}}},
		{name: "non nightmare warrior has no sub spec", class: "WARRIOR", spec: "Fury", flavor: database.WoWFlavor{database.FlavorVanilla}, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1}, {1}}}},
		{name: "non nightmare has no sub spec", class: "DRUID", spec: "Feral", flavor: database.WoWFlavor{database.FlavorVanilla}, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1}, nil}}},
		{name: "non nightmare enhancement has no sub spec", class: "SHAMAN", spec: "Enhancement", flavor: database.WoWFlavor{database.FlavorVanilla}, talents: &combatant.Talents{Trees: [3][]uint8{nil, {1, 1, 1}, nil}}},
		{name: "non feral has no sub spec", class: "DRUID", spec: "Balance", flavor: flavor, talents: &combatant.Talents{}},
		{name: "non enhancement shaman has no sub spec", class: "SHAMAN", spec: "Restoration", flavor: flavor, talents: &combatant.Talents{}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			require.Equal(t, tt.want, inferTalentSubSpec(tt.class, tt.spec, tt.talents, tt.flavor, treeData))
		})
	}
}

func TestExtractTalentInfoRejectsIncompleteSnapshot(t *testing.T) {
	t.Parallel()

	level := int32(60)
	spec, subSpec, _, _ := extractTalentInfoFromSnapshot(
		"WARRIOR",
		&combatant.Talents{Summary: [3]uint8{5, 0, 0}},
		nil,
		"",
		&level,
		database.WoWFlavor{database.FlavorVanilla},
		nil,
	)
	require.Equal(t, "Unknown", spec)
	require.Empty(t, subSpec)
}

func TestExtractTalentInfoUsesObservedFeralForm(t *testing.T) {
	t.Parallel()

	treeData := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{
		11: {Tabs: []talents.TalentTabData{{Name: "Balance"}, {Name: "Feral Combat", Talents: []talents.TalentEntry{
			{Name: "Thick Hide", TabIndex: 0},
			{Name: "Feral Charge", TabIndex: 1},
			{Name: "Feral Instinct", TabIndex: 2},
		}}}},
	}}
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}

	for _, tt := range []struct {
		name         string
		talents      *combatant.Talents
		observedForm string
		flavor       database.WoWFlavor
		want         string
	}{
		{
			name:         "observed bear overrides cat talent fallback",
			talents:      &combatant.Talents{Summary: [3]uint8{0, 3, 0}, Trees: [3][]uint8{nil, {0, 0, 0}, nil}},
			observedForm: "Bear",
			flavor:       flavor,
			want:         "Bear",
		},
		{
			name:         "observed cat overrides bear talent markers",
			talents:      &combatant.Talents{Summary: [3]uint8{0, 3, 0}, Trees: [3][]uint8{nil, {1, 1, 1}, nil}},
			observedForm: "Cat",
			flavor:       flavor,
			want:         "Cat",
		},
		{
			name:    "missing form keeps talent classification",
			talents: &combatant.Talents{Summary: [3]uint8{0, 3, 0}, Trees: [3][]uint8{nil, {1, 1, 1}, nil}},
			flavor:  flavor,
			want:    "Bear",
		},
		{
			name:         "non nightmare ignores observed form",
			talents:      &combatant.Talents{Summary: [3]uint8{0, 3, 0}, Trees: [3][]uint8{nil, {0, 0, 0}, nil}},
			observedForm: "Bear",
			flavor:       database.WoWFlavor{database.FlavorVanilla},
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			_, subSpec, _, _ := extractTalentInfoFromSnapshot("DRUID", tt.talents, nil, tt.observedForm, nil, tt.flavor, treeData)
			require.Equal(t, tt.want, subSpec)
		})
	}
}

func TestInsertInstanceWithSlugFallback(t *testing.T) {
	t.Parallel()

	t.Run("slug collision retries with variant slug", func(t *testing.T) {
		t.Parallel()

		calls := 0
		instanceID := uuid.New()
		instance, err := insertInstanceWithSlugFallback(t.Context(), func(_ context.Context, params database.InsertInstanceParams) (database.LogInstance, error) {
			calls++
			if calls == 1 {
				require.Equal(t, pgtype.Text{String: "collision", Valid: true}, params.HashedSlug)
				return database.LogInstance{}, pgx.ErrNoRows
			}
			require.Equal(t, pgtype.Text{String: "variant", Valid: true}, params.HashedSlug)
			return database.LogInstance{ID: instanceID}, nil
		}, database.InsertInstanceParams{HashedSlug: pgtype.Text{String: "collision", Valid: true}}, "variant")

		require.NoError(t, err)
		require.Equal(t, instanceID, instance.ID)
		require.Equal(t, 2, calls)
	})

	t.Run("variant collision retries with ordinal slug", func(t *testing.T) {
		t.Parallel()

		calls := 0
		instanceID := uuid.New()
		instance, err := insertInstanceWithSlugFallback(t.Context(), func(_ context.Context, params database.InsertInstanceParams) (database.LogInstance, error) {
			calls++
			switch calls {
			case 1:
				require.Equal(t, pgtype.Text{String: "collision", Valid: true}, params.HashedSlug)
				return database.LogInstance{}, pgx.ErrNoRows
			case 2:
				require.Equal(t, pgtype.Text{String: "variant", Valid: true}, params.HashedSlug)
				return database.LogInstance{}, pgx.ErrNoRows
			default:
				require.Equal(t, pgtype.Text{String: "ordinal", Valid: true}, params.HashedSlug)
				return database.LogInstance{ID: instanceID}, nil
			}
		}, database.InsertInstanceParams{HashedSlug: pgtype.Text{String: "collision", Valid: true}}, "variant", "ordinal")

		require.NoError(t, err)
		require.Equal(t, instanceID, instance.ID)
		require.Equal(t, 3, calls)
	})

	t.Run("all slug collisions retry without slug", func(t *testing.T) {
		t.Parallel()

		calls := 0
		instanceID := uuid.New()
		instance, err := insertInstanceWithSlugFallback(t.Context(), func(_ context.Context, params database.InsertInstanceParams) (database.LogInstance, error) {
			calls++
			if calls < 4 {
				require.True(t, params.HashedSlug.Valid)
				return database.LogInstance{}, pgx.ErrNoRows
			}
			require.False(t, params.HashedSlug.Valid)
			return database.LogInstance{ID: instanceID}, nil
		}, database.InsertInstanceParams{HashedSlug: pgtype.Text{String: "collision", Valid: true}}, "variant", "ordinal")

		require.NoError(t, err)
		require.Equal(t, instanceID, instance.ID)
		require.Equal(t, 4, calls)
	})

	t.Run("non-collision errors are not retried", func(t *testing.T) {
		t.Parallel()

		calls := 0
		insertErr := errors.New("insert failed")
		_, err := insertInstanceWithSlugFallback(t.Context(), func(context.Context, database.InsertInstanceParams) (database.LogInstance, error) {
			calls++
			return database.LogInstance{}, insertErr
		}, database.InsertInstanceParams{HashedSlug: pgtype.Text{String: "slug", Valid: true}}, "variant")

		require.ErrorIs(t, err, insertErr)
		require.Equal(t, 1, calls)
	})

	t.Run("missing slug is not retried", func(t *testing.T) {
		t.Parallel()

		calls := 0
		_, err := insertInstanceWithSlugFallback(t.Context(), func(context.Context, database.InsertInstanceParams) (database.LogInstance, error) {
			calls++
			return database.LogInstance{}, pgx.ErrNoRows
		}, database.InsertInstanceParams{}, "variant")

		require.ErrorIs(t, err, pgx.ErrNoRows)
		require.Equal(t, 1, calls)
	})
}

func TestResolveLogFlavor(t *testing.T) {
	t.Parallel()

	base := database.WoWFlavor{database.FlavorWrath, database.FlavorAzerothcore}
	additional := database.WoWFlavor{database.FlavorAzerothcoreProgression}

	for _, tt := range []struct {
		name     string
		current  database.WoWFlavor
		explicit bool
		resolved ResolvedDataset
		want     database.WoWFlavor
		changed  bool
	}{
		{
			name:     "new log uses dataset plus tenant tags",
			resolved: ResolvedDataset{Flavor: base, AdditionalFlavor: additional},
			want:     base.Merge(additional),
			changed:  true,
		},
		{
			name:     "reparse augments persisted flavor",
			current:  base,
			explicit: true,
			resolved: ResolvedDataset{Flavor: base, AdditionalFlavor: additional},
			want:     base.Merge(additional),
			changed:  true,
		},
		{
			name:     "already resolved flavor is unchanged",
			current:  base.Merge(additional),
			explicit: true,
			resolved: ResolvedDataset{Flavor: base, AdditionalFlavor: additional},
			want:     base.Merge(additional),
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			got, changed := resolveLogFlavor(tt.current, tt.explicit, tt.resolved)
			if !slices.Equal(got, tt.want) {
				t.Fatalf("resolveLogFlavor() = %v, want %v", got, tt.want)
			}
			if changed != tt.changed {
				t.Fatalf("resolveLogFlavor() changed = %v, want %v", changed, tt.changed)
			}
		})
	}
}

func TestExtractTalentInfoInferredSnapshot(t *testing.T) {
	t.Parallel()
	for _, inferredSpec := range []string{"Feral", "Unknown"} {
		t.Run(inferredSpec, func(t *testing.T) {
			t.Parallel()
			spec, subSpec, layout, summary := extractTalentInfoFromSnapshot("DRUID", &combatant.Talents{Summary: [3]uint8{0, 41, 10}}, &combatant.InferredSpecialization{Spec: inferredSpec, SpellID: 16979}, "Bear", nil, database.WoWFlavor{database.FlavorNightmareOfUrsol}, nil)
			require.Equal(t, inferredSpec, spec)
			require.Empty(t, subSpec)
			require.Empty(t, layout)
			require.Nil(t, summary)
		})
	}
}
