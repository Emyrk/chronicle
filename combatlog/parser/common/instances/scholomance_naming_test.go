package instances

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestScholomanceEncounterNaming(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name    string
		entries []uint32
		want    string
	}{
		{name: "together", entries: []uint32{10432, 10433}, want: "Vectus & Marduk Blackpool"},
		{name: "together reversed", entries: []uint32{10433, 10432}, want: "Vectus & Marduk Blackpool"},
		{name: "Vectus alone", entries: []uint32{10432}, want: "Vectus"},
		{name: "Marduk alone", entries: []uint32{10433}, want: "Marduk Blackpool"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			h := &Hookable{Identifier: ScholomanceFactory.Hostiles(database.WoWFlavor{database.FlavorVanilla})}
			start := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
			fight := encounter.Fight{Start: start, End: start.Add(time.Minute), Hostiles: make(map[guid.GUID]encounter.CharacterFight)}
			for i, entry := range tc.entries {
				id := creatureGUID(entry, 1)
				fight.Hostiles[id] = encounter.CharacterFight{
					ID: id,
					Activity: []period.Period{{
						Start:    &period.Moment{Timestamp: &messages.Damage{MessageBase: messages.Base(start.Add(time.Duration(i) * time.Second))}},
						End:      &period.Moment{Timestamp: &messages.Slain{MessageBase: messages.Base(fight.End), Victim: id}},
						EndState: period.EndStateSlain,
					}},
				}
			}
			for _, hostile := range fight.Hostiles {
				identity := h.IdentifyUnit(hostile.ID)
				require.Empty(t, identity.EncounterName)
				require.NotNil(t, identity.EncounterNameFn)
				result := identity.EncounterNameFn(fight)
				if len(tc.entries) == 2 {
					require.NotNil(t, result)
					require.Equal(t, tc.want, result.EncounterName)
				} else {
					require.Nil(t, result)
				}
			}
			got, err := h.fightEncounter(fight)
			require.NoError(t, err)
			require.Equal(t, tc.want, got.Name)
			require.True(t, got.Boss)
			require.Equal(t, types.EncounterTypeBOSS, got.Type)
		})
	}
}
