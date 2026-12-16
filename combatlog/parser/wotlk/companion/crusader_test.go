package companion

import (
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/stretchr/testify/require"
)

func TestCrusaderRaidGroupIDs(t *testing.T) {
	t.Parallel()
	p := New(slog.Default())
	p.SetGUIDNormalizer(guid.StripProxyPlayerRealm)
	fields := make([]string, 40)
	fields[0] = "00000001000007F5"
	fields[1] = "00000000000007F6"
	result, err := p.Feed(time.Time{}, "[1RG:"+strings.Join(fields, ",")+"]")
	require.NoError(t, err)
	require.Len(t, result, 1)
	group, ok := result[0].(*messages.RaidGroup)
	require.True(t, ok)
	require.Equal(t, guid.GUID(0x7F5), group.Groups[0][0])
	require.Equal(t, guid.GUID(0x7F6), group.Groups[0][1])
}

func TestCrusaderVehicleIDs(t *testing.T) {
	t.Parallel()
	p := New(slog.Default())
	p.SetGUIDNormalizer(guid.StripProxyPlayerRealm)
	result, err := p.Feed(time.Time{}, "[1V1700000000000,A,0xF15000812400008F,0x00000001000007F5,Vehicle,Player]")
	require.NoError(t, err)
	require.Len(t, result, 1)
	change, ok := result[0].(*messages.VehicleControl)
	require.True(t, ok)
	require.Equal(t, guid.GUID(0xF15000812400008F), change.VehicleGUID)
	require.Equal(t, guid.GUID(0x7F5), change.ControllerGUID)
}
