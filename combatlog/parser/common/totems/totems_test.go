package totems

import (
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/stretchr/testify/require"
)

func totemEntryGUID(high uint64, entry uint32) guid.GUID {
	return guid.GUID(high | uint64(entry)<<24 | 1)
}

func TestIsTotemRequiresCreatureGUID(t *testing.T) {
	t.Parallel()

	const searingTotemEntry = 2523
	creature := totemEntryGUID(0xF130000000000000, searingTotemEntry)
	totem, ok := IsTotem(creature)
	require.True(t, ok)
	require.Equal(t, uint32(searingTotemEntry), totem.ID)

	for _, id := range []guid.GUID{
		totemEntryGUID(0xF140000000000000, searingTotemEntry), // Pet
		totemEntryGUID(0xF150000000000000, searingTotemEntry), // Vehicle
		totemEntryGUID(0xF110000000000000, searingTotemEntry), // Object
	} {
		_, ok := IsTotem(id)
		require.False(t, ok)
	}
}

func TestSuperiorHealingWard(t *testing.T) {
	t.Parallel()
	want := Totem{ID: 10218, Name: "Superior Healing Ward", NormalDuration: 30 * time.Second}
	ward, ok := EntryIsTotem(10218)
	require.True(t, ok)
	require.Equal(t, want, ward)
	require.Equal(t, 30*time.Second, ward.MaxDuration())
	for _, high := range []uint64{0xF130000000000000, 0xF140000000000000, 0xF150000000000000, 0xF110000000000000} {
		ward, ok := IsTotem(totemEntryGUID(high, 10218))
		require.Equal(t, high == 0xF130000000000000, ok)
		if ok {
			require.Equal(t, want, ward)
		}
	}
}

func TestVerifiedMCTotems(t *testing.T) {
	t.Parallel()
	for entry, name := range map[uint32]string{7368: "Stoneskin Totem", 15803: "Tranquil Air Totem", 7487: "Grace of Air Totem"} {
		want := Totem{ID: entry, Name: name, NormalDuration: 120 * time.Second, Modifier: modifierTotemicMastery}
		got, ok := EntryIsTotem(entry)
		require.True(t, ok)
		require.Equal(t, want, got)
		require.Equal(t, 144*time.Second, got.MaxDuration())
		for _, high := range []uint64{0xF130000000000000, 0xF140000000000000, 0xF150000000000000, 0xF110000000000000} {
			_, ok := IsTotem(totemEntryGUID(high, entry))
			require.Equal(t, high == 0xF130000000000000, ok)
		}
	}
}

func TestBrainWashTotem(t *testing.T) {
	t.Parallel()
	want := Totem{ID: 15112, Name: "Brain Wash Totem", NormalDuration: 240 * time.Second}
	for _, high := range []uint64{0xF130000000000000, 0xF110000000000000, 0xF140000000000000, 0xF150000000000000} {
		got, ok := IsTotem(totemEntryGUID(high, 15112))
		require.Equal(t, high == 0xF130000000000000, ok)
		if ok {
			require.Equal(t, want, got)
			require.Equal(t, 240*time.Second, got.MaxDuration())
		}
	}
}

func TestDiseaseCleansingTotem(t *testing.T) {
	t.Parallel()
	want := Totem{ID: 5924, Name: "Disease Cleansing Totem", NormalDuration: 120 * time.Second, Modifier: modifierTotemicMastery}
	got, ok := EntryIsTotem(5924)
	require.True(t, ok)
	require.Equal(t, want, got)
	require.Equal(t, 144*time.Second, got.MaxDuration())
	for _, high := range []uint64{0xF130000000000000, 0xF110000000000000, 0xF140000000000000, 0xF150000000000000} {
		got, ok := IsTotem(totemEntryGUID(high, 5924))
		require.Equal(t, high == 0xF130000000000000, ok)
		if ok {
			require.Equal(t, want, got)
		}
	}
}

func TestStoneskinTotemEarlyRanks(t *testing.T) {
	t.Parallel()
	for _, entry := range []uint32{5873, 5919, 5920} {
		want := Totem{ID: entry, Name: "Stoneskin Totem", NormalDuration: 120 * time.Second, Modifier: modifierTotemicMastery}
		got, ok := EntryIsTotem(entry)
		require.True(t, ok)
		require.Equal(t, want, got)
		require.Equal(t, 144*time.Second, got.MaxDuration())
		for _, high := range []uint64{0xF130000000000000, 0xF150000000000000, 0xF110000000000000, 0xF140000000000000} {
			got, ok := IsTotem(totemEntryGUID(high, entry))
			require.Equal(t, high == 0xF130000000000000, ok)
			if ok {
				require.Equal(t, want, got)
			}
		}
	}
}

func TestZulFarrakWards(t *testing.T) {
	t.Parallel()
	for _, want := range []Totem{
		{ID: 7785, Name: "Ward of Zum'rah", NormalDuration: 20 * time.Second},
		{ID: 8179, Name: "Greater Healing Ward", NormalDuration: 30 * time.Second},
	} {
		got, ok := EntryIsTotem(want.ID)
		require.True(t, ok)
		require.Equal(t, want, got)
		require.Equal(t, want.NormalDuration, got.MaxDuration())
		for _, high := range []uint64{0xF130000000000000, 0xF140000000000000, 0xF150000000000000, 0xF110000000000000} {
			got, ok := IsTotem(totemEntryGUID(high, want.ID))
			require.Equal(t, high == 0xF130000000000000, ok)
			if ok {
				require.Equal(t, want, got)
			}
		}
	}
}

// Summons are confirmed by Hyjal report 3ik82vQvIpLyk_RL. Spell tooltips for
// 10479, 10601 and 17354 provide the Classic baseline durations.
func TestHyjalTotemDefinitions(t *testing.T) {
	t.Parallel()
	for _, want := range []Totem{
		{ID: 7413, Name: "Frost Resistance Totem", NormalDuration: 120 * time.Second},
		{ID: 7469, Name: "Nature Resistance Totem", NormalDuration: 120 * time.Second},
		{ID: 11100, Name: "Mana Tide Totem", NormalDuration: 12 * time.Second},
	} {
		for _, flavor := range []Flavor{FlavorDefault, FlavorForever} {
			expected := want
			if flavor == FlavorForever && want.ID != 11100 {
				expected.NormalDuration = 5 * time.Minute
			}
			got, ok := EntryIsTotemForFlavor(want.ID, flavor)
			require.True(t, ok)
			require.Equal(t, expected, got)
			require.Equal(t, expected.NormalDuration, got.MaxDuration())
			for _, high := range []uint64{0xF130000000000000, 0xF140000000000000, 0xF150000000000000, 0xF110000000000000} {
				got, ok := IsTotemForFlavor(totemEntryGUID(high, want.ID), flavor)
				require.Equal(t, high == 0xF130000000000000, ok)
				if ok {
					require.Equal(t, expected, got)
				}
			}
			unchanged, ok := EntryIsTotemForFlavor(2523, flavor)
			require.True(t, ok)
			baseline, ok := EntryIsTotem(2523)
			require.True(t, ok)
			require.Equal(t, baseline, unchanged, "existing totems must retain their behavior")
			_, ok = EntryIsTotemForFlavor(999999, flavor)
			require.False(t, ok)
		}
		// Flavor lookups must not mutate the baseline or change name-only callers.
		got, ok := EntryIsTotem(want.ID)
		require.True(t, ok, "entry %d", want.ID)
		require.Equal(t, want, got)
		require.Equal(t, want.NormalDuration, got.MaxDuration())
		for _, high := range []uint64{0xF130000000000000, 0xF140000000000000, 0xF150000000000000, 0xF110000000000000} {
			got, ok := IsTotem(totemEntryGUID(high, want.ID))
			require.Equal(t, high == 0xF130000000000000, ok)
			if ok {
				require.Equal(t, want, got)
			}
		}
	}
}
