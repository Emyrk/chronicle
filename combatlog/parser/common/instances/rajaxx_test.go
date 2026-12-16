package instances

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/stretchr/testify/require"
)

func TestRajaxxAlliesDoNotTrackFights(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name  string
		entry uint32
	}{
		{name: "Lieutenant General Andorov", entry: 15471},
		{name: "Kaldorei Elite", entry: 15473},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			h := newFinalizeTestHookableWithHostiles(t, RuinsOfAhnQirajHostiles())
			base := time.Date(2026, time.December, 4, 6, 19, 49, 0, time.UTC)
			player, boss, ally := guid.GUID(1), creatureGUID(15341, 1), creatureGUID(tc.entry, 1)
			damage := func(at time.Time, caster, target guid.GUID) {
				t.Helper()
				require.NoError(t, h.Process(&messages.Damage{MessageBase: messages.Base(at), Caster: &caster, Target: target, Amount: 1}))
			}

			// Friendly activity must not start a fight, even when a player hits the NPC.
			damage(base, player, ally)
			damage(base.Add(time.Second), ally, player)
			require.False(t, h.currentFight.active())
			require.Equal(t, types.AffiliationFriendly, h.IdentifyUnit(ally).Affiliation)

			damage(base.Add(2*time.Second), player, boss)
			damage(base.Add(3*time.Second), ally, boss)
			damage(base.Add(4*time.Second), boss, ally)
			require.NotNil(t, h.currentFight)
			require.NotContains(t, h.currentFight.ActiveHostiles, ally)

			death := base.Add(50 * time.Second)
			require.NoError(t, h.Process(&messages.Slain{MessageBase: messages.Base(death), Victim: boss, Killer: &player}))
			require.Len(t, h.completedFights, 1, "surviving allies must not keep the fight open")
			result, err := h.fightEncounter(h.completedFights[0])
			require.NoError(t, err)
			require.Equal(t, "General Rajaxx", result.Name)
			require.Equal(t, encounter.KillTypeClean, result.KillType)
			require.Equal(t, death, h.completedFights[0].End)

			damage(death.Add(time.Second), ally, player)
			require.Len(t, h.completedFights, 1)
			require.False(t, h.currentFight.active())
		})
	}
}
