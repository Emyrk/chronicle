package instances

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounterevents"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/instancehook"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/common/vehicles"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func creatureGUID(entry uint32, seed uint32) guid.GUID {
	return guid.GUID(0xF130000000000000 | uint64(entry&0xFFFFFF)<<24 | uint64(seed&0xFFFFFF))
}

func objectGUID(entry uint32, seed uint32) guid.GUID {
	return guid.GUID(0xF110000000000000 | uint64(entry&0xFFFFFF)<<24 | uint64(seed&0xFFFFFF))
}

const finalizeTestBossEntry uint32 = 900001

type finalizeLifecycleHook struct {
	instancehook.BaseHook
	calls        []string
	timeoutCount int
	cancel       context.CancelFunc
}

func (h *finalizeLifecycleHook) ProcessMessage(_ bool, _ uuid.UUID, m messages.Message) error {
	if _, ok := m.(*messages.Timeout); ok {
		h.timeoutCount++
		h.calls = append(h.calls, "timeout")
		if h.cancel != nil {
			h.cancel()
		}
	}
	return nil
}

func (h *finalizeLifecycleHook) FightEnded(_ uuid.UUID, _ messages.Message) {
	h.calls = append(h.calls, "fight-ended")
}

func (h *finalizeLifecycleHook) Finalize(context.Context) error {
	h.calls = append(h.calls, "finalize")
	return nil
}

func newFinalizeTestHookable(t *testing.T, extraHooks ...instancehook.Hook) *Hookable {
	t.Helper()

	hostiles := make(map[uint32]Identity)
	LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss"})
	return newFinalizeTestHookableWithHostiles(t, hostiles, extraHooks...)
}

func newFinalizeTestHookableWithHostiles(t *testing.T, hostiles map[uint32]Identity, extraHooks ...instancehook.Hook) *Hookable {
	t.Helper()
	return newFinalizeTestHookableWithContext(t, context.Background(), hostiles, extraHooks...)
}

func newFinalizeTestHookableWithContext(t *testing.T, ctx context.Context, hostiles map[uint32]Identity, extraHooks ...instancehook.Hook) *Hookable {
	t.Helper()

	flavor, _ := parsectx.Flavor(ctx)
	return NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{Name: "test instance"}, InstanceParams{
		Name:       "Test Instance",
		Idf:        identifier.NewIdentifier(hostiles),
		ExtraHooks: extraHooks,
	})
}

func startFinalizeTestFight(t *testing.T, h *Hookable, at time.Time) (guid.GUID, guid.GUID) {
	t.Helper()

	player := guid.GUID(1)
	boss := creatureGUID(finalizeTestBossEntry, 1)
	require.NoError(t, h.Process(&messages.Damage{
		MessageBase: messages.Base(at),
		Caster:      &player,
		Target:      boss,
		Amount:      1,
	}))
	require.NotNil(t, h.currentFight)
	require.True(t, h.currentFight.active())
	return player, boss
}

func TestFightStartSplitterEndsOpenHostilePeriodAndAllowsRestart(t *testing.T) {
	t.Parallel()

	const (
		trashEntry    uint32 = 900002
		splitterEntry uint32 = 900003
	)

	hostiles := make(map[uint32]Identity)
	LoadAdds(hostiles, map[uint32]string{trashEntry: "Lingering Trash"})
	LoadBosses(hostiles, map[uint32]string{splitterEntry: "Fight Splitter"})
	h := newFinalizeTestHookableWithHostiles(t, hostiles)
	h.Characters = characters.NewCharacters(h.units, []characters.CharacterFactory{
		func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
			entry, ok := id.GetEntry()
			if !ok || entry != splitterEntry {
				return nil, false
			}
			return characters.NewStartsNewFight(characters.NewCommonCharacter(id, all)), true
		},
	}, h.Identifier)

	base := time.Date(2026, time.October, 14, 12, 0, 0, 0, time.UTC)
	player := guid.GUID(1)
	trash := creatureGUID(trashEntry, 1)
	splitter := creatureGUID(splitterEntry, 1)

	require.NoError(t, h.Process(&messages.Damage{
		MessageBase: messages.Base(base),
		Caster:      &player,
		Target:      trash,
		Amount:      1,
	}))

	splitAt := base.Add(time.Second)
	require.NoError(t, h.Process(&messages.Damage{
		MessageBase: messages.Base(splitAt),
		Caster:      &player,
		Target:      splitter,
		Amount:      1,
	}))

	require.Len(t, h.completedFights, 1)
	previousActivity := h.completedFights[0].Hostiles[trash].Activity
	require.Len(t, previousActivity, 1)
	require.Equal(t, splitAt, previousActivity[0].End.Timestamp.Date())
	require.Equal(t, period.EndStateReset, previousActivity[0].EndState)

	trashCharacter, ok := h.Characters.Get(trash)
	require.True(t, ok)
	trashPeriod, ok := trashCharacter.CurrentPeriod()
	require.True(t, ok)
	require.False(t, trashPeriod.IsActive())

	require.True(t, h.currentFight.active())
	require.Equal(t, splitAt, h.currentFight.Start.Timestamp.Date())
	require.Contains(t, h.currentFight.ActiveHostiles, splitter)
	require.NotContains(t, h.currentFight.ActiveHostiles, trash)

	restartAt := splitAt.Add(time.Second)
	require.NoError(t, h.Process(&messages.Damage{
		MessageBase: messages.Base(restartAt),
		Caster:      &player,
		Target:      trash,
		Amount:      1,
	}))

	require.Contains(t, h.currentFight.ActiveHostiles, trash)
	require.Len(t, trashCharacter.Periods(), 2)
	restartedPeriod, ok := trashCharacter.CurrentPeriod()
	require.True(t, ok)
	require.True(t, restartedPeriod.IsActive())
	require.Equal(t, restartAt, restartedPeriod.Start.Timestamp.Date())
}

func indexOfCall(calls []string, want string) int {
	for i, call := range calls {
		if call == want {
			return i
		}
	}
	return -1
}

// TestFinalize_King_AllAddsKilled_BossAbsent_IsWipe tests the scenario where
// chess-piece adds are killed but the King boss (entry 59967) never appeared in
// the fight. The adds' EncounterNameFn declares boss 59967 as required via
// bossesRequired, so this should be classified as a wipe.
//
// Known bug: the kill-type logic in Finalize does not check aBossRemains when
// all present hostiles are slain (len(Timeouts)==0, Slain>0). It currently
// returns KillTypeClean instead of KillTypeWipe.
func TestFinalize_King_AllAddsKilled_BossAbsent_IsWipe(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	player := guid.GUID(0x1)

	// Only adds — King (59967) is NOT in the fight.
	// Their EncounterNameFn declares boss 59967 as required.
	pawnGUID := creatureGUID(59972, 1)
	queenGUID := creatureGUID(59953, 2)

	startMsg := &messages.Damage{
		MessageBase: messages.Base(base),
		Caster:      &player,
		Target:      pawnGUID,
		Amount:      1,
	}

	slainMoment := func(ts time.Time) *period.Moment {
		return &period.Moment{
			Timestamp: &messages.Slain{
				MessageBase: messages.Base(ts),
				Victim:      pawnGUID,
				Killer:      &player,
			},
			Reason: "slain",
		}
	}

	startMoment := &period.Moment{Timestamp: startMsg, Reason: "damage"}

	fight := encounter.Fight{
		EncounterID: uuid.New(),
		Hostiles: map[guid.GUID]encounter.CharacterFight{
			pawnGUID: {
				ID: pawnGUID,
				Activity: []period.Period{{
					Start:    startMoment,
					End:      slainMoment(base.Add(30 * time.Second)),
					EndState: period.EndStateSlain,
				}},
			},
			queenGUID: {
				ID: queenGUID,
				Activity: []period.Period{{
					Start:    startMoment,
					End:      slainMoment(base.Add(45 * time.Second)),
					EndState: period.EndStateSlain,
				}},
			},
		},
		PlayerDeaths: []messages.Message{startMsg}, // player died → wipe not reset
		Start:        base,
		End:          base.Add(45 * time.Second),
	}

	hostiles := TowerOfKarazhanHostiles()
	h := &Hookable{
		Identifier:      identifier.NewIdentifier(hostiles),
		units:           unitdb.New(database.WoWFlavor{}),
		completedFights: []encounter.Fight{fight},
	}

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)

	enc := result.Encounters[0]
	require.Equal(t, "King", enc.Name)
	require.True(t, enc.Boss, "EncounterNameFn marks this as a boss fight")
	require.Equal(t, encounter.KillTypeWipe, enc.KillType,
		"adds dead + boss required but absent + player deaths = wipe")
}

func TestFinalizeIncludesNamedNeverActiveUnitsForPersistence(t *testing.T) {
	t.Parallel()

	db := unitdb.New(database.WoWFlavor{})
	idf := identifier.NewIdentifier(map[uint32]identifier.Identity{})
	sifID := creatureGUID(33196, 1)
	plainID := creatureGUID(30084, 1)
	chars := characters.NewCharacters(db, []characters.CharacterFactory{
		func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
			switch id {
			case sifID:
				return characters.NewNamedNeverActive(id, all, "Sif"), true
			case plainID:
				return characters.NewNeverActive(id), true
			default:
				return nil, false
			}
		},
	}, idf)
	_, _ = chars.Add(sifID, time.Time{})
	_, _ = chars.Add(plainID, time.Time{})

	h := &Hookable{
		Identifier: idf,
		units:      db,
		Characters: chars,
	}
	h.ObserveUnits(&messages.Unit{Info: unitinfo.Info{Guid: sifID}})
	h.ObserveUnits(&messages.Unit{Info: unitinfo.Info{Guid: plainID}})
	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.ElementsMatch(t, []guid.GUID{sifID, plainID}, result.PersistedUnits)
}

func TestFinalizePersistsOwnedUnitInfoWithoutChangingCharacterFallback(t *testing.T) {
	t.Parallel()

	db := unitdb.New(database.WoWFlavor{})
	idf := identifier.NewIdentifier(map[uint32]identifier.Identity{})
	chars := characters.NewCharacters(db, nil, idf)
	petID := guid.GUID(0xF1400234DC000005)
	totemID := creatureGUID(7424, 1)
	trapID := objectGUID(164839, 1)
	unownedID := creatureGUID(12345, 1)
	ownerID := guid.GUID(0x000000003B9BC56F)
	for _, info := range []unitinfo.Info{
		{Guid: petID, Name: "Sproutling", CanCooperate: true, Owner: &ownerID},
		{Guid: totemID, Name: "Fire Resistance Totem", CanCooperate: true, Owner: &ownerID},
		{Guid: trapID, Name: "Explosive Trap", CanCooperate: true, Owner: &ownerID},
		{Guid: unownedID, Name: "Unowned Creature"},
	} {
		db.Update(info)
	}

	char, added := chars.Add(petID, time.Time{})
	require.True(t, added)
	require.IsType(t, &characters.Common{}, char)

	h := &Hookable{
		Identifier: idf,
		units:      db,
		Characters: chars,
	}
	for _, id := range []guid.GUID{trapID, totemID, petID} {
		info, _ := db.Get(id)
		h.ObserveUnits(&messages.Unit{Info: info})
	}
	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.ElementsMatch(t, []guid.GUID{ownerID, trapID, totemID, petID}, result.PersistedUnits)
	require.NotContains(t, result.UnitCategories, unownedID, "shared metadata is not instance membership")
	require.False(t, char.IsActive())
}

func TestFinalize_InconsistentHostileIDMapping_ReturnsError(t *testing.T) {
	t.Parallel()

	realGUID := creatureGUID(59972, 1)
	wrongGUID := creatureGUID(59972, 2)
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	startMsg := &messages.Damage{
		MessageBase: messages.Base(base),
		Amount:      1,
	}

	h := &Hookable{
		Identifier: identifier.NewIdentifier(TowerOfKarazhanHostiles()),
		units:      unitdb.New(database.WoWFlavor{}),
		completedFights: []encounter.Fight{{
			EncounterID: uuid.New(),
			Hostiles: map[guid.GUID]encounter.CharacterFight{
				wrongGUID: {
					ID: realGUID,
					Activity: []period.Period{{
						Start:    &period.Moment{Timestamp: startMsg, Reason: "damage"},
						End:      &period.Moment{Timestamp: startMsg, Reason: "damage"},
						EndState: period.EndStateTimeout,
					}},
				},
			},
			Start: base,
			End:   base,
		}},
	}

	result, err := h.Finalize(context.Background())
	require.Nil(t, result)
	require.Error(t, err)
	require.Contains(t, err.Error(), "inconsistent hostile ID mapping")
}

func TestFinalize_AQ40OuroSpawnerNamesOuro(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	spawnerGUID := creatureGUID(15957, 1)
	startMsg := &messages.SpellGo{
		MessageBase: messages.Base(base),
		Caster:      spawnerGUID,
	}
	endMsg := &messages.SpellGo{
		MessageBase: messages.Base(base.Add(20 * time.Second)),
		Caster:      spawnerGUID,
	}

	h := &Hookable{
		Identifier: identifier.NewIdentifier(TempleOfAhnQirajHostiles()),
		units:      unitdb.New(database.WoWFlavor{}),
		completedFights: []encounter.Fight{{
			EncounterID: uuid.New(),
			Hostiles: map[guid.GUID]encounter.CharacterFight{
				spawnerGUID: {
					ID: spawnerGUID,
					Activity: []period.Period{{
						Start:    &period.Moment{Timestamp: startMsg, Reason: "creature spell"},
						End:      &period.Moment{Timestamp: endMsg, Reason: "creature spell"},
						EndState: period.EndStateTimeout,
					}},
				},
			},
			Start: base,
			End:   base.Add(20 * time.Second),
		}},
	}

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Equal(t, "Ouro", result.Encounters[0].Name)
}

func TestFinalize_AQ40PrefersEarliestNamedHostile(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	skeramGUID := creatureGUID(15263, 1)
	ouroGUID := creatureGUID(15517, 2)

	skeramStartMsg := &messages.SpellGo{
		MessageBase: messages.Base(base),
		Caster:      skeramGUID,
	}
	skeramEndMsg := &messages.SpellGo{
		MessageBase: messages.Base(base.Add(30 * time.Second)),
		Caster:      skeramGUID,
	}
	ouroStartMsg := &messages.SpellGo{
		MessageBase: messages.Base(base.Add(2 * time.Minute)),
		Caster:      ouroGUID,
	}
	ouroEndMsg := &messages.SpellGo{
		MessageBase: messages.Base(base.Add(3 * time.Minute)),
		Caster:      ouroGUID,
	}

	h := &Hookable{
		Identifier: identifier.NewIdentifier(TempleOfAhnQirajHostiles()),
		units:      unitdb.New(database.WoWFlavor{}),
		completedFights: []encounter.Fight{{
			EncounterID: uuid.New(),
			Hostiles: map[guid.GUID]encounter.CharacterFight{
				ouroGUID: {
					ID: ouroGUID,
					Activity: []period.Period{{
						Start:    &period.Moment{Timestamp: ouroStartMsg, Reason: "creature spell"},
						End:      &period.Moment{Timestamp: ouroEndMsg, Reason: "creature spell"},
						EndState: period.EndStateTimeout,
					}},
				},
				skeramGUID: {
					ID: skeramGUID,
					Activity: []period.Period{{
						Start:    &period.Moment{Timestamp: skeramStartMsg, Reason: "creature spell"},
						End:      &period.Moment{Timestamp: skeramEndMsg, Reason: "creature spell"},
						EndState: period.EndStateTimeout,
					}},
				},
			},
			Start: base,
			End:   base.Add(3 * time.Minute),
		}},
	}

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Equal(t, "The Prophet Skeram", result.Encounters[0].Name)
	require.Equal(t, types.EncounterTypeBOSS, result.Encounters[0].Type)
}

func TestHookableFinalize_DrainsActiveFightAsReset(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	h := newFinalizeTestHookable(t)
	_, boss := startFinalizeTestFight(t, h, base)

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Equal(t, encounter.KillTypeReset, result.Encounters[0].KillType)
	require.Contains(t, result.Encounters[0].Remaining, boss)

	activity := result.Encounters[0].Combat.Hostiles[boss].Activity
	require.Len(t, activity, 1)
	require.Equal(t, period.EndStateTimeout, activity[0].EndState)
	require.Equal(t, base.Add(characters.InactivityTimeout), activity[0].End.Timestamp.Date())
	require.Equal(t, base.Add(62*time.Second), h.lastProcessedAt)
}

func TestHookableFinalize_DrainsActiveFightAsWipe(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	h := newFinalizeTestHookable(t)
	player, boss := startFinalizeTestFight(t, h, base)
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(10 * time.Second)),
		Victim:      player,
		Killer:      &boss,
	}))

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Equal(t, encounter.KillTypeWipe, result.Encounters[0].KillType)
	require.Len(t, result.Encounters[0].Combat.PlayerDeaths, 1)
}

func TestHookableFinalize_DrainRunsNormalLifecycleOnce(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	hook := &finalizeLifecycleHook{}
	h := newFinalizeTestHookable(t, hook)
	_, _ = startFinalizeTestFight(t, h, base)

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Positive(t, hook.timeoutCount)
	require.Equal(t, 1, countCall(hook.calls, "fight-ended"))
	require.Equal(t, 1, countCall(hook.calls, "finalize"))
	require.Less(t, indexOfCall(hook.calls, "fight-ended"), indexOfCall(hook.calls, "finalize"))
	require.Nil(t, h.currentFight)

	_, err = h.Finalize(context.Background())
	require.ErrorContains(t, err, "finalization already started")
	require.Equal(t, 1, countCall(hook.calls, "fight-ended"))
	require.Equal(t, 1, countCall(hook.calls, "finalize"))
	require.ErrorContains(t, h.Process(messages.TimedOut(base.Add(time.Hour))), "after instance finalization started")
}

func TestHookableFinalize_DrainHonorsCanceledContext(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	hook := &finalizeLifecycleHook{}
	h := newFinalizeTestHookable(t, hook)
	_, _ = startFinalizeTestFight(t, h, base)

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	result, err := h.Finalize(ctx)
	require.Nil(t, result)
	require.ErrorIs(t, err, context.Canceled)
	require.Zero(t, hook.timeoutCount)
}

func TestHookableFinalize_DrainStopsWhenContextCanceled(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	ctx, cancel := context.WithCancel(context.Background())
	hook := &finalizeLifecycleHook{cancel: cancel}
	h := newFinalizeTestHookable(t, hook)
	_, _ = startFinalizeTestFight(t, h, base)

	result, err := h.Finalize(ctx)
	require.Nil(t, result)
	require.ErrorIs(t, err, context.Canceled)
	require.Equal(t, 1, hook.timeoutCount)
}

func TestHookableFinalize_DoesNotTickCompletedFight(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	hook := &finalizeLifecycleHook{}
	h := newFinalizeTestHookable(t, hook)
	player, boss := startFinalizeTestFight(t, h, base)
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(base.Add(10 * time.Second)),
		Victim:      boss,
		Killer:      &player,
	}))
	require.Nil(t, h.currentFight)

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	require.Equal(t, encounter.KillTypeClean, result.Encounters[0].KillType)
	require.Zero(t, hook.timeoutCount)
	require.Equal(t, 1, countCall(hook.calls, "fight-ended"))
}

func TestHookableFinalize_UsesPerInstanceLastProcessedTimestamp(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	first := newFinalizeTestHookable(t)
	second := newFinalizeTestHookable(t)
	_, firstBoss := startFinalizeTestFight(t, first, base)
	_, secondBoss := startFinalizeTestFight(t, second, base.Add(3*time.Hour))

	firstResult, err := first.Finalize(context.Background())
	require.NoError(t, err)
	secondResult, err := second.Finalize(context.Background())
	require.NoError(t, err)

	firstActivity := firstResult.Encounters[0].Combat.Hostiles[firstBoss].Activity
	secondActivity := secondResult.Encounters[0].Combat.Hostiles[secondBoss].Activity
	require.Equal(t, base.Add(characters.InactivityTimeout), firstActivity[0].End.Timestamp.Date())
	require.Equal(t, base.Add(3*time.Hour+characters.InactivityTimeout), secondActivity[0].End.Timestamp.Date())
}

func TestForeverBossDeathEndsExplicitEncounterAndIgnoresLaterBoundaryEnd(t *testing.T) {
	t.Parallel()

	for _, format := range []database.LogFormat{database.LogFormatV9Cleu, database.LogFormatV22Cleu} {
		t.Run(string(format), func(t *testing.T) {
			t.Parallel()

			hostiles := make(map[uint32]Identity)
			LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss"})
			ctx := parsectx.With(context.Background(), parsectx.Context{
				Flavor: database.WoWFlavor{database.FlavorWoWForever},
				Format: format,
			})
			h := newFinalizeTestHookableWithContext(t, ctx, hostiles)
			base := time.Date(2026, time.September, 23, 15, 55, 38, 0, time.UTC)
			require.NoError(t, h.Process(&messages.EncounterBoundary{
				MessageBase: messages.Base(base),
				Active:      true,
				EncounterID: 590,
				Name:        "Final Boss",
			}))
			player, boss := startFinalizeTestFight(t, h, base.Add(time.Second))

			death := base.Add(33 * time.Second)
			require.NoError(t, h.Process(&messages.Slain{
				MessageBase: messages.Base(death),
				Victim:      boss,
				Killer:      &player,
			}))
			require.Nil(t, h.currentFight)
			require.Len(t, h.completedFights, 1)
			require.Equal(t, death, h.completedFights[0].End)

			success := true
			require.True(t, h.HasExplicitEncounter(590), "the later boundary end must still route to this instance")
			require.NoError(t, h.Process(&messages.EncounterBoundary{
				MessageBase: messages.Base(base.Add(18 * time.Minute)),
				Active:      false,
				EncounterID: 590,
				Name:        "Final Boss",
				Success:     &success,
			}))
			require.Len(t, h.completedFights, 1)
			require.False(t, h.HasExplicitEncounter(590))

			enc, err := h.fightEncounter(h.completedFights[0])
			require.NoError(t, err)
			require.Equal(t, encounter.KillTypeClean, enc.KillType)
		})
	}
}

func TestForeverSuccessfulBoundaryImmediatelyBeforeBossDeathDoesNotSplitFight(t *testing.T) {
	t.Parallel()

	for _, format := range []database.LogFormat{database.LogFormatV9Cleu, database.LogFormatV22Cleu} {
		t.Run(string(format), func(t *testing.T) {
			t.Parallel()

			hostiles := make(map[uint32]Identity)
			LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss"})
			ctx := parsectx.With(context.Background(), parsectx.Context{
				Flavor: database.WoWFlavor{database.FlavorWoWForever},
				Format: format,
			})
			h := newFinalizeTestHookableWithContext(t, ctx, hostiles)
			base := time.Date(2026, time.October, 14, 22, 23, 59, 845_000_000, time.UTC)
			require.NoError(t, h.Process(&messages.EncounterBoundary{
				MessageBase: messages.Base(base),
				Active:      true,
				EncounterID: 590,
				Name:        "Final Boss",
			}))
			player, boss := startFinalizeTestFight(t, h, base)

			boundaryEnd := base.Add(31*time.Second + 633*time.Millisecond)
			success := true
			require.NoError(t, h.Process(&messages.EncounterBoundary{
				MessageBase: messages.Base(boundaryEnd),
				Active:      false,
				EncounterID: 590,
				Name:        "Final Boss",
				Success:     &success,
			}))
			require.NotNil(t, h.currentFight)
			require.True(t, h.currentFight.active())
			require.Empty(t, h.completedFights)

			killingBlow := boundaryEnd.Add(time.Millisecond)
			require.NoError(t, h.Process(&messages.Damage{
				MessageBase: messages.Base(killingBlow),
				Caster:      &player,
				Target:      boss,
				Amount:      9,
				Overkill:    4,
			}))
			death := boundaryEnd.Add(16 * time.Millisecond)
			require.NoError(t, h.Process(&messages.Slain{
				MessageBase: messages.Base(death),
				Victim:      boss,
				Killer:      &player,
			}))

			require.Nil(t, h.currentFight)
			require.Nil(t, h.deferredEncounterEnd)
			require.Len(t, h.completedFights, 1)
			require.Equal(t, death, h.completedFights[0].End)
			require.False(t, h.HasExplicitEncounter(590))
		})
	}
}

func TestForeverDeferredBoundaryFallsBackWhenBossDeathDoesNotFollow(t *testing.T) {
	t.Parallel()

	hostiles := make(map[uint32]Identity)
	LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss"})
	ctx := parsectx.With(context.Background(), parsectx.Context{
		Flavor: database.WoWFlavor{database.FlavorWoWForever},
		Format: database.LogFormatV22Cleu,
	})
	h := newFinalizeTestHookableWithContext(t, ctx, hostiles)
	base := time.Date(2026, time.October, 14, 22, 23, 59, 845_000_000, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base),
		Active:      true,
		EncounterID: 590,
		Name:        "Final Boss",
	}))
	_, _ = startFinalizeTestFight(t, h, base)

	boundaryEnd := base.Add(30 * time.Second)
	success := true
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(boundaryEnd),
		Active:      false,
		EncounterID: 590,
		Name:        "Final Boss",
		Success:     &success,
	}))
	require.NotNil(t, h.deferredEncounterEnd)

	require.NoError(t, h.Process(messages.TimedOut(boundaryEnd.Add(bossDeathEncounterEndGrace+time.Millisecond))))
	require.Nil(t, h.deferredEncounterEnd)
	require.Nil(t, h.currentFight)
	require.Len(t, h.completedFights, 1)
	require.Equal(t, boundaryEnd, h.completedFights[0].End)
}

func TestBossDeathEndIsLimitedToForeverV9AndV22(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name   string
		flavor database.WoWFlavor
		format database.LogFormat
	}{
		{
			name:   "forever hermes proxy",
			flavor: database.WoWFlavor{database.FlavorWoWForever},
			format: database.LogFormatHermesproxy1142Cc,
		},
		{
			name:   "non-forever v9",
			flavor: database.WoWFlavor{database.FlavorVanilla},
			format: database.LogFormatV9Cleu,
		},
		{
			name:   "non-forever v22",
			flavor: database.WoWFlavor{database.FlavorVanilla},
			format: database.LogFormatV22Cleu,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			hostiles := make(map[uint32]Identity)
			LoadBosses(hostiles, map[uint32]string{finalizeTestBossEntry: "Final Boss"})
			ctx := parsectx.With(context.Background(), parsectx.Context{
				Flavor: tt.flavor,
				Format: tt.format,
			})
			h := newFinalizeTestHookableWithContext(t, ctx, hostiles)
			base := time.Date(2026, time.September, 23, 15, 55, 38, 0, time.UTC)
			require.NoError(t, h.Process(&messages.EncounterBoundary{
				MessageBase: messages.Base(base),
				Active:      true,
				EncounterID: 590,
				Name:        "Final Boss",
			}))
			player, boss := startFinalizeTestFight(t, h, base.Add(time.Second))

			death := base.Add(33 * time.Second)
			require.NoError(t, h.Process(&messages.Slain{
				MessageBase: messages.Base(death),
				Victim:      boss,
				Killer:      &player,
			}))
			require.NotNil(t, h.currentFight)
			require.True(t, h.currentFight.active())
			require.Empty(t, h.completedFights)
		})
	}
}

func TestBossDeathCanWaitForExplicitEncounterEnd(t *testing.T) {
	t.Parallel()

	hostiles := map[uint32]Identity{
		finalizeTestBossEntry: {
			Affiliation:                  types.AffiliationHostile,
			Name:                         "Multi-stage Boss",
			EncounterName:                "Multi-stage Boss",
			Boss:                         true,
			BossDeathDoesNotEndEncounter: true,
		},
	}
	ctx := parsectx.With(context.Background(), parsectx.Context{
		Flavor: database.WoWFlavor{database.FlavorWoWForever},
		Format: database.LogFormatV22Cleu,
	})
	h := newFinalizeTestHookableWithContext(t, ctx, hostiles)
	base := time.Date(2026, time.September, 23, 15, 55, 38, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base),
		Active:      true,
		EncounterID: 590,
		Name:        "Multi-stage Boss",
	}))
	player, boss := startFinalizeTestFight(t, h, base.Add(time.Second))

	death := base.Add(33 * time.Second)
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(death),
		Victim:      boss,
		Killer:      &player,
	}))
	require.NotNil(t, h.currentFight)
	require.True(t, h.currentFight.active())
	require.Empty(t, h.completedFights)

	end := base.Add(time.Minute)
	success := true
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(end),
		Active:      false,
		EncounterID: 590,
		Name:        "Multi-stage Boss",
		Success:     &success,
	}))
	require.Nil(t, h.currentFight)
	require.Len(t, h.completedFights, 1)
	require.Equal(t, death, h.completedFights[0].End)
}

func TestCathedralTurtleFightEndsAfterBothBossesDie(t *testing.T) {
	t.Parallel()

	ctx := parsectx.With(context.Background(), parsectx.Context{
		Flavor: database.WoWFlavor{database.FlavorVanilla, database.FlavorTurtle},
		Format: database.LogFormat112aCcAddon,
	})
	h := newFinalizeTestHookableWithContext(t, ctx, CathedralHostiles())
	base := time.Date(2026, time.October, 20, 9, 19, 17, 0, time.UTC)
	player := guid.GUID(1)
	mograine := creatureGUID(3976, 1)
	whitemane := creatureGUID(3977, 2)
	for i, boss := range []guid.GUID{mograine, whitemane} {
		require.NoError(t, h.Process(&messages.Damage{
			MessageBase: messages.Base(base.Add(time.Duration(i) * time.Second)),
			Caster:      &player,
			Target:      boss,
			Amount:      1,
		}))
	}

	whitemaneDeath := base.Add(55 * time.Second)
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(whitemaneDeath),
		Victim:      whitemane,
		Killer:      &player,
	}))
	require.True(t, h.currentFight.active())
	require.Empty(t, h.completedFights)

	require.NoError(t, h.Process(&messages.Damage{
		MessageBase: messages.Base(base.Add(70 * time.Second)),
		Caster:      &mograine,
		Target:      player,
		Amount:      1,
	}))

	mograineDeath := base.Add(82 * time.Second)
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(mograineDeath),
		Victim:      mograine,
		Killer:      &player,
	}))
	require.Nil(t, h.currentFight)
	require.Len(t, h.completedFights, 1)
	require.Equal(t, base, h.completedFights[0].Start)
	require.Equal(t, mograineDeath, h.completedFights[0].End)
}

func TestCathedralWhitemaneDeathWaitsForMograine(t *testing.T) {
	t.Parallel()

	ctx := parsectx.With(context.Background(), parsectx.Context{
		Flavor: database.WoWFlavor{database.FlavorWoWForever},
		Format: database.LogFormatV22Cleu,
	})
	h := newFinalizeTestHookableWithContext(t, ctx, CathedralHostiles())
	base := time.Date(2026, time.November, 10, 12, 0, 35, 0, time.UTC)
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base),
		Active:      true,
		EncounterID: 450,
		Name:        "High Inquisitor Whitemane",
	}))

	player := guid.GUID(1)
	mograine := creatureGUID(3976, 1)
	whitemane := creatureGUID(3977, 2)
	for i, boss := range []guid.GUID{mograine, whitemane} {
		require.NoError(t, h.Process(&messages.Damage{
			MessageBase: messages.Base(base.Add(time.Duration(i+1) * time.Second)),
			Caster:      &player,
			Target:      boss,
			Amount:      1,
		}))
	}

	// The fixture omits intervening combat; keep both living bosses active.
	for at := base.Add(30 * time.Second); at.Before(base.Add(2*time.Minute + 47*time.Second)); at = at.Add(30 * time.Second) {
		for _, boss := range []guid.GUID{mograine, whitemane} {
			require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: boss, Amount: 1}))
		}
	}
	whitemaneDeath := base.Add(2*time.Minute + 47*time.Second)
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(whitemaneDeath),
		Victim:      whitemane,
		Killer:      &player,
	}))
	require.NotNil(t, h.currentFight)
	require.True(t, h.currentFight.active())
	require.Empty(t, h.completedFights)

	mograineDeath := base.Add(3*time.Minute + 30*time.Second)
	require.NoError(t, h.Process(&messages.Slain{
		MessageBase: messages.Base(mograineDeath),
		Victim:      mograine,
		Killer:      &player,
	}))
	require.NotNil(t, h.currentFight)
	require.True(t, h.currentFight.active())
	require.Empty(t, h.completedFights)

	success := true
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(mograineDeath.Add(time.Millisecond)),
		Active:      false,
		EncounterID: 450,
		Name:        "High Inquisitor Whitemane",
		Success:     &success,
	}))
	require.Nil(t, h.currentFight)
	require.Len(t, h.completedFights, 1)
	require.Equal(t, base, h.completedFights[0].Start)
	require.Equal(t, mograineDeath, h.completedFights[0].End)
}

func TestEncounterBoundaryEndsActiveFightBeforeTimeout(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.September, 8, 12, 0, 0, 0, time.UTC)
	h := newFinalizeTestHookable(t)
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base),
		Active:      true,
		EncounterID: 1,
		Name:        "本地化首领",
	}))
	_, boss := startFinalizeTestFight(t, h, base.Add(time.Second))

	require.NoError(t, h.Process(messages.TimedOut(base.Add(20*time.Second))))
	require.True(t, h.currentFight.active(), "activity must survive until its deadline")
	require.Empty(t, h.completedFights)
	bossCharacter, ok := h.Characters.Get(boss)
	require.True(t, ok)
	require.True(t, bossCharacter.IsActive())

	end := base.Add(30 * time.Second)
	success := true
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(end),
		Active:      false,
		EncounterID: 1,
		Name:        "本地化首领",
		Success:     &success,
	}))
	require.False(t, bossCharacter.IsActive())
	require.Len(t, h.completedFights, 1)
	require.Equal(t, base, h.completedFights[0].Start)
	require.Equal(t, end, h.completedFights[0].End)

	enc, err := h.fightEncounter(h.completedFights[0])
	require.NoError(t, err)
	require.Equal(t, "Final Boss", enc.Name)
	require.Equal(t, types.EncounterTypeBOSS, enc.Type)
	require.True(t, enc.Boss)
	require.NotNil(t, enc.Remaining, "successful encounters must persist an empty array, not JSON null")
	require.Empty(t, enc.Remaining)
	require.Equal(t, encounter.KillTypeClean, enc.KillType)
}

func TestEncounterBoundaryNameFallsBackWhenCanonicalNameIsUnavailable(t *testing.T) {
	t.Parallel()

	h := newFinalizeTestHookable(t)
	success := true
	enc, err := h.fightEncounter(encounter.Fight{
		Hostiles:             map[guid.GUID]encounter.CharacterFight{},
		AuthoritativeName:    "本地化首领",
		AuthoritativeSuccess: &success,
	})
	require.NoError(t, err)
	require.Equal(t, "本地化首领", enc.Name)
	require.Equal(t, types.EncounterTypeBOSS, enc.Type)
	require.True(t, enc.Boss)
	require.Equal(t, encounter.KillTypeClean, enc.KillType)
}

func TestEncounterStartAnnotatesExistingInactiveFightPlaceholder(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.September, 8, 12, 0, 0, 0, time.UTC)
	h := newFinalizeTestHookable(t)
	h.currentFight = &ongoingFight{
		EncounterID:    uuid.New(),
		ActiveHostiles: make(map[guid.GUID]struct{}),
		Events:         encounterevents.New(false),
	}

	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base),
		Active:      true,
		EncounterID: 1,
		Name:        "Authoritative Boss",
	}))
	_, _ = startFinalizeTestFight(t, h, base.Add(time.Second))

	require.Equal(t, "Authoritative Boss", h.currentFight.AuthoritativeName)
	require.Equal(t, base, h.currentFight.Start.Timestamp.Date())
}

func TestEncounterBoundaryFailureIsAuthoritativeWipe(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.September, 8, 12, 0, 0, 0, time.UTC)
	h := newFinalizeTestHookable(t)
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base),
		Active:      true,
		EncounterID: 1,
		Name:        "Authoritative Boss",
	}))
	_, _ = startFinalizeTestFight(t, h, base.Add(time.Second))

	success := false
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(base.Add(2 * time.Second)),
		Active:      false,
		EncounterID: 1,
		Name:        "Authoritative Boss",
		Success:     &success,
	}))
	require.Len(t, h.completedFights, 1)
	enc, err := h.fightEncounter(h.completedFights[0])
	require.NoError(t, err)
	require.Equal(t, "Final Boss", enc.Name)
	require.Equal(t, encounter.KillTypeWipe, enc.KillType)
}

func TestFinalizeSkipsHostilesWithoutActivityInsideFightWindow(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.September, 8, 12, 0, 0, 0, time.UTC)
	h := newFinalizeTestHookable(t)
	_, boss := startFinalizeTestFight(t, h, base)

	boundaryStart := base.Add(time.Second)
	h.currentFight.Start = &period.Moment{
		Timestamp: &messages.EncounterBoundary{
			MessageBase: messages.Base(boundaryStart),
			Active:      true,
			Name:        "Authoritative Boss",
		},
		Reason: "encounter start",
	}
	h.currentFight.AuthoritativeName = "Authoritative Boss"

	bossCharacter, ok := h.Characters.Get(boss)
	require.True(t, ok)
	bossCharacter.(interface {
		End(string, messages.Message, period.EndState)
	}).End("before encounter", messages.TimedOut(base.Add(500*time.Millisecond)), period.EndStateReset)

	h.currentFight.End = &period.Moment{Timestamp: messages.TimedOut(base.Add(2 * time.Second)), Reason: "test"}
	require.NoError(t, h.finalizeFight())
	require.Len(t, h.completedFights, 1)
	require.Empty(t, h.completedFights[0].Hostiles)
}

func TestEncounterStartAdoptsPreBoundaryActivityWithinFiveSeconds(t *testing.T) {
	t.Parallel()

	for _, delay := range []time.Duration{100 * time.Millisecond, 3586 * time.Millisecond, 5 * time.Second} {
		t.Run(delay.String(), func(t *testing.T) {
			t.Parallel()
			base := time.Date(2026, time.September, 8, 12, 0, 0, 0, time.UTC)
			// Non-boss activity exercises the grace window independently of the
			// rule that always preserves ongoing boss combat.
			hostiles := make(map[uint32]Identity)
			LoadAdds(hostiles, map[uint32]string{finalizeTestBossEntry: "Opening Add"})
			h := newFinalizeTestHookableWithHostiles(t, hostiles)
			_, hostile := startFinalizeTestFight(t, h, base)

			require.NoError(t, h.Process(&messages.EncounterBoundary{
				MessageBase: messages.Base(base.Add(delay)),
				Active:      true,
				EncounterID: 1,
				Name:        "Authoritative Boss",
			}))
			require.Empty(t, h.completedFights)
			require.True(t, h.currentFight.active())
			require.Equal(t, base, h.currentFight.Start.Timestamp.Date(), "keep the opening activity")
			require.Equal(t, "Authoritative Boss", h.currentFight.AuthoritativeName)
			character, ok := h.Characters.Get(hostile)
			require.True(t, ok)
			require.True(t, character.IsActive())
			require.Len(t, character.Periods(), 1)
		})
	}
}

func TestEncounterStartSeparatesExistingTrashFightOutsideGrace(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.September, 8, 12, 0, 0, 0, time.UTC)
	hostiles := make(map[uint32]Identity)
	LoadAdds(hostiles, map[uint32]string{finalizeTestBossEntry: "Unrelated Trash"})
	h := newFinalizeTestHookableWithHostiles(t, hostiles)
	_, boss := startFinalizeTestFight(t, h, base)

	start := base.Add(5*time.Second + time.Millisecond)
	require.NoError(t, h.Process(&messages.EncounterBoundary{
		MessageBase: messages.Base(start),
		Active:      true,
		EncounterID: 1,
		Name:        "Authoritative Boss",
	}))
	require.Len(t, h.completedFights, 1, "pre-encounter combat must be finalized at ENCOUNTER_START")
	require.Equal(t, start, h.completedFights[0].End)

	bossCharacter, ok := h.Characters.Get(boss)
	require.True(t, ok)
	require.False(t, bossCharacter.IsActive())

	_, _ = startFinalizeTestFight(t, h, start.Add(time.Second))
	require.NotNil(t, h.currentFight)
	require.Equal(t, start, h.currentFight.Start.Timestamp.Date())
	require.Equal(t, "Authoritative Boss", h.currentFight.AuthoritativeName)
}

func TestHookableFinalize_HonorsCustomTimeout(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	h := newFinalizeTestHookable(t)
	h.Characters = characters.NewCharacters(h.units, []characters.CharacterFactory{
		func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
			if id != creatureGUID(finalizeTestBossEntry, 1) {
				return nil, false
			}
			return characters.NewCommonCharacter(id, all).WithTimeout(65 * time.Second), true
		},
	}, h.Identifier)
	_, boss := startFinalizeTestFight(t, h, base)

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	activity := result.Encounters[0].Combat.Hostiles[boss].Activity
	require.Equal(t, base.Add(65*time.Second), activity[0].End.Timestamp.Date())
	require.Equal(t, base.Add(66*time.Second), h.lastProcessedAt)
}

func TestHookableFinalize_LogsNonfatalDrainExhaustion(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, nil))
	h := newFinalizeTestHookable(t)
	h.logger = logger
	h.Characters = characters.NewCharacters(h.units, []characters.CharacterFactory{
		func(id guid.GUID, all *characters.Characters) (characters.Character, bool) {
			if id != creatureGUID(finalizeTestBossEntry, 1) {
				return nil, false
			}
			return &timeoutIgnoringCharacter{Common: characters.NewCommonCharacter(id, all)}, true
		},
	}, h.Identifier)
	_, _ = startFinalizeTestFight(t, h, base)

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Empty(t, result.Encounters)
	require.Contains(t, logs.String(), "fight remained active after finalization ticks")
	require.Contains(t, logs.String(), "instance=\"Test Instance\"")
	require.Equal(t, base.Add(finalizeTickHorizon), h.lastProcessedAt)
}

func TestHookableFinalize_IncludesOverlappingVehicleMetadata(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	vehicle := guid.GUID(0xF15000812400008F)
	controller := guid.GUID(0x000000000000000B)
	tracker := vehicles.New()
	tracker.Process(&messages.Versions{
		MessageBase: messages.Base(base.Add(-10 * time.Second)),
		SessionID:   "vehicle-session",
	})
	tracker.Process(&messages.VehicleControl{
		MessageBase:    messages.Base(base.Add(-5 * time.Second)),
		Action:         messages.VehicleControlAssign,
		VehicleGUID:    vehicle,
		ControllerGUID: controller,
		Ordinal:        0,
	})
	tracker.Process(&messages.VehicleControl{
		MessageBase:    messages.Base(base.Add(10 * time.Second)),
		Action:         messages.VehicleControlRelease,
		VehicleGUID:    vehicle,
		ControllerGUID: controller,
		Ordinal:        1,
	})

	h := newFinalizeTestHookable(t)
	h.AttachVehicleTracker(tracker)
	startFinalizeTestFight(t, h, base)

	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Len(t, result.VehicleMetadata.Intervals, 1)
	interval := result.VehicleMetadata.Intervals[0]
	require.Equal(t, "vehicle-session", interval.SessionID)
	require.Equal(t, vehicle, interval.VehicleGUID)
	require.Equal(t, controller, interval.ControllerGUID)
	require.Equal(t, base.Add(-5*time.Second).UnixMilli(), interval.AssignedAtMs)
	require.NotNil(t, interval.ReleasedAtMs)
	require.Equal(t, base.Add(10*time.Second).UnixMilli(), *interval.ReleasedAtMs)
}

type timeoutIgnoringCharacter struct {
	*characters.Common
}

func (c *timeoutIgnoringCharacter) Process(m messages.Message) error {
	if _, ok := m.(*messages.Timeout); ok {
		return nil
	}
	return c.Common.Process(m)
}

func countCall(calls []string, want string) int {
	count := 0
	for _, call := range calls {
		if call == want {
			count++
		}
	}
	return count
}

func TestFinalizeCatalogueIncludesUnknownOwnedAndPassiveUnits(t *testing.T) {
	t.Parallel()
	db := unitdb.New(database.WoWFlavor{})
	owner := guid.GUID(1)
	unknown, secondSpawn := creatureGUID(12345, 1), creatureGUID(12345, 2)
	known, critter := creatureGUID(222, 1), creatureGUID(2914, 1)
	otherInstance := creatureGUID(999, 1)
	db.Update(unitinfo.Info{Guid: otherInstance, Owner: &owner})
	h := &Hookable{units: db, Identifier: identifier.NewIdentifier(map[uint32]identifier.Identity{222: {Name: "Ordinary"}})}
	for _, id := range []guid.GUID{unknown, secondSpawn, known, critter} {
		msg := &messages.Unit{Info: unitinfo.Info{Guid: id, Owner: &owner}}
		db.Update(msg.Info)
		h.ObserveUnits(msg)
		h.ObserveUnits(msg) // repeated metadata must not inflate spawn counts
	}
	// Late enrichment supplies the unknown name before finalization.
	db.UpdateUnitName(unknown, "Unresolved summon")
	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.ElementsMatch(t, []guid.GUID{owner, unknown, secondSpawn, known, critter}, result.PersistedUnits)
	require.Equal(t, unitdb.CategoryOrdinary, result.UnitCategories[known])
	require.Equal(t, unitdb.CategoryCritter, result.UnitCategories[critter])
	require.Len(t, result.UnknownUnits, 1)
	require.Equal(t, 2, result.UnknownUnits[12345].Count)
	require.Equal(t, "Unresolved summon", result.UnknownUnits[12345].Name)
	require.Equal(t, []guid.GUID{unknown, secondSpawn}, result.UnknownUnits[12345].Samples)
	other := &Hookable{units: db, Identifier: identifier.NewIdentifier(map[uint32]identifier.Identity{})}
	other.ObserveUnits(&messages.UnitTarget{Unit: otherInstance})
	otherResult, err := other.Finalize(context.Background())
	require.NoError(t, err)
	require.Equal(t, []guid.GUID{otherInstance}, otherResult.PersistedUnits)
	require.NotContains(t, otherResult.UnknownUnits, uint32(12345))
}

func TestCritterMessagesAdvanceProcessingWithoutInstanceActivity(t *testing.T) {
	t.Parallel()
	db := unitdb.New(database.WoWFlavor{})
	base := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	h := NewHookable(context.Background(), slog.New(slog.NewTextHandler(io.Discard, nil)), db, zone.Zone{}, InstanceParams{Idf: identifier.NewIdentifier(map[uint32]identifier.Identity{})})
	require.NoError(t, h.Process(&messages.Timeout{MessageBase: messages.Base(base)}))
	critter := creatureGUID(2914, 1)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base.Add(time.Hour)), Target: critter, Amount: 10}))
	require.Equal(t, base.Add(time.Hour), h.lastProcessedAt)
	require.Equal(t, base, h.lastActivity)
	result, err := h.Finalize(context.Background())
	require.NoError(t, err)
	require.Contains(t, result.PersistedUnits, critter)
	require.Empty(t, result.Encounters)
}

func TestFinalizeUnknownGUIDWithoutMeaningfulEntry(t *testing.T) {
	t.Parallel()
	ids := []guid.GUID{0xF160000000000001, 0xF130000000000001}
	for _, sample := range []string{"0x30930149A4DF0002", "0x32DC014A20DF0002"} {
		id, err := guid.FromString(sample)
		require.NoError(t, err)
		ids = append(ids, id)
	}
	valid := creatureGUID(12345, 1)
	ids = append(ids, valid)
	h := &Hookable{units: unitdb.New(database.WoWFlavor{}), Identifier: identifier.NewIdentifier(nil)}
	for _, id := range ids {
		msg := &messages.UnitTarget{Unit: id}
		h.ObserveUnits(msg)
		h.ObserveUnits(msg)
		require.Equal(t, id, msg.Unit)
	}
	result, err := h.Finalize(t.Context())
	require.NoError(t, err)
	require.ElementsMatch(t, ids, result.PersistedUnits)
	for _, id := range ids {
		require.Equal(t, unitdb.CategoryUnknown, result.UnitCategories[id])
	}
	require.Len(t, result.UnknownUnits, 1)
	require.NotContains(t, result.UnknownUnits, uint32(0))
	require.Equal(t, []guid.GUID{valid}, result.UnknownUnits[12345].Samples)
}

func TestFinalizeMoltenCoreEnvironmentFlavor(t *testing.T) {
	t.Parallel()
	for _, flavor := range []database.WoWFlavor{
		{database.FlavorVanilla, database.FlavorNightmareOfUrsol},
		{database.FlavorTurtle},
		{database.FlavorVanillaPlus},
	} {
		db := unitdb.New(flavor)
		h := &Hookable{units: db, Identifier: MoltenCoreFactory.Hostiles(flavor)}
		hazards := []guid.GUID{objectGUID(178088, 1), creatureGUID(13148, 1), objectGUID(177704, 1), objectGUID(178164, 1)}
		for _, id := range hazards {
			msg := &messages.Unit{Info: unitinfo.Info{Guid: id}}
			db.Update(msg.Info)
			h.ObserveUnits(msg)
			h.ObserveUnits(msg)
		}
		result, err := h.Finalize(t.Context())
		require.NoError(t, err)
		require.ElementsMatch(t, hazards, result.PersistedUnits)
		for _, id := range hazards {
			entry, ok := id.GetEntry()
			require.True(t, ok)
			if flavor.Has(database.FlavorNightmareOfUrsol) {
				require.Equal(t, unitdb.CategoryEnvironment, result.UnitCategories[id])
				require.NotContains(t, result.UnknownUnits, entry)
			} else {
				require.Equal(t, unitdb.CategoryUnknown, result.UnitCategories[id])
				require.Equal(t, 1, result.UnknownUnits[entry].Count)
				require.Equal(t, []guid.GUID{id}, result.UnknownUnits[entry].Samples)
			}
		}
	}
}

func TestFinalizeExcludesRaidMarkerOnlyReferences(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	db := unitdb.New(flavor)
	markerOnly := creatureGUID(12435, 1) // Razorgore, known in the shared DB from BWL.
	laterObserved := creatureGUID(13996, 1)
	db.Update(unitinfo.Info{Guid: markerOnly, Name: "Razorgore the Untamed"})
	db.Update(unitinfo.Info{Guid: laterObserved, Name: "Blackwing Technician"})
	h := &Hookable{units: db, Identifier: MoltenCoreFactory.Hostiles(flavor)}
	for _, id := range []guid.GUID{markerOnly, laterObserved} {
		for _, index := range []uint8{1, 1, 0} {
			h.ObserveUnits(&messages.RaidMark{Unit: id, Index: index})
		}
	}
	h.ObserveUnits(&messages.Unit{Info: unitinfo.Info{Guid: laterObserved}})
	result, err := h.Finalize(t.Context())
	require.NoError(t, err)
	require.Equal(t, []guid.GUID{laterObserved}, result.PersistedUnits)
	require.NotContains(t, result.UnitCategories, markerOnly)
	require.NotContains(t, result.UnknownUnits, uint32(12435))
	require.Equal(t, unitdb.CategoryUnknown, result.UnitCategories[laterObserved])
	require.Equal(t, 1, result.UnknownUnits[13996].Count)
	require.Equal(t, []guid.GUID{laterObserved}, result.UnknownUnits[13996].Samples)
}

func TestKhalithEndsOnSecondDeath(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorWoWForever}
	ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: flavor, Format: database.LogFormatV22Cleu})
	base := time.Date(2026, time.December, 13, 22, 7, 17, 0, time.UTC)
	player := guid.GUID(1)
	khalith, arrax := creatureGUID(259902, 1), creatureGUID(271308, 1)
	for _, tc := range []struct {
		order        [2]guid.GUID
		earlySuccess bool
	}{
		{order: [2]guid.GUID{khalith, arrax}},
		{order: [2]guid.GUID{arrax, khalith}},
		{order: [2]guid.GUID{khalith, arrax}, earlySuccess: true},
		{order: [2]guid.GUID{arrax, khalith}, earlySuccess: true},
	} {
		h := newFinalizeTestHookableWithContext(t, ctx, BarrowDeepsHostiles(flavor))
		require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(base), Active: true, EncounterID: 3489, Name: "Khalith the Dreadspinner"}))
		for i, boss := range tc.order {
			at := base.Add(time.Duration(i*2+1) * time.Second)
			require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: boss, Amount: 1}))
			if i == 1 && tc.earlySuccess {
				success := true
				require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at), EncounterID: 3489, Success: &success}))
				require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(at.Add(900 * time.Millisecond)), Caster: &player, Target: boss, Amount: 1}))
				require.Empty(t, h.completedFights)
			}
			require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(at.Add(time.Second)), Killer: &player, Victim: boss}))
			require.Len(t, h.completedFights, i)
		}
		require.Equal(t, base.Add(4*time.Second), h.completedFights[0].End)
		require.NotNil(t, h.completedFights[0].AuthoritativeSuccess)
		require.True(t, *h.completedFights[0].AuthoritativeSuccess)
	}
}

func TestForeverEmberseerIncarceratorFalseStart(t *testing.T) {
	t.Parallel()
	hostiles := make(map[uint32]Identity)
	LoadAdds(hostiles, map[uint32]string{10316: "Blackhand Incarcerator"})
	LoadBosses(hostiles, map[uint32]string{9816: "Pyroguard Emberseer"})
	ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: database.WoWFlavor{database.FlavorWoWForever}, Format: database.LogFormatV22Cleu})
	h := newFinalizeTestHookableWithContext(t, ctx, hostiles)
	base := time.Date(2026, time.December, 12, 18, 27, 52, 0, time.UTC)
	player := guid.GUID(1)
	jailer := creatureGUID(10316, 1)
	require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(base), Caster: &player, Target: jailer, Amount: 1}))
	failedAttempt := func(at time.Time, target guid.GUID) {
		t.Helper()
		require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at), Active: true, EncounterID: 3062, Name: "Pyroguard Emberseer"}))
		require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(at.Add(time.Second)), Caster: &player, Target: target, Amount: 1}))
		success := false
		require.NoError(t, h.Process(&messages.EncounterBoundary{MessageBase: messages.Base(at.Add(1200 * time.Millisecond)), EncounterID: 3062, Name: "Pyroguard Emberseer", Success: &success}))
	}
	failedAttempt(base.Add(3*time.Second), jailer)
	require.Len(t, h.completedFights, 0)
	require.Nil(t, h.explicitEncounter)
	require.Empty(t, h.currentFight.AuthoritativeName)
	require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(base.Add(6 * time.Second)), Victim: jailer, Killer: &player}))
	failedAttempt(base.Add(30*time.Second), creatureGUID(9816, 2))
	require.Len(t, h.completedFights, 2)
	trash, err := h.fightEncounter(h.completedFights[0])
	require.NoError(t, err)
	require.Equal(t, "Blackhand Incarcerator", trash.Name)
	enc, err := h.fightEncounter(h.completedFights[1])
	require.NoError(t, err)
	require.Equal(t, encounter.KillTypeWipe, enc.KillType)
}
