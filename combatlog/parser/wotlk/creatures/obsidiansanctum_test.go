package creatures

import (
	"fmt"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestObsidianSanctumAcolytes(t *testing.T) {
	t.Parallel()
	for _, entry := range []uint32{31218, 31219} {
		for _, ending := range []string{"timeout", "boss death"} {
			t.Run(fmt.Sprintf("%d/%s", entry, ending), func(t *testing.T) {
				t.Parallel()
				flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWrath}
				all := characters.NewCharacters(unitdb.New(flavor), NewCharacterFactories(flavor), identifier.NewIdentifier(map[uint32]identifier.Identity{}))
				player := guid.GUID(1)
				acolyteID := wotlkEntryGUID(0xF130000000000000, entry)
				bossID := wotlkEntryGUID(0xF130000000000000, 28860)
				start := time.Date(2026, time.December, 1, 12, 0, 0, 0, time.UTC)
				_, err := all.Process(testDamage(start, acolyteID, player))
				require.NoError(t, err)
				acolyte, ok := all.Get(acolyteID)
				require.True(t, ok)
				require.True(t, acolyte.IsActive())

				switch ending {
				case "timeout":
					_, err = all.Process(messages.TimedOut(start.Add(characters.InactivityTimeout + time.Second)))
				case "boss death":
					_, err = all.Process(testDamage(start, bossID, player))
					require.NoError(t, err)
					_, err = all.Process(&messages.Slain{
						MessageBase: messages.Base(start.Add(10 * time.Second)),
						Killer:      &player,
						Victim:      bossID,
					})
				}
				require.NoError(t, err)
				require.False(t, acolyte.IsActive())
				require.Equal(t, period.EndStateSlain, acolyte.LastEndState())
			})
		}
	}
}
