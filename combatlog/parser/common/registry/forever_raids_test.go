package registry

import (
	"log/slog"
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/require"
)

func TestForeverReleaseRaidZones(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	reg := RegistryForFlavor(slog.Default(), flavor)
	vanilla := RegistryForFlavor(slog.Default(), database.WoWFlavor{database.FlavorVanilla})

	for _, tc := range []struct {
		name    string
		alias   string
		mapID   uint32
		bosses  int
		entries int
	}{
		{"The Barrow Deeps", "Barrow Deeps", 3052, 8, 31},
		{"Hyjal Summit", "Hyjal Summit", 2981, 13, 31},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			entry := reg.EntryByName(tc.name)
			require.NotNil(t, entry)
			require.Equal(t, instances.InstanceCategoryRaid, entry.Category)
			require.NotEmpty(t, entry.Comment)
			require.NotNil(t, entry.BossCount)
			require.Equal(t, tc.bosses, *entry.BossCount)
			// Provisional identities do not establish progression order.
			require.Len(t, entry.HostileEntries, tc.entries)
			require.Empty(t, entry.ProgressionBosses)
			if tc.name == "The Barrow Deeps" {
				require.NotNil(t, entry.SpeedrunRules)
				require.Len(t, entry.SpeedrunRules.Requirements, 9)
			} else {
				require.NotNil(t, entry.SpeedrunRules)
				require.Len(t, entry.SpeedrunRules.Requirements, 16)
			}
			require.Nil(t, vanilla.EntryByName(tc.name))

			for _, z := range []zone.Zone{
				{Name: tc.name, IsInstance: true, InstanceType: "raid"},
				{Name: tc.alias, IsInstance: true, InstanceType: "raid"},
				{Name: "localized raid name", MapID: tc.mapID, IsInstance: true, InstanceType: "raid"},
			} {
				instance := reg.GetInstance(t.Context(), false, z, unitdb.New(flavor), flavor)
				require.NotNil(t, instance)
				require.Equal(t, tc.name, instance.Name())
			}
			// Do not confuse the entrance's outdoor zone with the raid.
			require.Nil(t, reg.GetInstance(t.Context(), false,
				zone.Zone{Name: tc.alias, IsInstance: false, InstanceType: "none"},
				unitdb.New(flavor), flavor))
		})
	}
}

// Zones observed in combatlog-2a68f70d-db5a-4063-947d-04c2d31739d8.txt.
func TestForeverHyjalLogZones(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	reg := RegistryForFlavor(slog.Default(), flavor)
	for _, name := range []string{"Hyjal Summit", "The Rootspire", "The Undergrove"} {
		instance := reg.GetInstance(t.Context(), false,
			zone.Zone{Name: name, MapID: 2981, IsInstance: true, InstanceType: "242"},
			unitdb.New(flavor), flavor)
		require.NotNil(t, instance, name)
		require.Equal(t, "Hyjal Summit", instance.Name())
	}
	require.Nil(t, reg.GetInstance(t.Context(), false,
		zone.Zone{Name: "Mount Hyjal", MapID: 2981, IsInstance: false, InstanceType: "0"},
		unitdb.New(flavor), flavor))
}

func TestForeverReleaseOnyxiaBaseline(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorVanilla, database.FlavorWoWForever}
	reg := RegistryForFlavor(slog.Default(), flavor)
	entry := reg.EntryByName("Onyxia's Lair")
	require.NotNil(t, entry)
	require.Equal(t, "Onyxia", entry.HostileEntries[10184].EncounterName)
	require.True(t, entry.HostileEntries[10184].Boss)
	instance := reg.GetInstance(t.Context(), false,
		zone.Zone{Name: "localized raid name", MapID: 249, IsInstance: true, InstanceType: "raid"},
		unitdb.New(flavor), flavor)
	require.NotNil(t, instance)
	require.Equal(t, "Onyxia's Lair", instance.Name())
}
