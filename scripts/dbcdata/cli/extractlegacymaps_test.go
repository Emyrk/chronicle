package cli

import (
	"fmt"
	"math"
	"testing"

	"github.com/Gophercraft/core/format/dbc/dbdefs"
	"github.com/stretchr/testify/require"
)

func TestParseLegacyMapInstanceTile(t *testing.T) {
	t.Parallel()

	directory, floor, tile, ok := parseLegacyMapInstanceTile(`Interface\WorldMap\Naxxramas\Naxxramas6_12.blp`)
	require.True(t, ok)
	require.Equal(t, "naxxramas", directory)
	require.Equal(t, int32(6), floor)
	require.Equal(t, int32(12), tile)

	directory, floor, tile, ok = parseLegacyMapInstanceTile("interface/worldmap/shadowfangkeep/shadowfangkeep9.blp")
	require.True(t, ok)
	require.Equal(t, "shadowfangkeep", directory)
	require.Equal(t, int32(1), floor)
	require.Equal(t, int32(9), tile)

	_, _, _, ok = parseLegacyMapInstanceTile("interface/worldmap/alterac/alterachighlight.blp")
	require.False(t, ok)
}

func TestBuildLegacyMapManifest(t *testing.T) {
	t.Parallel()

	files := make(map[string]string)
	for tile := 1; tile <= 12; tile++ {
		addLegacyTestFile(files, fmt.Sprintf("Interface/WorldMap/Durotar/Durotar%d.blp", tile))
		addLegacyTestFile(files, fmt.Sprintf("Interface/WorldMap/ShadowfangKeep/ShadowfangKeep%d.blp", tile))
	}
	addLegacyTestFile(files, "Interface/WorldMap/Durotar/RazorHill1.blp")
	addLegacyTestFile(files, "Interface/WorldMap/Durotar/RazorHill2.blp")

	resolveFile := func(path string) (string, bool) {
		original, ok := files[normalizeLegacyMapPath(path)]
		return original, ok
	}

	manifest, sourcePaths, err := buildLegacyMapManifest(
		[]dbdefs.Ent_WorldMapArea{
			{
				ID: 4, MapID: 1, AreaID: 14, AreaName: "Durotar",
				LocLeft: -1962.5, LocRight: -7250, LocTop: 1808.33, LocBottom: -1716.67,
			},
			{ID: 619, MapID: 309, AreaID: 1977, AreaName: "ZulGurub"},
		},
		[]dbdefs.Ent_WorldMapOverlay{{
			ID: 5, MapAreaID: 4, TextureName: "RazorHill", TextureWidth: 300, TextureHeight: 200, OffsetX: 445, OffsetY: 182,
		}},
		map[int32]string{14: "Durotar"},
		[]wowdataMap{
			{ID: 33, Name: "Shadowfang Keep", Directory: "Shadowfang", InstanceType: 1},
			{ID: 309, Name: "Zul'Gurub", Directory: "Zul'gurub", InstanceType: 2},
		},
		map[[2]int32]wowMapFloorBounds{{33, 1}: {MinX: -100, MaxX: 300, MinY: -50, MaxY: 150}},
		files,
		resolveFile,
		wowMapTarget{Product: "turtle", Build: "1.12.1.5875"},
	)
	require.NoError(t, err)
	require.Len(t, manifest.Maps, 1)
	require.Equal(t, wowMapManifestFormat, manifest.Format)
	require.Equal(t, "Durotar", manifest.Maps[0].Name)
	require.InDeltaSlice(t, []float64{-1716.67, -7250, -1000000, 1808.33, -1962.5, 1000000}, manifest.Maps[0].Assignments[0].Region[:], 0.001)
	require.Len(t, manifest.Maps[0].Art[0].Layers[0].Tiles, 12)
	require.Len(t, manifest.Maps[0].Art[0].Overlays, 1)
	require.Len(t, manifest.Maps[0].Art[0].Overlays[0].Tiles, 2)
	require.Len(t, manifest.Instances, 2)
	require.Equal(t, int32(33), manifest.Instances[0].MapID)
	require.Equal(t, &wowMapFloorBounds{MinX: -100, MaxX: 300, MinY: -50, MaxY: 150}, manifest.Instances[0].Floors[0].Bounds)
	require.Len(t, manifest.Instances[0].Floors[0].Tiles, 12)
	require.Equal(t, int32(309), manifest.Instances[1].MapID)
	require.Equal(t, "Zul'gurub", manifest.Instances[1].Directory)
	require.NotNil(t, manifest.Instances[1].Floors)
	require.Empty(t, manifest.Instances[1].Floors)
	require.Len(t, sourcePaths, 26)
}

func TestBuildLegacyMapInstancesKeepsFloorTileSetsSeparate(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		reverse    bool
		incomplete bool
	}{{}, {reverse: true}, {incomplete: true}} {
		t.Run(fmt.Sprintf("reverse=%t/incomplete=%t", tc.reverse, tc.incomplete), func(t *testing.T) {
			t.Parallel()
			var files []legacyMapFile
			for tile := int32(1); tile <= 12; tile++ {
				if !tc.incomplete || tile != 12 {
					files = append(files, legacyMapFile{FileDataID: tile, FileName: fmt.Sprintf("interface/worldmap/naxxramas/naxxramas1_%d.blp", tile)})
				}
				files = append(files, legacyMapFile{FileDataID: 100 + tile, FileName: fmt.Sprintf("interface/worldmap/naxxramas/naxxramas%d.blp", tile)})
			}
			if tc.reverse {
				for i, j := 0, len(files)-1; i < j; i, j = i+1, j-1 {
					files[i], files[j] = files[j], files[i]
				}
			}
			instances := buildLegacyMapInstances([]wowdataMap{{ID: 533, Name: "Naxxramas", Directory: "Naxxramas", InstanceType: 2}}, files, nil)
			require.Len(t, instances, 1)
			if tc.incomplete {
				require.Empty(t, instances[0].Floors, "incomplete numbered floors must not be patched with overview tiles")
				return
			}
			require.Len(t, instances[0].Floors, 1)
			require.Len(t, instances[0].Floors[0].Tiles, 12)
			for tile, asset := range instances[0].Floors[0].Tiles {
				require.Equal(t, int32(tile+1), asset.FileDataID, "numbered floor tiles must never be replaced by unnumbered overview tiles")
			}
		})
	}
}

func TestBuildLegacyUlduarArtworkUsesNativeTerrainFloors(t *testing.T) {
	t.Parallel()

	var files []legacyMapFile
	for tile := int32(1); tile <= 12; tile++ {
		files = append(files, legacyMapFile{FileDataID: tile, FileName: fmt.Sprintf("interface/worldmap/ulduar/ulduar%d.blp", tile)})
		for textureFloor := int32(1); textureFloor <= 5; textureFloor++ {
			files = append(files, legacyMapFile{FileDataID: textureFloor*100 + tile, FileName: fmt.Sprintf("interface/worldmap/ulduar/ulduar%d_%d.blp", textureFloor, tile)})
		}
	}
	bounds := map[[2]int32]wowMapFloorBounds{{603, 2}: {MinX: -445, MaxX: 224, MinY: 1392, MaxY: 1839}}
	instances := buildLegacyMapInstances([]wowdataMap{{ID: 603, Name: "Ulduar", Directory: "Ulduar", InstanceType: 2}}, files, bounds)
	require.Len(t, instances, 1)
	require.Len(t, instances[0].Floors, 6)
	for index, floor := range instances[0].Floors {
		require.Equal(t, int32(index+1), floor.Floor)
		require.Len(t, floor.Tiles, 12)
		for tile, asset := range floor.Tiles {
			require.Equal(t, int32(index*100+tile+1), asset.FileDataID)
		}
	}
	require.Equal(t, &wowMapFloorBounds{MinX: -445, MaxX: 224, MinY: 1392, MaxY: 1839}, instances[0].Floors[1].Bounds)
	require.Nil(t, instances[0].Floors[5].Bounds, "The Mind's Eye must not inherit another floor's calibration")
}

func TestLegacyDungeonMapBounds(t *testing.T) {
	t.Parallel()

	bounds := legacyDungeonMapBounds([]dbdefs.Ent_DungeonMap{
		{MapID: 595, FloorIndex: 0, MinX: -10, MaxX: 90, MinY: -20, MaxY: 180},
		{MapID: 595, FloorIndex: 1, Min: []float32{-30, -40}, Max: []float32{70, 160}},
		{MapID: 600, FloorIndex: 0, MinX: -10, MaxX: 90, MinY: -20, MaxY: 180, Min: []float32{0, 0}, Max: []float32{0, 0}},
		{MapID: 601, FloorIndex: 0, MinX: 90, MaxX: -10, MinY: 180, MaxY: -20},
		{MapID: 602, FloorIndex: 0, MinX: float32(math.NaN()), MaxX: 90, MinY: -20, MaxY: 180},
		{MapID: 1, FloorIndex: 0},
	})
	require.Equal(t, wowMapFloorBounds{MinX: -10, MaxX: 90, MinY: -20, MaxY: 180}, bounds[[2]int32{595, 1}])
	require.Equal(t, wowMapFloorBounds{MinX: -30, MaxX: 70, MinY: -40, MaxY: 160}, bounds[[2]int32{595, 2}])
	require.Equal(t, wowMapFloorBounds{MinX: -10, MaxX: 90, MinY: -20, MaxY: 180}, bounds[[2]int32{600, 1}], "degenerate vector fields fall back to scalar fields")
	require.Equal(t, wowMapFloorBounds{MinX: -10, MaxX: 90, MinY: -20, MaxY: 180}, bounds[[2]int32{601, 1}], "inverted extents are normalized")
	_, exists := bounds[[2]int32{602, 1}]
	require.False(t, exists, "non-finite extents are rejected")
	_, exists = bounds[[2]int32{1, 1}]
	require.False(t, exists)
}

func TestClassicDungeonFloorBoundsIncludesUlduarExterior(t *testing.T) {
	t.Parallel()

	require.Equal(t, &wowMapFloorBounds{
		MinX: -1704.1666259765625,
		MaxX: 1583.3333740234375,
		MinY: -1022.9166259765625,
		MaxY: 1168.75,
	}, classicDungeonFloorBounds(603, 1))
}

func TestClassicDungeonFloorBoundsIncludesVioletHold(t *testing.T) {
	t.Parallel()

	require.Equal(t, &wowMapFloorBounds{
		MinX: 665.346985,
		MaxX: 921.575989,
		MinY: 1813.349976,
		MaxY: 1984.170044,
	}, classicDungeonFloorBounds(608, 1))
}

func TestPruneUnavailableLegacyMapTiles(t *testing.T) {
	t.Parallel()

	manifest := wowMapManifest{
		Maps: []wowMapRecord{{Name: "Loch Modan", Art: []wowMapArtAssociation{{
			Layers:   []wowMapArtLayer{{Tiles: []wowMapTile{{FileDataID: 1}}}},
			Overlays: []wowMapArtOverlay{{ID: 281, Tiles: []wowMapTile{{FileDataID: 2}, {FileDataID: 3}}}},
		}}}},
		Instances: []wowMapInstance{{Name: "Naxxramas", Floors: []wowMapInstanceFloor{{
			Floor: 1, Tiles: []wowMapTile{{FileDataID: 4}},
		}}}},
	}

	skipped := pruneUnavailableLegacyMapTiles(&manifest, map[int32]struct{}{3: {}, 4: {}})
	require.Equal(t, []string{`"Loch Modan" overlay 281`, `"Naxxramas" floor 1`}, skipped)
	require.Empty(t, manifest.Maps[0].Art[0].Overlays)
	require.Len(t, manifest.Instances, 1)
	require.Equal(t, "Naxxramas", manifest.Instances[0].Name)
	require.Empty(t, manifest.Instances[0].Floors)
}

func addLegacyTestFile(files map[string]string, path string) {
	files[normalizeLegacyMapPath(path)] = path
}
