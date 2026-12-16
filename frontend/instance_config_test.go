package frontend

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestInstanceBackground(t *testing.T) {
	t.Parallel()

	background, ok := InstanceBackground("Molten Core")
	require.True(t, ok)
	require.Equal(t, "/c/images/loadingscreens/LoadScreenMoltenCore.webp", background)

	background, ok = InstanceBackground("molten core")
	require.True(t, ok)
	require.Equal(t, "/c/images/loadingscreens/LoadScreenMoltenCore.webp", background)

	background, ok = InstanceBackground("Unknown Instance")
	require.False(t, ok)
	require.Empty(t, background)
}

func TestForeverRaidBackgrounds(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name   string
		screen string
	}{
		{name: "The Barrow Deeps", screen: "LoadScreenBarrowDeeps"},
		{name: "Hyjal Summit", screen: "LoadScreenHyjalSummit"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			for _, name := range []string{tc.name, strings.ToLower(tc.name)} {
				background, ok := InstanceBackground(name)
				require.True(t, ok)
				require.Equal(t, "/c/images/loadingscreens/"+tc.screen+".webp", background)

				imagePath, ok := InstanceOGImage(name)
				require.True(t, ok)
				require.Equal(t, "/c/images/og/loadingscreens/"+tc.screen+".jpg", imagePath)
			}
		})
	}
}

func TestCityOfDalaranBackground(t *testing.T) {
	t.Parallel()

	for _, name := range []string{"City of Dalaran", "city of dalaran"} {
		background, ok := InstanceBackground(name)
		require.True(t, ok)
		require.Equal(t, "https://icons.chronicleclassic.com/forever/loadingscreens/2959-7e4b16c03c4a4ca4-city-of-dalaran.webp", background)
	}
}

func TestInstanceOGImage(t *testing.T) {
	t.Parallel()

	imagePath, ok := InstanceOGImage("Molten Core")
	require.True(t, ok)
	require.Equal(t, "/c/images/og/loadingscreens/LoadScreenMoltenCore.jpg", imagePath)

	imagePath, ok = InstanceOGImage("molten core")
	require.True(t, ok)
	require.Equal(t, "/c/images/og/loadingscreens/LoadScreenMoltenCore.jpg", imagePath)

	imagePath, ok = InstanceOGImage("Unknown Instance")
	require.False(t, ok)
	require.Empty(t, imagePath)
}
