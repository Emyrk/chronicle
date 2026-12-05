package spellrank

import (
	"github.com/stretchr/testify/require"
	"testing"
)

func TestChains(t *testing.T) {
	t.Parallel()
	rows, err := Chains([]Link{{51557, 51558}, {20066, 51557}, {20066, 51557}})
	require.NoError(t, err)
	require.Equal(t, []Row{{20066, 0, 20066, 1}, {51557, 20066, 20066, 2}, {51558, 51557, 20066, 3}}, rows)
	for _, links := range [][]Link{
		{{1, 1}}, {{0, 2}}, {{1, -2}}, {{1, 2}, {1, 3}}, {{1, 3}, {2, 3}}, {{1, 2}, {2, 1}}, {{1, 2}, {3, 4}, {4, 3}},
	} {
		_, err := Chains(links)
		require.Error(t, err)
	}
	rows, err = Chains([]Link{})
	require.NoError(t, err)
	require.Empty(t, rows)
}
