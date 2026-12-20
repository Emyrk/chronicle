package encounters

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"

	"github.com/Emyrk/chronicle/api/chronicleproto"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realm"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
)

func TestZoneInstanceMetadataUpgradeCreatesInstance(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, firstZone zone.Zone, db *unitdb.Units) *instances.Hookable {
		if firstZone.Name != "木喉要塞" || !firstZone.IsInstance || firstZone.InstanceType != "raid" {
			return nil
		}
		return instances.NewHookable(ctx, logger, db, firstZone, instances.InstanceParams{
			Name:        "Timbermaw Hold",
			MatchesZone: func(z zone.Zone) bool { return z.Name == "木喉要塞" && z.InstanceType == "raid" },
			Idf:         identifier.NewIdentifier(map[uint32]instances.Identity{}),
		})
	})

	seen := time.Date(2026, time.November, 6, 5, 54, 15, 0, time.UTC)
	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:         seen,
		Name:         "木喉要塞",
		InstanceType: "none",
	}})
	require.Nil(t, state.CurrentInstance)

	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:         seen.Add(25 * time.Second),
		Name:         "木喉要塞",
		IsInstance:   true,
		InstanceType: "raid",
	}})

	require.Len(t, state.Instances, 1)
	require.NotNil(t, state.CurrentInstance)
	require.Equal(t, "Timbermaw Hold", state.CurrentInstance.Name())
}

func TestSyntheticZoneAdoptsLateCompanionDifficulty(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, firstZone zone.Zone, db *unitdb.Units) *instances.Hookable {
		if firstZone.Name != "ulduar" {
			return nil
		}
		return instances.NewHookable(ctx, logger, db, firstZone, instances.InstanceParams{
			Name:        "Ulduar",
			MatchesZone: func(z zone.Zone) bool { return z.Name == "ulduar" },
			Idf:         identifier.NewIdentifier(map[uint32]instances.Identity{}),
		})
	})

	seen := time.Date(2026, time.November, 8, 10, 5, 36, 0, time.UTC)
	state.Zone(messages.Zone{
		MessageBase: messages.Base(seen, messages.WithSynthetic()),
		Zone: zone.Zone{
			Seen:       seen,
			Name:       "ulduar",
			IsInstance: true,
		},
	})
	require.Len(t, state.Instances, 1)
	instance := state.CurrentInstance
	require.NotNil(t, instance)
	require.False(t, instance.CurrentZone.HasDifficulty())

	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:            seen.Add(5 * time.Minute),
		Name:            "ulduar",
		InstanceType:    "raid",
		IsInstance:      true,
		DifficultyIndex: 1,
		DifficultyName:  "10 Player",
		MaxPlayers:      10,
		SubZone:         "The Scrapyard",
	}})

	require.Len(t, state.Instances, 1)
	require.Same(t, instance, state.CurrentInstance)
	require.Equal(t, 1, instance.CurrentZone.DifficultyIndex)
	require.Equal(t, "10 Player", instance.CurrentZone.DifficultyName)
	require.Equal(t, 10, instance.CurrentZone.MaxPlayers)
	require.Equal(t, "The Scrapyard", instance.CurrentZone.SubZone)
}

func TestLocalizedZoneMetadataPreservesSyntheticInstance(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, firstZone zone.Zone, db *unitdb.Units) *instances.Hookable {
		if firstZone.Name != "icecrown citadel" {
			return nil
		}
		return instances.NewHookable(ctx, logger, db, firstZone, instances.InstanceParams{
			Name:        "Icecrown Citadel",
			MatchesZone: func(z zone.Zone) bool { return z.Name == "icecrown citadel" },
			Idf:         identifier.NewIdentifier(map[uint32]instances.Identity{}),
		})
	})

	seen := time.Date(2026, time.November, 5, 17, 28, 6, 184_000_000, time.UTC)
	state.Zone(messages.Zone{
		MessageBase: messages.Base(seen.Add(-33*time.Minute), messages.WithSynthetic()),
		Zone: zone.Zone{
			Seen:       seen.Add(-33 * time.Minute),
			Name:       "icecrown citadel",
			IsInstance: true,
		},
	})
	require.Len(t, state.Instances, 1)
	instance := state.CurrentInstance
	require.NotNil(t, instance)

	// Warmane first reports the localized zone, then the synthetic detector
	// reselects the existing ICC hookable just before authoritative localized
	// metadata arrives.
	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:            seen.Add(-310 * time.Millisecond),
		Name:            "цитадель ледяной короны",
		InstanceType:    "raid",
		IsInstance:      true,
		DifficultyIndex: 1,
		DifficultyName:  "10 игроков",
		MaxPlayers:      10,
	}})
	require.Nil(t, state.CurrentInstance)

	state.Zone(messages.Zone{
		MessageBase: messages.Base(seen, messages.WithSynthetic()),
		Zone: zone.Zone{
			Seen:       seen,
			Name:       "icecrown citadel",
			IsInstance: true,
		},
	})
	require.Same(t, instance, state.CurrentInstance)

	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:            seen.Add(17 * time.Millisecond),
		Name:            "цитадель ледяной короны",
		InstanceType:    "raid",
		IsInstance:      true,
		DifficultyIndex: 1,
		DifficultyName:  "10 игроков",
		MaxPlayers:      10,
		SubZone:         "Черепной вал",
	}})

	require.Same(t, instance, state.CurrentInstance)
	require.Len(t, state.Instances, 1)
	require.Equal(t, "10 игроков", instance.CurrentZone.DifficultyName)
	require.Equal(t, 10, instance.CurrentZone.MaxPlayers)
	require.Equal(t, "Черепной вал", instance.CurrentZone.SubZone)

	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:         seen.Add(2 * time.Second),
		Name:         "неизвестный рейд",
		InstanceType: "raid",
		IsInstance:   true,
	}})
	require.Nil(t, state.CurrentInstance, "an unrelated unrecognized zone must still leave the instance")
}

func TestZoneReentryDoesNotReuseDifferentDifficulty(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, firstZone zone.Zone, db *unitdb.Units) *instances.Hookable {
		if firstZone.Name != "naxxramas" {
			return nil
		}
		return instances.NewHookable(ctx, logger, db, firstZone, instances.InstanceParams{
			Name: "Naxxramas",
			MatchesZone: func(z zone.Zone) bool {
				return z.Name == "naxxramas"
			},
			Idf: identifier.NewIdentifier(map[uint32]instances.Identity{}),
		})
	})

	firstSeen := time.Date(2026, 8, 4, 21, 0, 0, 0, time.UTC)
	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:            firstSeen,
		Name:            "naxxramas",
		DifficultyIndex: 1,
		DifficultyName:  "10 Player",
		MaxPlayers:      10,
	}})
	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen: firstSeen.Add(time.Minute),
		Name: "dalaran",
	}})
	require.Nil(t, state.CurrentInstance)

	state.Zone(messages.Zone{Zone: zone.Zone{
		Seen:            firstSeen.Add(2 * time.Minute),
		Name:            "naxxramas",
		DifficultyIndex: 2,
		DifficultyName:  "25 Player",
		MaxPlayers:      25,
	}})

	require.Len(t, state.Instances, 2)
	require.Equal(t, 10, state.Instances[0].CurrentZone.MaxPlayers)
	require.Equal(t, 25, state.Instances[1].CurrentZone.MaxPlayers)
	require.Same(t, state.Instances[1], state.CurrentInstance)
}

func TestIncompleteRaidReentryStartsNewInstanceAfterDefaultGap(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, firstZone zone.Zone, db *unitdb.Units) *instances.Hookable {
		return instances.NewHookable(ctx, logger, db, firstZone, instances.InstanceParams{
			Name:        "Naxxramas",
			MatchesZone: func(z zone.Zone) bool { return z.Name == "naxxramas" },
			Idf:         identifier.NewIdentifier(map[uint32]instances.Identity{}),
			Rankings: &rankings.Rankings{Speedrun: &rankings.SpeedrunRules{
				Requirements: []rankings.SpeedrunRequirement{{Name: "Unkilled Boss", EntryIDs: []uint32{1}, Count: 1}},
			}},
		})
	})

	seen := time.Date(2026, time.October, 20, 4, 52, 0, 0, time.UTC)
	firstZone := messages.Zone{Zone: zone.Zone{Seen: seen, Name: "naxxramas", InstanceID: 123}}
	require.NoError(t, state.Process(&firstZone))
	require.NoError(t, state.Process(&messages.Versions{MessageBase: messages.Base(seen.Add(time.Minute))}))
	require.Len(t, state.Instances, 1)
	first := state.CurrentInstance

	reentry := messages.Zone{Zone: zone.Zone{Seen: seen.Add(time.Minute + rankings.DefaultReentryGap), Name: "naxxramas", InstanceID: 123}}
	require.NoError(t, state.Process(&reentry))

	require.Len(t, state.Instances, 2)
	require.NotSame(t, first, state.CurrentInstance)
}

func TestEncounterUsesSingleKnownMapWhenZoneOmitsIt(t *testing.T) {
	t.Parallel()

	const (
		mapID     uint32 = 807
		bossEntry uint32 = 900099
	)
	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	hostiles := make(map[uint32]instances.Identity)
	instances.LoadBosses(hostiles, map[uint32]string{bossEntry: "Solnius"})
	factory := &instances.CommonFactory{
		Name:      "Emerald Sanctum",
		ZoneNames: []string{"emerald sanctum"},
		MapIDs:    []uint32{mapID},
		Hostiles: func(database.WoWFlavor) *identifier.Identifier {
			return identifier.NewIdentifier(hostiles)
		},
	}
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
		if !factory.MatchZone(z) {
			return nil
		}
		return factory.New(ctx, logger, db, z, database.WoWFlavor{})
	})

	seen := time.Date(2026, time.October, 22, 20, 0, 0, 0, time.UTC)
	state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen, Name: "emerald sanctum"}})
	player := guid.GUID(1)
	boss := guid.GUID(0xF130000000000000 | uint64(bossEntry)<<24 | 1)
	require.NoError(t, state.Process(&messages.Damage{
		MessageBase: messages.Base(seen.Add(time.Second)), Caster: &player, Target: boss, Amount: 1,
	}))
	require.NoError(t, state.Process(&messages.Slain{
		MessageBase: messages.Base(seen.Add(2 * time.Second)), Victim: boss, Killer: &player,
	}))

	require.Len(t, state.Instances, 1)
	require.Positive(t, state.InstanceProcessDuration(state.Instances[0]))
	finalized, err := state.Instances[0].Finalize(ctx)
	require.NoError(t, err)
	require.Len(t, finalized.Encounters, 1)
	require.Equal(t, mapID, finalized.Encounters[0].Combat.MapID)
}

func TestEncountersRetainMapAtFightStart(t *testing.T) {
	t.Parallel()

	const (
		firstMapID  uint32 = 100
		secondMapID uint32 = 101
		firstBoss   uint32 = 900100
		secondBoss  uint32 = 900101
	)
	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	hostiles := make(map[uint32]instances.Identity)
	instances.LoadBosses(hostiles, map[uint32]string{
		firstBoss:  "First Wing Boss",
		secondBoss: "Second Wing Boss",
	})
	factory := &instances.CommonFactory{
		Name:   "Multi-map Raid",
		MapIDs: []uint32{firstMapID, secondMapID},
		Hostiles: func(database.WoWFlavor) *identifier.Identifier {
			return identifier.NewIdentifier(hostiles)
		},
	}
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
		if !factory.MatchZone(z) {
			return nil
		}
		return factory.New(ctx, logger, db, z, database.WoWFlavor{})
	})

	seen := time.Date(2026, time.October, 8, 20, 0, 0, 0, time.UTC)
	player := guid.GUID(1)
	fight := func(mapID, bossEntry uint32, start time.Time) {
		t.Helper()
		state.Zone(messages.Zone{Zone: zone.Zone{
			Seen:       start,
			Name:       "multi-map raid",
			MapID:      mapID,
			InstanceID: mapID,
		}})
		boss := guid.GUID(0xF130000000000000 | uint64(bossEntry)<<24 | 1)
		require.NoError(t, state.Process(&messages.Damage{
			MessageBase: messages.Base(start.Add(time.Second)), Caster: &player, Target: boss, Amount: 1,
		}))
		require.NoError(t, state.Process(&messages.Slain{
			MessageBase: messages.Base(start.Add(2 * time.Second)), Victim: boss, Killer: &player,
		}))
	}

	fight(firstMapID, firstBoss, seen)
	fight(secondMapID, secondBoss, seen.Add(time.Minute))
	require.Len(t, state.Instances, 1)

	finalized, err := state.Instances[0].Finalize(ctx)
	require.NoError(t, err)
	require.Len(t, finalized.Encounters, 2)
	require.Equal(t, firstMapID, finalized.Encounters[0].Combat.MapID)
	require.Equal(t, secondMapID, finalized.Encounters[1].Combat.MapID)
}

func TestDerivedInstanceFightStartsNewInstance(t *testing.T) {
	t.Parallel()

	const (
		upperBossEntry uint32 = 61939
		lowerBossEntry uint32 = 61222
	)
	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	hostiles := make(map[uint32]instances.Identity)
	instances.LoadBosses(hostiles, map[uint32]string{
		upperBossEntry: "Keeper Gnarlmoon",
		lowerBossEntry: "Lord Blackwald II",
	})
	factory := &instances.CommonFactory{
		Name: "Tower of Karazhan",
		DerivedName: func(database.WoWFlavor) *instances.MultiInstanceZone {
			return instances.NewMultiInstanceZone(map[string][]uint32{
				"Upper Tower of Karazhan": {upperBossEntry},
				"Lower Tower of Karazhan": {lowerBossEntry},
			})
		},
		ZoneNames: []string{"tower of karazhan"},
		Hostiles: func(database.WoWFlavor) *identifier.Identifier {
			return identifier.NewIdentifier(hostiles)
		},
	}
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
		if !factory.MatchZone(z) {
			return nil
		}
		return factory.New(ctx, logger, db, z, database.WoWFlavor{})
	})

	seen := time.Date(2026, time.August, 30, 11, 0, 0, 0, time.UTC)
	state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen, Name: "tower of karazhan", InstanceID: 35}})
	player := guid.GUID(1)
	upperBoss := guid.GUID(0xF130000000000000 | uint64(upperBossEntry)<<24 | 1)
	lowerBoss := guid.GUID(0xF130000000000000 | uint64(lowerBossEntry)<<24 | 1)

	fight := func(boss guid.GUID, start time.Time) {
		t.Helper()
		require.NoError(t, state.Process(&messages.Damage{
			MessageBase: messages.Base(start), Caster: &player, Target: boss, Amount: 1,
		}))
		require.NoError(t, state.Process(&messages.Slain{
			MessageBase: messages.Base(start.Add(time.Second)), Victim: boss, Killer: &player,
		}))
	}

	fight(upperBoss, seen.Add(time.Minute))
	require.Len(t, state.Instances, 1)
	fight(lowerBoss, seen.Add(2*time.Minute))
	require.Len(t, state.Instances, 2)

	upper, err := state.Instances[0].Finalize(ctx)
	require.NoError(t, err)
	lower, err := state.Instances[1].Finalize(ctx)
	require.NoError(t, err)
	require.Equal(t, "Upper Tower of Karazhan", state.Instances[0].Name())
	require.Equal(t, "Lower Tower of Karazhan", state.Instances[1].Name())
	require.Len(t, upper.Encounters, 1)
	require.Equal(t, "Keeper Gnarlmoon", upper.Encounters[0].Name)
	require.Len(t, lower.Encounters, 1)
	require.Equal(t, "Lord Blackwald II", lower.Encounters[0].Name)
	require.NotEmpty(t, state.Instances[0].Events().Damage)
	require.NotEmpty(t, state.Instances[1].Events().Damage)
}

func TestVersionsApplyAcrossLogInstances(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, firstZone zone.Zone, db *unitdb.Units) *instances.Hookable {
		return instances.NewHookable(ctx, logger, db, firstZone, instances.InstanceParams{
			Name: firstZone.Name,
			MatchesZone: func(z zone.Zone) bool {
				return z.Name == firstZone.Name
			},
			Idf: identifier.NewIdentifier(map[uint32]instances.Identity{}),
		})
	})

	seen := time.Date(2026, 8, 25, 20, 0, 0, 0, time.UTC)
	state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen, Name: "Obsidian Sanctum"}})
	originalVersions := map[string]string{"addon": "0.6.0"}
	state.CurrentInstance.SetVersions(originalVersions, nil)
	state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen.Add(time.Hour), Name: "Naxxramas"}})

	versions := map[string]string{
		"addon":                     "0.7.0",
		"chronicle_companion_wotlk": "0.7.0",
		"wow":                       "3.3.5a",
	}
	require.NoError(t, state.Process(&messages.Versions{
		MessageBase: messages.Base(seen.Add(time.Hour + time.Minute)),
		Versions:    versions,
	}))

	state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen.Add(2 * time.Hour), Name: "Eye of Eternity"}})
	require.Len(t, state.Instances, 3)

	wantVersions := []map[string]string{originalVersions, versions, versions}
	for i, instance := range state.Instances {
		finalized, err := instance.Finalize(ctx)
		require.NoError(t, err)
		require.Equal(t, wantVersions[i], finalized.Versions)
	}
}

func TestRaidGroupTrackerAttachedToNewInstance(t *testing.T) {
	t.Parallel()

	const bossEntry uint32 = 900002
	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	hostiles := make(map[uint32]instances.Identity)
	instances.LoadBosses(hostiles, map[uint32]string{bossEntry: "Raid Group Test Boss"})
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, firstZone zone.Zone, db *unitdb.Units) *instances.Hookable {
		return instances.NewHookable(ctx, logger, db, firstZone, instances.InstanceParams{
			Name:        firstZone.Name,
			MatchesZone: func(z zone.Zone) bool { return z.Name == firstZone.Name },
			Idf:         identifier.NewIdentifier(hostiles),
		})
	})

	seen := time.Date(2026, time.August, 31, 20, 0, 0, 0, time.UTC)
	state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen, Name: "raid group test"}})

	player := guid.GUID(1)
	boss := guid.GUID(0xF130000000000000 | uint64(bossEntry)<<24 | 1)
	groups := [messages.RaidGroupCount][messages.RaidGroupSize]guid.GUID{}
	groups[0][0] = player
	require.NoError(t, state.Process(&messages.RaidGroup{
		MessageBase: messages.Base(seen.Add(time.Second)),
		Groups:      groups,
	}))
	require.NoError(t, state.Process(&messages.Damage{
		MessageBase: messages.Base(seen.Add(2 * time.Second)),
		Caster:      &player,
		Target:      boss,
		Amount:      1,
	}))
	require.NoError(t, state.Process(&messages.Slain{
		MessageBase: messages.Base(seen.Add(3 * time.Second)),
		Victim:      boss,
		Killer:      &player,
	}))

	finalized, err := state.CurrentInstance.Finalize(ctx)
	require.NoError(t, err)
	require.Len(t, finalized.RaidGroupSnapshots, 2)
	require.NotNil(t, finalized.RaidGroupSnapshots[0].EncounterID)
	require.Nil(t, finalized.RaidGroupSnapshots[1].EncounterID)
	require.Equal(t, player, finalized.RaidGroupSnapshots[0].Composition[0][0])

	payload := state.CurrentInstance.Events().RaidGroup
	_, consumed := protowire.ConsumeString(payload)
	require.Positive(t, consumed)
	payload = payload[consumed:]
	firstTimestamp, consumed := protowire.ConsumeVarint(payload)
	require.Positive(t, consumed)
	payload = payload[consumed:]
	count, consumed := protowire.ConsumeVarint(payload)
	require.Positive(t, consumed)
	payload = payload[consumed:]
	dataLength, consumed := protowire.ConsumeVarint(payload)
	require.Positive(t, consumed)
	payload = payload[consumed:]
	require.Equal(t, uint64(seen.Add(2*time.Second).UnixMilli()), firstTimestamp)
	require.Equal(t, uint64(1), count)
	require.Equal(t, int(dataLength), len(payload))

	messageLength, consumed := protowire.ConsumeVarint(payload)
	require.Positive(t, consumed)
	payload = payload[consumed:]
	require.Equal(t, int(messageLength), len(payload))
	var event chronicleproto.RaidGroup
	require.NoError(t, proto.Unmarshal(payload, &event))
	require.True(t, event.Meta.IsSynthetic)
	require.Zero(t, event.Meta.OffsetMilli)
	require.Len(t, event.GroupMemberGuids, messages.RaidGroupCount*messages.RaidGroupSize)
	require.Equal(t, player.String(), event.GroupMemberGuids[0])
}

func TestSameSizeModeChangesDoNotSplitInstance(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
		return instances.NewHookable(ctx, logger, db, z, instances.InstanceParams{Name: "Icecrown Citadel", MatchesZone: func(other zone.Zone) bool { return other.Name == z.Name }, Idf: identifier.NewIdentifier(map[uint32]instances.Identity{})})
	})
	z := zone.Zone{Name: "icecrown citadel", InstanceType: "raid", IsInstance: true, MaxPlayers: 25, DifficultyIndex: 2, DifficultyName: "25 Player"}
	state.Zone(messages.Zone{Zone: z})
	first := state.CurrentInstance
	for _, index := range []int{4, 2} {
		z.DifficultyIndex = index
		state.Zone(messages.Zone{Zone: z})
		require.Same(t, first, state.CurrentInstance)
		require.Equal(t, index, first.CurrentZone.DifficultyIndex)
	}
	for _, dynamic := range []int{1, 0} {
		z.DynamicDifficulty = dynamic
		state.Zone(messages.Zone{Zone: z})
		require.Same(t, first, state.CurrentInstance)
		require.Equal(t, dynamic, first.CurrentZone.DynamicDifficulty)
	}
	require.Len(t, state.Instances, 1)
	z.MaxPlayers = 10
	z.DifficultyIndex = 1
	state.Zone(messages.Zone{Zone: z})
	require.Len(t, state.Instances, 2)
	require.NotSame(t, first, state.CurrentInstance)
}

func TestInstanceCatalogueIncludesMetadataOnlyAndOutOfCombatMessages(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
		return instances.NewHookable(ctx, logger, db, z, instances.InstanceParams{Name: z.Name, MatchesZone: func(other zone.Zone) bool { return other.Name == z.Name }, Idf: identifier.NewIdentifier(map[uint32]instances.Identity{})})
	})
	at := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	state.Zone(messages.Zone{Zone: zone.Zone{Name: "first", Seen: at}})
	first := state.CurrentInstance
	vehicle := guid.GUID(0xF150000123000001)
	controller, member := guid.GUID(1), guid.GUID(2)
	group := &messages.RaidGroup{MessageBase: messages.Base(at)}
	group.Groups[0][0] = member
	require.NoError(t, state.Process(group))
	require.NoError(t, state.Process(&messages.VehicleControl{MessageBase: messages.Base(at), VehicleGUID: vehicle, ControllerGUID: controller}))
	require.NoError(t, state.Process(&messages.UnitTarget{MessageBase: messages.Base(at), Unit: controller, Target: &vehicle}))
	state.Zone(messages.Zone{Zone: zone.Zone{Name: "second", Seen: at.Add(time.Minute)}})
	second := state.CurrentInstance
	other := guid.GUID(0xF130000555000001)
	require.NoError(t, state.Process(&messages.UnitTarget{MessageBase: messages.Base(at.Add(time.Minute)), Unit: other}))
	result, err := first.Finalize(ctx)
	require.NoError(t, err)
	require.Empty(t, result.Encounters)
	require.ElementsMatch(t, []guid.GUID{vehicle, controller, member}, result.PersistedUnits)
	secondResult, err := second.Finalize(ctx)
	require.NoError(t, err)
	require.Equal(t, []guid.GUID{other}, secondResult.PersistedUnits)
}

func TestScarletMonasteryWingSplit(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name          string
		firstBoss     uint32
		entry         uint32
		boundaryName  string
		activeTrash   bool
		wantFirstWing string
		wantNextWing  string
	}{
		{name: "explicit individual boss", firstBoss: 3975, entry: 3977, boundaryName: "High Inquisitor Whitemane", wantFirstWing: "Armory", wantNextWing: "Cathedral"},
		{name: "explicit grouped boss", firstBoss: 3975, entry: 3977, boundaryName: "Mograine & Whitemane", wantFirstWing: "Armory", wantNextWing: "Cathedral"},
		{name: "explicit boss during shared trash", firstBoss: 3975, entry: 3977, boundaryName: "High Inquisitor Whitemane", activeTrash: true, wantFirstWing: "Armory", wantNextWing: "Cathedral"},
		{name: "explicit same wing", firstBoss: 3975, entry: 3975, boundaryName: "Herod", wantFirstWing: "Armory", wantNextWing: "Armory"},
		{name: "unknown boundary", firstBoss: 3975, entry: 3975, boundaryName: "Unknown encounter", wantFirstWing: "Armory", wantNextWing: "Armory"},
		{name: "centurion", firstBoss: 3975, entry: 4301, wantFirstWing: "Armory", wantNextWing: "Cathedral"},
		{name: "champion", firstBoss: 3975, entry: 4302, wantFirstWing: "Armory", wantNextWing: "Cathedral"},
		{name: "wizard", firstBoss: 3975, entry: 4300, wantFirstWing: "Armory", wantNextWing: "Cathedral"},
		{name: "conjuror", firstBoss: 4542, entry: 4297, wantFirstWing: "Cathedral", wantNextWing: "Armory"},
		{name: "evoker", firstBoss: 4542, entry: 4289, wantFirstWing: "Cathedral", wantNextWing: "Armory"},
		{name: "guardsman", firstBoss: 4542, entry: 4290, wantFirstWing: "Cathedral", wantNextWing: "Armory"},
		{name: "shared myrmidon", firstBoss: 3975, entry: 4295, wantFirstWing: "Armory", wantNextWing: "Armory"},
		{name: "shared defender", firstBoss: 3975, entry: 4298, wantFirstWing: "Armory", wantNextWing: "Armory"},
		{name: "shared monk", firstBoss: 3975, entry: 4540, wantFirstWing: "Armory", wantNextWing: "Armory"},
		{name: "shared chaplain", firstBoss: 3975, entry: 4299, wantFirstWing: "Armory", wantNextWing: "Armory"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			ctx := context.Background()
			logger := slog.New(slog.NewTextHandler(io.Discard, nil))
			flavor := database.WoWFlavor{database.FlavorVanilla}
			factory := instances.AllScarletMonasteryFactory
			state := NewWithInstanceResolver(ctx, logger, flavor, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
				return factory.New(ctx, logger, db, z, flavor)
			})
			seen := time.Date(2026, time.November, 27, 13, 0, 0, 0, time.UTC)
			state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen, Name: "Scarlet Monastery", InstanceID: 189, MapID: 189}})
			player := guid.GUID(1)
			boss := guid.GUID(0xF130000000000000 | uint64(tc.firstBoss)<<24 | 1)
			target := guid.GUID(0xF130000000000000 | uint64(tc.entry)<<24 | 2)
			require.NoError(t, state.Process(&messages.Damage{
				MessageBase: messages.Base(seen), Caster: &player, Target: boss, Amount: 1,
			}))
			require.NoError(t, state.Process(&messages.Slain{
				MessageBase: messages.Base(seen.Add(time.Second)), Victim: boss, Killer: &player,
			}))
			require.Len(t, state.Instances, 1)

			wantCount := 1
			if tc.wantNextWing != tc.wantFirstWing {
				wantCount = 2
			}
			if tc.activeTrash {
				sharedTrash := guid.GUID(0xF130000000000000 | uint64(4295)<<24 | 3)
				require.NoError(t, state.Process(&messages.Damage{
					MessageBase: messages.Base(seen.Add(30 * time.Second)), Caster: &player, Target: sharedTrash, Amount: 1,
				}))
				require.True(t, state.CurrentInstance.FightActive())
			}
			if tc.boundaryName != "" {
				require.NoError(t, state.Process(&messages.EncounterBoundary{
					MessageBase: messages.Base(seen.Add(time.Minute)), Active: true,
					EncounterID: 450, Name: tc.boundaryName, InstanceID: 189,
				}))
				// The split must happen on the boundary, not on later boss damage.
				require.Len(t, state.Instances, wantCount)
			}
			require.NoError(t, state.Process(&messages.Damage{
				MessageBase: messages.Base(seen.Add(time.Minute + time.Second)), Caster: &player, Target: target, Amount: 1,
			}))
			require.Len(t, state.Instances, wantCount)
			require.Same(t, state.Instances[wantCount-1], state.CurrentInstance)
			if tc.boundaryName != "" {
				success := true
				require.NoError(t, state.Process(&messages.EncounterBoundary{
					MessageBase: messages.Base(seen.Add(time.Minute + 2*time.Second)),
					EncounterID: 450, Name: tc.boundaryName, InstanceID: 189, Success: &success,
				}))
				require.Same(t, state.Instances[wantCount-1], state.CurrentInstance)
			} else {
				require.NoError(t, state.Process(&messages.Slain{
					MessageBase: messages.Base(seen.Add(time.Minute + 2*time.Second)), Victim: target, Killer: &player,
				}))
			}
			for _, inst := range state.Instances {
				_, err := inst.Finalize(ctx)
				require.NoError(t, err)
			}
			require.Equal(t, "Scarlet Monastery "+tc.wantFirstWing, state.Instances[0].Name())
			require.Equal(t, "Scarlet Monastery "+tc.wantNextWing, state.Instances[wantCount-1].Name())
		})
	}
}

func TestRealmAliasDuringInstance(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	state := NewWithInstanceResolver(ctx, logger, database.WoWFlavor{}, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
		return instances.NewHookable(ctx, logger, db, z, instances.InstanceParams{
			Name: z.Name, MatchesZone: func(other zone.Zone) bool { return other.Name == z.Name },
			Idf: identifier.NewIdentifier(map[uint32]instances.Identity{}),
		})
	})
	const primary = "Moonwell x5"
	const alias = "Moonwell x5 VPN-EST"
	state.SeedRealm(primary, []string{alias})
	seen := time.Unix(1000, 0)
	state.Zone(messages.Zone{Zone: zone.Zone{Seen: seen, Name: "Ulduar", IsInstance: true, InstanceType: "raid"}})
	require.NotNil(t, state.CurrentInstance)
	header := func(name string) error {
		return state.Process(&messages.Realm{MessageBase: messages.Base(seen), Info: realm.Info{RealmName: name, Seen: seen, Build: 12340}})
	}
	for _, name := range []string{alias, primary, "moonwell x5 vpn-est"} {
		require.NoError(t, header(name))
		require.Equal(t, primary, state.CurrentRealm.RealmName)
		require.Equal(t, 12340, state.CurrentRealm.Build)
	}
	require.ErrorContains(t, header("Moonwell x10"), "realm name changed")
}
