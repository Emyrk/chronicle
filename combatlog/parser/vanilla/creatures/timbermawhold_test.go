package creatures_test

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/creatures"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestArchdruidKronnFade(t *testing.T) {
	t.Parallel()

	// Completion timestamps from the reported logs. None has a slain event
	// for Kronn; all have SPELL_GO 34780 followed by lingering damage.
	for _, completion := range []int64{1792844630272, 1778526436609, 1789889407877} {
		t.Run(time.UnixMilli(completion).UTC().Format(time.RFC3339Nano), func(t *testing.T) {
			t.Parallel()
			flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
			chars := characters.NewCharacters(unitdb.New(flavor), creatures.VanillaCharacterFactories(flavor), identifier.NewIdentifier(nil))
			kronn := guid.GUID(0xF13000F5DA2796C1)
			player := guid.GUID(1)
			end := time.UnixMilli(completion)
			_, err := chars.Process(damage(end.Add(-20*time.Second), player, kronn))
			require.NoError(t, err)
			c, ok := chars.Get(kronn)
			require.True(t, ok)
			require.True(t, c.IsActive())

			// Starting the fade is not enough; only its completion counts.
			_, err = chars.Process(&messages.SpellStart{
				MessageBase: messages.Base(end.Add(-10 * time.Second)),
				Caster:      kronn,
				SpellData:   spellGo(end, kronn, kronn, 34780).SpellData,
			})
			require.NoError(t, err)
			require.True(t, c.IsActive())
			_, err = chars.Process(spellGo(end.Add(-time.Second), kronn, kronn, 34774))
			require.NoError(t, err)
			_, err = chars.Process(spellGo(end.Add(-time.Second), player, kronn, 34780))
			require.NoError(t, err)
			require.True(t, c.IsActive(), "unrelated spells and another caster must not count as a kill")

			_, err = chars.Process(spellGo(end, kronn, kronn, 34780))
			require.NoError(t, err)
			require.False(t, c.IsActive())
			for _, delay := range []time.Duration{time.Millisecond, 8 * time.Second, 2 * time.Minute} {
				_, err = chars.Process(damage(end.Add(delay), kronn, player))
				require.NoError(t, err)
				_, err = chars.Process(damage(end.Add(delay), player, kronn))
				require.NoError(t, err)
			}
			require.False(t, c.IsActive(), "lingering damage must not reopen Kronn")
			periods := c.Periods()
			require.Len(t, periods, 1)
			require.Equal(t, period.EndStateSlain, periods[0].EndState)
			require.NotNil(t, periods[0].End)
			require.Equal(t, end, periods[0].End.Timestamp.Date())
		})
	}
}

func TestArchdruidKronnWipeThenFade(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	chars := characters.NewCharacters(unitdb.New(flavor), creatures.VanillaCharacterFactories(flavor), identifier.NewIdentifier(nil))
	kronn := guid.GUID(0xF13000F5DA2796C1)
	player := guid.GUID(1)
	start := time.Unix(1700000000, 0)
	_, err := chars.Process(damage(start, player, kronn))
	require.NoError(t, err)
	// In combatlog-0a89e5b6, both real wipes contain successful self-casts of
	// 34777, but neither contains the completion spell 34780.
	_, err = chars.Process(spellGo(start.Add(time.Second), kronn, kronn, 34777))
	require.NoError(t, err)
	// A pull with no completed fade should time out, not become a kill.
	_, err = chars.Process(damage(start.Add(2*time.Minute), player, creatureGUID(62934, 2)))
	require.NoError(t, err)
	c, ok := chars.Get(kronn)
	require.True(t, ok)
	require.False(t, c.IsActive())
	require.NotEqual(t, period.EndStateSlain, c.LastEndState())

	_, err = chars.Process(damage(start.Add(3*time.Minute), player, kronn))
	require.NoError(t, err)
	require.True(t, c.IsActive(), "a wipe must allow another pull")
	addID := creatureGUID(57646, 2)
	_, err = chars.Process(damage(start.Add(3*time.Minute), addID, player))
	require.NoError(t, err)
	add, ok := chars.Get(addID)
	require.True(t, ok)
	require.True(t, add.IsActive(), "summons must still contribute activity after a wipe")
	_, err = chars.Process(spellGo(start.Add(3*time.Minute+time.Second), kronn, kronn, 34780))
	require.NoError(t, err)
	require.False(t, c.IsActive())
	require.Equal(t, period.EndStateSlain, c.LastEndState())
	require.Len(t, c.Periods(), 2)
}

func TestArchdruidKronnFadeFlavorScope(t *testing.T) {
	t.Parallel()
	for _, tag := range []database.FlavorTag{database.FlavorVanilla, database.FlavorTurtle, database.FlavorVanillaPlus} {
		t.Run(string(tag), func(t *testing.T) {
			t.Parallel()
			flavor := database.WoWFlavor{tag}
			chars := characters.NewCharacters(unitdb.New(flavor), creatures.VanillaCharacterFactories(flavor), identifier.NewIdentifier(nil))
			kronn := guid.GUID(0xF13000F5DA2796C1)
			start := time.Unix(1700000000, 0)
			_, err := chars.Process(damage(start, guid.GUID(1), kronn))
			require.NoError(t, err)
			_, err = chars.Process(spellGo(start.Add(time.Second), kronn, kronn, 34780))
			require.NoError(t, err)
			c, ok := chars.Get(kronn)
			require.True(t, ok)
			require.True(t, c.IsActive(), "fade detection must only apply to Nightmare of Ursol")
		})
	}
}

// Exercise classification as well as character state: timed-out summons used to
// leave Kronn partial even though the fade correctly marked the boss slain.
func TestArchdruidKronnSummonsEncounter(t *testing.T) {
	t.Parallel()
	for _, complete := range []bool{false, true} {
		name := "wipe"
		if complete {
			name = "fade"
		}
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
			ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: flavor})
			h := instances.TimbermawHoldFactory.NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{Name: "Timbermaw Hold"}, flavor)
			start := time.Unix(1700000000, 0)
			player := guid.GUID(1)
			kronn := creatureGUID(62938, 1)
			entries := []uint32{57646, 57647, 57648, 57649, 60699}
			require.NoError(t, h.Process(damage(start, kronn, player)))
			for i, entry := range entries {
				add := creatureGUID(entry, uint32(i+2))
				require.NoError(t, h.Process(damage(start.Add(time.Second), add, player)))
			}
			// Unlike the other summons, Xavian Form has a normal death event.
			require.NoError(t, h.Process(slain(start.Add(10*time.Second), player, creatureGUID(57649, 5))))
			// Keep Kronn active while the first wave despawns without death events.
			require.NoError(t, h.Process(damage(start.Add(50*time.Second), kronn, player)))
			require.NoError(t, h.Process(damage(start.Add(70*time.Second), kronn, player)))
			for i, entry := range entries {
				add, ok := h.Characters.Get(creatureGUID(entry, uint32(i+2)))
				require.True(t, ok)
				require.False(t, add.IsActive())
				require.Equal(t, period.EndStateSlain, add.LastEndState())
			}
			// A second wave is still active when the boss fades or the raid wipes.
			for i, entry := range entries {
				add := creatureGUID(entry, uint32(i+20))
				require.NoError(t, h.Process(damage(start.Add(75*time.Second), add, player)))
			}
			end := start.Add(80 * time.Second)
			if complete {
				require.NoError(t, h.Process(spellGo(end, kronn, kronn, 34780)))
				require.False(t, h.FightActive(), "summons must end with Kronn")
				for j, delay := range []time.Duration{time.Second, 8 * time.Second, 2 * time.Minute} {
					for i, entry := range entries {
						for _, spawn := range []uint32{uint32(i + 20), uint32(i + 40 + j*10)} {
							add := creatureGUID(entry, spawn)
							require.NoError(t, h.Process(damage(end.Add(delay), add, player)))
							require.NoError(t, h.Process(damage(end.Add(delay), player, add)))
							c, ok := h.Characters.Get(add)
							require.True(t, ok)
							require.False(t, c.IsActive(), "old and new summons must not reopen the fight")
						}
					}
				}
			} else {
				require.NoError(t, h.Process(slain(end, kronn, player)))
				require.NoError(t, h.Process(messages.TimedOut(end.Add(2*time.Minute))))
			}
			result, err := h.Finalize(ctx)
			require.NoError(t, err)
			require.Len(t, result.Encounters, 1)
			e := result.Encounters[0]
			require.Equal(t, "Archdruid Kronn", e.Name)
			if complete {
				require.Equal(t, encounter.KillTypeClean, e.KillType)
				require.Empty(t, e.Remaining)
				require.Equal(t, end, e.Combat.End)
			} else {
				require.Equal(t, encounter.KillTypeWipe, e.KillType)
			}
		})
	}
}

func TestUrsolHorrorIntermission(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorNightmareOfUrsol}
	ctx := parsectx.With(context.Background(), parsectx.Context{Flavor: flavor})
	h := instances.TimbermawHoldFactory.NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{Name: "Timbermaw Hold"}, flavor)
	player, ursol := guid.GUID(1), creatureGUID(62947, 1)
	start := time.UnixMilli(1794844804500)
	require.NoError(t, h.Process(damage(start, player, ursol)))
	// Ursol disappears for over two minutes while successive Horrors spawn.
	for i, delay := range []time.Duration{33, 65, 97, 129} {
		horror := creatureGUID(29481, uint32(i+2))
		at := start.Add(delay * time.Second)
		require.NoError(t, h.Process(damage(at, player, horror)))
		require.NoError(t, h.Process(slain(at.Add(time.Second), player, horror)))
	}
	require.NoError(t, h.Process(damage(start.Add(132*time.Second), ursol, player)))
	end := time.UnixMilli(1794844967226)
	require.NoError(t, h.Process(slain(end, player, ursol)))
	result, err := h.Finalize(ctx)
	require.NoError(t, err)
	require.Len(t, result.Encounters, 1)
	e := result.Encounters[0]
	require.Equal(t, "Ursol", e.Name)
	require.Equal(t, encounter.KillTypeClean, e.KillType)
	require.Equal(t, end, e.Combat.End)
}
