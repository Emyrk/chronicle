package armory

import (
	"fmt"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/castv2"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/wowspec"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func capstoneDataset() *talents.TalentTreeData {
	return &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{2: {Tabs: []talents.TalentTabData{
		{Name: "Holy", OrderIndex: 0, Talents: []talents.TalentEntry{{TierID: 10, TabIndex: 2, SpellRanks: []int32{53563}}}},
		{Name: "Protection", OrderIndex: 1, Talents: []talents.TalentEntry{{TierID: 10, TabIndex: 0, SpellRanks: []int32{53595}}}},
		{Name: "Retribution", OrderIndex: 2, Talents: []talents.TalentEntry{{TierID: 10, TabIndex: 0, SpellRanks: []int32{53385}}}},
	}}}}
}

func TestCapstoneEvidenceLifecycle(t *testing.T) {
	t.Parallel()
	units := unitdb.New(nil)
	tracker := New(units)
	tracker.SetTalentData(capstoneDataset())
	id := guid.GUID(10)
	stale := &combatant.Talents{Summary: [3]uint8{0, 0, 51}, Trees: [3][]uint8{{0, 0, 0}, {0}, {1}}}
	player := combatant.Combatant{Guid: id, Name: "Paladin", HeroClass: types.HeroClassesPALADIN, Talents: stale}
	process := func(m messages.Message) {
		require.NoError(t, units.ProcessMessage(m))
		require.NoError(t, tracker.ProcessMessage(true, uuid.Nil, m))
	}
	process(&messages.Combatant{Combatant: player})
	process(&messages.SpellStart{Caster: id, SpellID: 53563})
	process(&messages.SpellFail{Caster: id})
	require.Equal(t, stale, units.Players[id].Talents)
	// Receiving an aura is not proof of the recipient's specialization.
	process(&messages.Aura{Target: id, SpellData: &chrondbc.Spell{ID: 53563}, State: types.AuraStateAdded})
	require.Equal(t, stale, units.Players[id].Talents)
	process(&messages.SpellGo{Caster: id, SpellID: 53563})
	require.Nil(t, units.Players[id].Talents)
	require.Nil(t, tracker.Players[id].Talents)
	require.Equal(t, "Holy", units.Players[id].InferredSpecialization.Spec)
	epoch := units.Players[id].TalentEpoch
	process(&messages.SpellGo{Caster: id, SpellID: 53563})
	require.Equal(t, epoch, units.Players[id].TalentEpoch)
	cached := &messages.Combatant{Combatant: player}
	process(cached)
	require.Nil(t, units.Players[id].Talents)
	require.Equal(t, "Holy", units.Players[id].InferredSpecialization.Spec)
	require.Equal(t, epoch, units.Players[id].TalentEpoch)
	// A different instance tracker must retain the parse-wide stale-build guard.
	tracker = New(units)
	tracker.SetTalentData(capstoneDataset())
	process(&messages.Combatant{Combatant: player})
	require.Nil(t, units.Players[id].Talents)
	require.Equal(t, "Holy", units.Players[id].InferredSpecialization.Spec)
	// Conflicting successful capstones do not use last-wins inference.
	process(&messages.SpellGo{Caster: id, SpellID: 53595})
	require.Equal(t, "Unknown", units.Players[id].InferredSpecialization.Spec)
	process(&messages.SpellGo{Caster: id, SpellID: 53563})
	require.Equal(t, "Unknown", units.Players[id].InferredSpecialization.Spec)
	// Direct authoritative evidence repairs even the previously rejected build.
	process(&messages.CombatantTalents{Guid: id})
	require.NotNil(t, units.Players[id].Talents)
	require.Nil(t, units.Players[id].InferredSpecialization)
	process(&messages.SpellGo{Caster: id, SpellID: 53563})
	require.Equal(t, "Holy", units.Players[id].InferredSpecialization.Spec)
	epoch = units.Players[id].TalentEpoch
	process(&messages.Aura{MessageBase: messages.Base(time.Unix(10, 0)), Target: id, SpellData: &chrondbc.Spell{ID: respecAuraSpellID}, State: types.AuraStateAdded})
	require.Nil(t, units.Players[id].Talents)
	require.Nil(t, units.Players[id].InferredSpecialization)
	require.Greater(t, units.Players[id].TalentEpoch, epoch)
	epoch = units.Players[id].TalentEpoch
	process(&messages.Aura{Target: id, SpellData: &chrondbc.Spell{ID: respecAuraSpellID}, State: types.AuraStateAdded})
	require.Equal(t, epoch, units.Players[id].TalentEpoch)

	fresh := player
	fresh.Talents = &combatant.Talents{Summary: [3]uint8{51, 0, 0}, Trees: [3][]uint8{{0, 0, 1}, {0}, {0}}}
	process(&messages.Combatant{Combatant: fresh})
	process(&messages.SpellGo{Caster: id, SpellID: 53563})
	require.Equal(t, fresh.Talents, units.Players[id].Talents)
	require.Nil(t, units.Players[id].InferredSpecialization)
}

func TestCapstoneFailClosedAndOwnership(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name     string
		class    types.HeroClasses
		data     *talents.TalentTreeData
		build    *combatant.Talents
		inferred bool
	}{
		{"missing dataset", types.HeroClassesPALADIN, nil, nil, false},
		{"wrong class", types.HeroClassesMAGE, capstoneDataset(), nil, false},
		{"unknown build", types.HeroClassesPALADIN, capstoneDataset(), nil, true},
		{"truncated layout", types.HeroClassesPALADIN, capstoneDataset(), &combatant.Talents{Trees: [3][]uint8{{1}}}, true},
		{"owns indexed node", types.HeroClassesPALADIN, capstoneDataset(), &combatant.Talents{Trees: [3][]uint8{{0, 0, 1}}}, false},
		{"matching spec does not own indexed node", types.HeroClassesPALADIN, capstoneDataset(), &combatant.Talents{Summary: [3]uint8{51, 0, 0}, Trees: [3][]uint8{{0, 0, 0}}}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			units := unitdb.New(nil)
			tracker := New(units)
			tracker.SetTalentData(tc.data)
			id := guid.GUID(10)
			units.Players[id] = combatant.Combatant{Guid: id, HeroClass: tc.class, Talents: tc.build}
			require.NoError(t, tracker.ProcessMessage(true, uuid.Nil, &messages.SpellGo{Caster: id, SpellID: 53563}))
			require.Equal(t, tc.inferred, units.Players[id].InferredSpecialization != nil)
		})
	}
	data := capstoneDataset()
	data.Classes[2].Tabs[1].Talents[0].SpellRanks = []int32{53563}
	tracker := New(unitdb.New(nil))
	tracker.SetTalentData(data)
	_, ok := tracker.capstone("PALADIN", 53563)
	require.False(t, ok)
}

func TestCapstoneRankIDsAndUnsupportedLayouts(t *testing.T) {
	t.Parallel()
	data := capstoneDataset()
	data.Classes[2].Tabs[0].Talents[0].SpellRanks = []int32{53563, 53564}
	tracker := New(unitdb.New(nil))
	tracker.SetTalentData(data)
	for _, id := range []int32{53563, 53564} {
		cap, ok := tracker.capstone("PALADIN", id)
		require.True(t, ok)
		require.Equal(t, "Holy", cap.spec)
	}
	_, ok := tracker.capstone("PALADIN", 53565)
	require.False(t, ok, "unlisted learned ranks must not be guessed")
	data.Classes[2].Tabs[0].Talents[0].TraitNodeEntryIDs = []int32{1}
	tracker.SetTalentData(data)
	_, ok = tracker.capstone("PALADIN", 53563)
	require.False(t, ok, "modern trait layouts are unsupported")
	data = capstoneDataset()
	data.LegacyTrees = []talents.LegacyTalentTreeData{{ID: 1}}
	tracker.SetTalentData(data)
	_, ok = tracker.capstone("PALADIN", 53563)
	require.False(t, ok, "account-wide legacy layouts are unsupported")
}

func TestLegacyCapstoneCastActions(t *testing.T) {
	t.Parallel()
	for _, action := range []types.CastActions{types.CastActionsCasts, types.CastActionsBeginsToCast, types.CastActionsFailsCasting, types.CastActionsChannels} {
		t.Run(string(action), func(t *testing.T) {
			t.Parallel()
			units := unitdb.New(nil)
			tracker := New(units)
			tracker.SetTalentData(capstoneDataset())
			id := guid.GUID(10)
			units.Players[id] = combatant.Combatant{Guid: id, HeroClass: types.HeroClassesPALADIN, Talents: &combatant.Talents{Trees: [3][]uint8{{0, 0, 0}}}}
			cast, err := castv2.ParseCast("CAST: 0x000000000000000A(Paladin) " + string(action) + " Beacon of Light(53563).")
			require.NoError(t, err)
			require.NoError(t, tracker.ProcessMessage(true, uuid.Nil, &messages.Cast{CastV2: cast})) //nolint:staticcheck // Deliberate support for the legacy CAST transport.
			if action == types.CastActionsCasts {
				require.Nil(t, units.Players[id].Talents)
				require.NotNil(t, units.Players[id].InferredSpecialization)
				require.Equal(t, "Holy", units.Players[id].InferredSpecialization.Spec)
			} else {
				require.NotNil(t, units.Players[id].Talents)
				require.Nil(t, units.Players[id].InferredSpecialization)
			}
		})
	}
}

func TestPendingTalentsCannotCrossRespecBeforeMetadata(t *testing.T) {
	t.Parallel()
	units := unitdb.New(nil)
	tracker := New(units)
	id := guid.GUID(10)
	require.NoError(t, tracker.ProcessMessage(false, uuid.Nil, &messages.CombatantTalents{Guid: id, Tabs: [3]messages.CombatantTalentTab{{RankDigits: "1"}}}))
	require.NoError(t, tracker.ProcessMessage(false, uuid.Nil, &messages.Aura{Target: id, SpellData: &chrondbc.Spell{ID: 57734}, State: types.AuraStateAdded}))
	raw := &messages.Combatant{Combatant: combatant.Combatant{Guid: id, Name: "Paladin", HeroClass: types.HeroClassesPALADIN}}
	require.NoError(t, units.ProcessMessage(raw))
	require.NoError(t, tracker.ProcessMessage(false, uuid.Nil, raw))
	require.Nil(t, tracker.Players[id].Talents)
	require.Nil(t, units.Players[id].Talents)
	require.Equal(t, uint64(1), units.Players[id].TalentEpoch)
}

func TestParserCapstoneCatalogParity(t *testing.T) {
	t.Parallel()
	data := capstoneDataset()
	tracker := New(unitdb.New(nil))
	tracker.SetTalentData(data)
	catalog := wowspec.CapstoneCatalog(data)
	require.Len(t, catalog, 3)
	for _, entry := range catalog {
		cap, ok := tracker.capstone(entry.ClassName, entry.SpellID)
		require.True(t, ok)
		require.Equal(t, entry.Spec, cap.spec)
		require.Equal(t, entry.Tree, cap.tree)
		require.Equal(t, entry.Node, cap.node)
	}
	count := 0
	for _, spells := range tracker.capstones {
		count += len(spells)
	}
	require.Equal(t, len(catalog), count)
}

func TestCapstoneHigherRankOwnershipAndEvidence(t *testing.T) {
	t.Parallel()
	for _, owned := range []bool{false, true} {
		t.Run(fmt.Sprint(owned), func(t *testing.T) {
			t.Parallel()
			data := capstoneDataset()
			data.Classes[2].Tabs[2].Talents[0].SpellRanks = []int32{20066}
			data.SpellRankChains = []talents.SpellRankChain{{SpellID: 20066, FirstSpell: 20066, Rank: 1}, {SpellID: 51557, PrevSpell: 20066, FirstSpell: 20066, Rank: 2}, {SpellID: 51558, PrevSpell: 51557, FirstSpell: 20066, Rank: 3}}
			units := unitdb.New(nil)
			tracker := New(units)
			tracker.SetTalentData(data)
			id := guid.GUID(10)
			build := &combatant.Talents{Trees: [3][]uint8{{0, 0, 0}, {0}, {0}}}
			if owned {
				build.Trees[2][0] = 1
			}
			units.Players[id] = combatant.Combatant{Guid: id, HeroClass: types.HeroClassesPALADIN, Talents: build}
			tracker.observeCapstone(&messages.SpellGo{Caster: id, SpellID: 51558})
			if owned {
				require.Equal(t, build, units.Players[id].Talents)
				require.Nil(t, units.Players[id].InferredSpecialization)
			} else {
				require.Nil(t, units.Players[id].Talents)
				require.Equal(t, &combatant.InferredSpecialization{Spec: "Retribution", SpellID: 51558}, units.Players[id].InferredSpecialization)
				epoch := units.Players[id].TalentEpoch
				tracker.observeCapstone(&messages.SpellGo{Caster: id, SpellID: 51557})
				require.Equal(t, epoch, units.Players[id].TalentEpoch)
				require.Equal(t, int32(51558), units.Players[id].InferredSpecialization.SpellID)
			}
		})
	}
}
