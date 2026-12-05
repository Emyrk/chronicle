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

func TestCapstoneVerifiedRanks(t *testing.T) {
	t.Parallel()
	fixture := func() *talents.TalentTreeData {
		d := catalogFixture()
		d.Classes[2].Tabs[0].Talents[0].SpellRanks = []int32{20066}
		d.SpellRankChains = []talents.SpellRankChain{{SpellID: 20066, FirstSpell: 20066, Rank: 1}, {SpellID: 51557, PrevSpell: 20066, FirstSpell: 20066, Rank: 2}, {SpellID: 51558, PrevSpell: 51557, FirstSpell: 20066, Rank: 3}}
		return d
	}
	d := fixture()
	for _, spell := range []int32{20066, 51557, 51558} {
		cap, ok := ResolveCapstone(d, "PALADIN", spell)
		require.True(t, ok)
		require.Equal(t, spell, cap.SpellID)
		require.Equal(t, "Retribution", cap.Spec)
		require.Equal(t, 4, cap.Node)
		require.Contains(t, CapstoneCatalog(d), cap)
	}
	// Multiple ranks listed by the same node are one owner, not ambiguity.
	d.Classes[2].Tabs[0].Talents[0].SpellRanks = []int32{20066, 51557}
	_, ok := ResolveCapstone(d, "PALADIN", 51558)
	require.True(t, ok)
	for _, tc := range []struct {
		name  string
		alter func(*talents.TalentTreeData)
	}{
		{"no dataset chain", func(d *talents.TalentTreeData) { d.SpellRankChains = nil }},
		{"missing predecessor", func(d *talents.TalentTreeData) { d.SpellRankChains = d.SpellRankChains[1:] }},
		{"wrong predecessor", func(d *talents.TalentTreeData) { d.SpellRankChains[2].PrevSpell = 999 }},
		{"cycle", func(d *talents.TalentTreeData) { d.SpellRankChains[0].PrevSpell = 51558 }},
		{"duplicate rank", func(d *talents.TalentTreeData) { d.SpellRankChains[2].Rank = 2 }},
		{"duplicate ID", func(d *talents.TalentTreeData) { d.SpellRankChains = append(d.SpellRankChains, d.SpellRankChains[2]) }},
		{"unrelated talent owner", func(d *talents.TalentTreeData) { d.Classes[2].Tabs[1].Talents[0].SpellRanks = []int32{51557} }},
		{"nonterminal owner", func(d *talents.TalentTreeData) {
			d.Classes[2].Tabs[0].Talents = append(d.Classes[2].Tabs[0].Talents, talents.TalentEntry{TierID: 1, TabIndex: 1, SpellRanks: []int32{51557}})
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			d := fixture()
			tc.alter(d)
			_, ok := ResolveCapstone(d, "PALADIN", 51558)
			require.False(t, ok)
			for _, cap := range CapstoneCatalog(d) {
				require.NotEqual(t, int32(51558), cap.SpellID)
			}
		})
	}
}
