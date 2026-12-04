package characters

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func entryGUID(high uint64, entry uint32) guid.GUID {
	return guid.GUID(high | uint64(entry)<<24 | 1)
}

func TestCreatureFactoriesRejectNonCreatureGUIDs(t *testing.T) {
	t.Parallel()

	calls := 0
	factory := func(id guid.GUID, _ *Characters) (Character, bool) {
		calls++
		return NewNeverActive(id), true
	}
	wrapped := CreatureFactories(factory)
	require.Len(t, wrapped, 1)

	const entry = 11583
	for _, id := range []guid.GUID{
		entryGUID(0xF140000000000000, entry), // Pet
		entryGUID(0xF150000000000000, entry), // Vehicle
		entryGUID(0xF110000000000000, entry), // Object
	} {
		char, ok := wrapped[0](id, nil)
		require.False(t, ok)
		require.Nil(t, char)
	}
	require.Zero(t, calls)

	creature := entryGUID(0xF130000000000000, entry)
	char, ok := wrapped[0](creature, nil)
	require.True(t, ok)
	require.Equal(t, creature, char.ID())
	require.Equal(t, 1, calls)
}

func TestNamedNeverActivePreservesUnitName(t *testing.T) {
	t.Parallel()

	chars := NewCharacters(
		unitdb.New(database.WoWFlavor{}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	id := entryGUID(0xF150000000000000, 33214)

	character := NewNamedNeverActive(id, chars, "Mechanolift 304-A")
	require.False(t, character.IsActive())
	require.True(t, character.PersistInInstance())
	require.False(t, NewNeverActive(id).PersistInInstance())

	info, ok := chars.DB().Get(id)
	require.True(t, ok)
	require.Equal(t, "Mechanolift 304-A", info.Name)
}

func TestCharactersByEntryOnlyIndexesCreatures(t *testing.T) {
	t.Parallel()

	chars := NewCharacters(
		unitdb.New(database.WoWFlavor{}),
		nil,
		identifier.NewIdentifier(map[uint32]identifier.Identity{}),
	)
	const entry = 11583
	now := time.Date(2026, time.August, 8, 0, 0, 0, 0, time.UTC)

	pet, _ := chars.Add(entryGUID(0xF140000000000000, entry), now)
	vehicle, _ := chars.Add(entryGUID(0xF150000000000000, entry), now)
	object, _ := chars.Add(entryGUID(0xF110000000000000, entry), now)
	creature, _ := chars.Add(entryGUID(0xF130000000000000, entry), now)

	require.NotNil(t, pet)
	require.NotNil(t, vehicle)
	require.NotNil(t, object)
	require.Equal(t, []Character{creature}, chars.ByEntry[entry])
}

func TestCrittersRemainInactiveWithoutSuppressingOtherActivity(t *testing.T) {
	t.Parallel()
	chars := NewCharacters(unitdb.New(database.WoWFlavor{}), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
	player := guid.GUID(1)
	rat := entryGUID(0xF130000000000000, 4075)
	boss := entryGUID(0xF130000000000000, 11583)
	at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	damage := func(target guid.GUID, when time.Time) {
		_, err := chars.Process(&messages.Damage{MessageBase: messages.Base(when), Caster: &player, Target: target, Amount: 10})
		require.NoError(t, err)
	}
	damage(rat, at)
	ratChar, ok := chars.Get(rat)
	require.True(t, ok, "critter identity is retained")
	require.IsType(t, NeverActive{}, ratChar)
	require.False(t, ratChar.IsActive())
	require.Empty(t, ratChar.Periods())
	playerChar, ok := chars.Get(player)
	require.True(t, ok)
	require.True(t, playerChar.IsActive(), "critter combat still starts player activity")
	damage(boss, at.Add(time.Second))
	bossChar, _ := chars.Get(boss)
	require.True(t, bossChar.IsActive())
	damage(rat, at.Add(2*time.Second))
	after, ok := playerChar.CurrentPeriod()
	require.True(t, ok)
	require.Equal(t, at.Add(2*time.Second), after.LastActive.Timestamp.Date(), "critter damage refreshes player activity")
	damage(rat, at.Add(time.Hour))
	require.False(t, bossChar.IsActive(), "critter events still expire unrelated activity")
	require.True(t, playerChar.IsActive())
	require.False(t, ratChar.IsActive())
	require.Empty(t, ratChar.Periods(), "critters never gain their own activity periods")
	_, err := chars.Process(messages.TimedOut(at.Add(2 * time.Hour)))
	require.NoError(t, err)
	require.False(t, playerChar.IsActive(), "normal player timeouts still work")
}

func TestClientCastFailuresKeepActiveCreaturesAlive(t *testing.T) {
	t.Parallel()
	for _, serverSide := range []bool{false, true} {
		t.Run(map[bool]string{false: "client", true: "server"}[serverSide], func(t *testing.T) {
			t.Parallel()
			chars := NewCharacters(unitdb.New(database.WoWFlavor{}), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
			player := guid.GUID(1)
			boss := entryGUID(0xF130000000000000, 15928)
			idle := entryGUID(0xF130000000000000, 11583)
			at := time.Date(2026, 10, 19, 16, 0, 6, 390000000, time.UTC)
			idleChar, _ := chars.Add(idle, at)
			_, err := chars.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: boss, Amount: 10})
			require.NoError(t, err)
			bossChar, _ := chars.Get(boss)
			// Match the raw-log stall: failures through +87s, then 44s of silence.
			for _, offset := range []time.Duration{2, 30, 59, 87} {
				_, err = chars.Process(&messages.SpellFail{MessageBase: messages.Base(at.Add(offset * time.Second)), Caster: player, FailedByServer: serverSide})
				require.NoError(t, err)
			}
			_, err = chars.Process(&messages.Damage{MessageBase: messages.Base(at.Add(131 * time.Second)), Caster: &player, Target: boss, Amount: 10})
			require.NoError(t, err)
			require.True(t, bossChar.IsActive())
			require.False(t, idleChar.IsActive(), "failures must not start idle creatures")
			if serverSide {
				require.Len(t, bossChar.Periods(), 2, "server failures must not keep unrelated creatures alive")
			} else {
				require.Len(t, bossChar.Periods(), 1, "the fight must span the recording stall")
			}
			_, err = chars.Process(&messages.Slain{MessageBase: messages.Base(at.Add(143 * time.Second)), Victim: boss})
			require.NoError(t, err)
			_, err = chars.Process(&messages.SpellFail{MessageBase: messages.Base(at.Add(144 * time.Second)), Caster: player})
			require.NoError(t, err)
			require.False(t, bossChar.IsActive(), "failures must not revive dead creatures")
		})
	}
}

func TestClientCastFailuresDoNotExtendStaleTrashDuringCombat(t *testing.T) {
	t.Parallel()
	chars := NewCharacters(unitdb.New(database.WoWFlavor{}), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
	player := guid.GUID(1)
	trash := entryGUID(0xF130000000000000, 61957)
	boss := entryGUID(0xF130000000000000, 59981)
	at := time.Date(2026, 12, 2, 13, 56, 21, 0, time.UTC)
	_, err := chars.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: trash, Amount: 10})
	require.NoError(t, err)
	// The Sanv log has abandoned trash with no death event. Normal combat and
	// rotation failures continue, but must not turn it into an encounter bridge.
	for offset := time.Second; offset <= 70*time.Second; offset += time.Second {
		_, err = chars.Process(&messages.Damage{MessageBase: messages.Base(at.Add(offset)), Caster: &player, Target: boss, Amount: 10})
		require.NoError(t, err)
		_, err = chars.Process(&messages.SpellFail{MessageBase: messages.Base(at.Add(offset + time.Millisecond)), Caster: player})
		require.NoError(t, err)
	}
	trashChar, _ := chars.Get(trash)
	require.False(t, trashChar.IsActive(), "unrelated combat must suppress the keepalive")
	require.Len(t, trashChar.Periods(), 1)
	require.Equal(t, at, trashChar.Periods()[0].LastActive.Timestamp.Date())
	bossChar, _ := chars.Get(boss)
	require.True(t, bossChar.IsActive())
}

func TestServerActivitySignals(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name    string
		message messages.Message
		server  bool
	}{
		{name: "damage", message: &messages.Damage{}, server: true},
		{name: "heal", message: &messages.Heal{}, server: true},
		{name: "cast", message: &messages.SpellGo{}, server: true},
		{name: "aura", message: &messages.Aura{}, server: true},
		{name: "server failure", message: &messages.SpellFail{FailedByServer: true}, server: true},
		{name: "client failure", message: &messages.SpellFail{}},
		{name: "synthetic damage", message: &messages.Damage{MessageBase: messages.Base(time.Time{}, messages.WithSynthetic())}},
		{name: "position metadata", message: &messages.UnitPosition{}, server: true},
		{name: "clock", message: &messages.Clock{}, server: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			require.Equal(t, tc.server, isServerActivity(tc.message))
		})
	}
}

func TestSingleServerMessageRestartsClientFailureQuietPeriod(t *testing.T) {
	t.Parallel()
	for _, name := range []string{"position", "clock", "server failure", "unknown record"} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			chars := NewCharacters(unitdb.New(database.WoWFlavor{}), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
			player := guid.GUID(1)
			boss := entryGUID(0xF130000000000000, 15928)
			at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
			process := func(m messages.Message) {
				t.Helper()
				_, err := chars.Process(m)
				require.NoError(t, err)
			}
			process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: boss, Amount: 10})
			base := messages.Base(at.Add(24 * time.Second))
			var server messages.Message
			switch name {
			case "position":
				server = &messages.UnitPosition{MessageBase: base}
			case "clock":
				server = &messages.Clock{MessageBase: base}
			case "server failure":
				server = &messages.SpellFail{MessageBase: base, Caster: player, FailedByServer: true}
			case "unknown record":
				server = &messages.UnparsedLine{MessageBase: base}
			}
			process(server)
			char, _ := chars.Get(boss)
			for _, offset := range []time.Duration{25 * time.Second, 49*time.Second - time.Millisecond} {
				process(&messages.SpellFail{MessageBase: messages.Base(at.Add(offset)), Caster: player})
				require.Equal(t, at, char.Periods()[0].LastActive.Timestamp.Date(), "one server message must restart the full 25-second wait")
			}
			process(&messages.SpellFail{MessageBase: messages.Base(at.Add(49 * time.Second)), Caster: player})
			require.Equal(t, at.Add(49*time.Second), char.Periods()[0].LastActive.Timestamp.Date())
		})
	}
}

func TestClientCastFailureQuietPeriod(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		offset time.Duration
		bumped bool
	}{
		{name: "normal rotation", offset: time.Second},
		{name: "just before silence threshold", offset: clientCastFailureQuietPeriod - time.Millisecond},
		{name: "silence threshold", offset: clientCastFailureQuietPeriod, bumped: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			chars := NewCharacters(unitdb.New(database.WoWFlavor{}), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
			player := guid.GUID(1)
			boss := entryGUID(0xF130000000000000, 15928)
			at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
			_, err := chars.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: boss, Amount: 10})
			require.NoError(t, err)
			_, err = chars.Process(&messages.SpellFail{MessageBase: messages.Base(at.Add(tc.offset)), Caster: player})
			require.NoError(t, err)
			char, _ := chars.Get(boss)
			want := at
			if tc.bumped {
				want = at.Add(tc.offset)
			}
			require.Equal(t, want, char.Periods()[0].LastActive.Timestamp.Date())
		})
	}
}

func TestServerActivityResumesAfterClientFailureKeepalive(t *testing.T) {
	t.Parallel()
	chars := NewCharacters(unitdb.New(database.WoWFlavor{}), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
	player := guid.GUID(1)
	trash := entryGUID(0xF130000000000000, 61957)
	at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	process := func(m messages.Message) {
		t.Helper()
		_, err := chars.Process(m)
		require.NoError(t, err)
	}
	process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: trash, Amount: 10})
	process(&messages.SpellFail{MessageBase: messages.Base(at.Add(30 * time.Second)), Caster: player})
	char, _ := chars.Get(trash)
	require.Equal(t, at.Add(30*time.Second), char.Periods()[0].LastActive.Timestamp.Date())
	// Even healing elsewhere proves the recording is no longer stalled.
	for offset := 31 * time.Second; offset <= 95*time.Second; offset += time.Second {
		process(&messages.Heal{MessageBase: messages.Base(at.Add(offset))})
		process(&messages.SpellFail{MessageBase: messages.Base(at.Add(offset + time.Millisecond)), Caster: player})
	}
	require.False(t, char.IsActive())
	require.Equal(t, at.Add(30*time.Second), char.Periods()[0].LastActive.Timestamp.Date())
}

func TestClientCastFailureDoesNotReviveExpiredActivity(t *testing.T) {
	t.Parallel()
	chars := NewCharacters(unitdb.New(database.WoWFlavor{}), nil, identifier.NewIdentifier(map[uint32]identifier.Identity{}))
	player := guid.GUID(1)
	boss := entryGUID(0xF130000000000000, 15928)
	at := time.Date(2026, 10, 19, 16, 0, 0, 0, time.UTC)
	_, err := chars.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &player, Target: boss, Amount: 10})
	require.NoError(t, err)
	_, err = chars.Process(&messages.SpellFail{MessageBase: messages.Base(at.Add(61 * time.Second)), Caster: player})
	require.NoError(t, err)
	bossChar, _ := chars.Get(boss)
	require.False(t, bossChar.IsActive())
	require.Len(t, bossChar.Periods(), 1)
}
