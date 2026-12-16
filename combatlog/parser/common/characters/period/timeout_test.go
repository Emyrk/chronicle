package period

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/stretchr/testify/require"
)

func TestResetGraceDeadline(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name              string
		exit, check, want time.Duration
		state             EndState
	}{
		{"grace first", 10 * time.Second, 15 * time.Second, 15 * time.Second, EndStateReset},
		{"inactivity first", 58 * time.Second, 60 * time.Second, 60 * time.Second, EndStateTimeout},
		{"late message grace first", 10 * time.Second, 90 * time.Second, 15 * time.Second, EndStateReset},
		{"late message inactivity first", 58 * time.Second, 90 * time.Second, 60 * time.Second, EndStateTimeout},
		{"equal deadlines", 55 * time.Second, 60 * time.Second, 60 * time.Second, EndStateReset},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
			p := NewInactivityPeriod(1, time.Minute)
			p.Begin("damage", &messages.Damage{MessageBase: messages.Base(base)})
			p.EnterResetGracePeriod("unit left combat", &messages.UnitCombatState{MessageBase: messages.Base(base.Add(tc.exit)), Unit: 1})
			require.False(t, p.TimeoutDue(base.Add(tc.want-time.Nanosecond)))
			require.False(t, p.HandleTimeout(base.Add(tc.want-time.Nanosecond)))
			require.True(t, p.TimeoutDue(base.Add(tc.check)))
			require.True(t, p.HandleTimeout(base.Add(tc.check)))
			require.Equal(t, tc.state, p.EndState)
			require.Equal(t, base.Add(tc.want), p.Period.End.Timestamp.Date())
			require.Equal(t, base, p.LastActive.Timestamp.Date())
		})
	}
}

func TestResetGraceBumpAndRepeatedExit(t *testing.T) {
	t.Parallel()
	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	p := NewInactivityPeriod(1, time.Minute)
	p.Begin("damage", &messages.Damage{MessageBase: messages.Base(base)})
	p.EnterResetGracePeriod("unit left combat", &messages.UnitCombatState{MessageBase: messages.Base(base.Add(time.Second)), Unit: 1})
	p.EnterResetGracePeriod("unit left combat", &messages.UnitCombatState{MessageBase: messages.Base(base.Add(2 * time.Second)), Unit: 1})
	require.Equal(t, base.Add(6*time.Second), p.Meta.ResetDeadline)
	p.Bump("damage", &messages.Damage{MessageBase: messages.Base(base.Add(3 * time.Second))})
	require.False(t, p.Meta.PendingReset)
	require.False(t, p.HandleTimeout(base.Add(6*time.Second)))
	require.True(t, p.HandleTimeout(base.Add(63*time.Second+time.Nanosecond)))
	require.Equal(t, EndStateTimeout, p.EndState)
}
