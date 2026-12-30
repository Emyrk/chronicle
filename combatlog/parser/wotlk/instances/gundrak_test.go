package instances

import (
	"log/slog"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
)

func TestGundrakLivingMojo(t *testing.T) {
	t.Parallel()
	mojo := guid.GUID(0xF1300074860000E4)
	golem := creatureGUID(29832)
	for _, tc := range []struct {
		name           string
		boss           uint32
		wipe, extraAdd bool
		want           encounter.KillType
		remaining      []guid.GUID
	}{
		{"Colossus kill", 29307, false, false, encounter.KillTypeClean, nil},
		{"another add remains", 29307, false, true, encounter.KillTypePartial, []guid.GUID{golem}},
		{"Colossus wipe", 29307, true, false, encounter.KillTypeWipe, []guid.GUID{creatureGUID(29307)}},
		{"Moorabi kill", 29305, false, false, encounter.KillTypePartial, []guid.GUID{mojo}},
		{"standalone trash", 0, false, false, encounter.KillTypeReset, []guid.GUID{mojo}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			flavor := database.WoWFlavor{database.FlavorWrath, database.FlavorChromieCraft}
			ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: flavor, Format: database.LogFormat335aCcAddon})
			h := GundrakFactory.NewHookable(ctx, slog.Default(), unitdb.New(flavor),
				zone.Zone{Name: "Gundrak", MapID: 604}, flavor)
			player := guid.GUID(1)
			// Reproduce the relative event times in report 7vXAe59jY748G8DH.
			start := time.Unix(0, 0).UTC()
			at := func(ms int) messages.MessageBase {
				return messages.Base(start.Add(time.Duration(ms) * time.Millisecond))
			}
			hit := func(target guid.GUID, ms int) {
				t.Helper()
				require.NoError(t, h.Process(&messages.Damage{
					MessageBase: at(ms), Caster: &player, Target: target, Amount: 1,
				}))
			}
			hit(mojo, 0)
			if tc.extraAdd {
				hit(golem, 100)
			}
			if tc.boss != 0 {
				boss := creatureGUID(tc.boss)
				hit(boss, 1815)
				hit(boss, 50000) // Keep the boss active past Mojo's timeout.
				if tc.wipe {
					require.NoError(t, h.Process(&messages.Slain{MessageBase: at(55000), Victim: player, Killer: &boss}))
				}
				require.NoError(t, h.Process(messages.TimedOut(start.Add(61*time.Second))))
				if !tc.wipe {
					require.NoError(t, h.Process(&messages.Slain{MessageBase: at(62700), Victim: boss, Killer: &player}))
				}
			}
			require.NoError(t, h.Process(messages.TimedOut(start.Add(2*time.Minute))))
			result, err := h.Finalize(ctx)
			require.NoError(t, err)
			require.Len(t, result.Encounters, 1)
			enc := result.Encounters[0]
			require.Equal(t, tc.boss != 0, enc.Boss)
			activity := enc.Combat.Hostiles[mojo].Activity
			require.Len(t, activity, 1)
			wantEnd := period.EndStateTimeout
			if tc.boss == 29307 {
				wantEnd = period.EndStateSlain
			}
			require.Equal(t, wantEnd, activity[0].EndState)
			require.Equal(t, start.Add(time.Minute), activity[0].End.Timestamp.Date())
			require.Equal(t, tc.want, enc.KillType)
			require.ElementsMatch(t, tc.remaining, enc.Remaining)
		})
	}
}
