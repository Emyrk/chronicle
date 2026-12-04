package wowspec

import (
	"testing"

	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/stretchr/testify/require"
)

func catalogFixture() *talents.TalentTreeData {
	return &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{2: {Tabs: []talents.TalentTabData{
		{Name: "Retribution", OrderIndex: 2, Talents: []talents.TalentEntry{{Name: "Divine Storm", TierID: 10, TabIndex: 4, SpellRanks: []int32{53385}}}},
		{Name: "Holy", OrderIndex: 0, Talents: []talents.TalentEntry{{Name: "Beacon of Light", TierID: 10, TabIndex: 7, SpellRanks: []int32{53564, 53563}, IconTexture: "spell_holy_beaconoflight"}}},
		{Name: "Protection", OrderIndex: 1, Talents: []talents.TalentEntry{{Name: "Hammer of the Righteous", TierID: 10, TabIndex: 5, SpellRanks: []int32{53595}}}},
	}}}}
}

func TestCapstoneCatalogMatchesResolverAndIsDeterministic(t *testing.T) {
	t.Parallel()
	data := catalogFixture()
	got := CapstoneCatalog(data)
	require.Len(t, got, 4)
	require.Equal(t, []int32{53563, 53564, 53595, 53385}, []int32{got[0].SpellID, got[1].SpellID, got[2].SpellID, got[3].SpellID})
	require.Equal(t, 7, got[0].Node)
	require.Equal(t, "Beacon of Light", got[0].TalentName)
	require.Equal(t, "spell_holy_beaconoflight", got[0].IconTexture)
	for _, trigger := range got {
		resolved, ok := ResolveCapstone(data, trigger.ClassName, trigger.SpellID)
		require.True(t, ok)
		require.Equal(t, trigger, resolved)
	}
	for range 20 {
		require.Equal(t, got, CapstoneCatalog(data))
	}
	_, ok := ResolveCapstone(data, "PALADIN", 99999)
	require.False(t, ok)
}

func TestCapstoneCatalogFailsClosed(t *testing.T) {
	t.Parallel()
	require.Empty(t, CapstoneCatalog(nil))
	for _, tc := range []struct {
		name  string
		alter func(*talents.TalentTreeData)
	}{
		{"legacy", func(d *talents.TalentTreeData) { d.LegacyTrees = []talents.LegacyTalentTreeData{{ID: 1}} }},
		{"modern", func(d *talents.TalentTreeData) { d.Classes[2].Tabs[0].Talents[0].TraitNodeEntryIDs = []int32{1} }},
		{"duplicate order", func(d *talents.TalentTreeData) { d.Classes[2].Tabs[0].OrderIndex = 0 }},
		{"unknown name", func(d *talents.TalentTreeData) { d.Classes[2].Tabs[0].Name = "Custom" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			d := catalogFixture()
			tc.alter(d)
			require.Empty(t, CapstoneCatalog(d))
		})
	}
	d := catalogFixture()
	d.Classes[2].Tabs[1].Talents[0].SpellRanks = []int32{53385}
	for _, trigger := range CapstoneCatalog(d) {
		require.NotEqual(t, int32(53385), trigger.SpellID)
	}
}
