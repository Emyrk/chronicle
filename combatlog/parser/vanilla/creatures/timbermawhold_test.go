package creatures_test

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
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
