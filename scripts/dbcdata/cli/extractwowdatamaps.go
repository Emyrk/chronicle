package cli

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coder/serpent"
)

const wowMapManifestFormat = "chronicle-wow-map-art-v2"

type wowMapTarget struct {
	Product string `json:"product"`
	Build   string `json:"build"`
	Region  string `json:"region"`
	Locale  string `json:"locale"`
}

type wowMapManifest struct {
	Format    string           `json:"format"`
	Target    wowMapTarget     `json:"target"`
	Maps      []wowMapRecord   `json:"maps"`
	Instances []wowMapInstance `json:"instances,omitempty"`
}

type wowMapRecord struct {
	ID          int32                  `json:"id"`
	Name        string                 `json:"name"`
	ParentID    int32                  `json:"parentID"`
	Type        int32                  `json:"type"`
	Flags       int32                  `json:"flags"`
	Assignments []wowMapAssignment     `json:"assignments,omitempty"`
	Art         []wowMapArtAssociation `json:"art,omitempty"`
}

type wowMapAssignment struct {
	ID                   int32      `json:"id"`
	MapID                int32      `json:"mapID"`
	AreaID               int32      `json:"areaID"`
	OrderIndex           int32      `json:"orderIndex"`
	Region               [6]float64 `json:"region"`
	UiMin                [2]float64 `json:"uiMin"`
	UiMax                [2]float64 `json:"uiMax"`
	WMODoodadPlacementID int32      `json:"wmoDoodadPlacementID,omitempty"`
	WMOGroupID           int32      `json:"wmoGroupID,omitempty"`
}

type wowMapArtAssociation struct {
	PhaseID  int32              `json:"phaseID"`
	ArtID    int32              `json:"artID"`
	StyleID  int32              `json:"styleID"`
	Layers   []wowMapArtLayer   `json:"layers"`
	Overlays []wowMapArtOverlay `json:"overlays,omitempty"`
}

type wowMapArtOverlay struct {
	ID            int32        `json:"id"`
	OffsetX       int32        `json:"offsetX"`
	OffsetY       int32        `json:"offsetY"`
	TextureWidth  int32        `json:"textureWidth"`
	TextureHeight int32        `json:"textureHeight"`
	Tiles         []wowMapTile `json:"tiles"`
}

type wowMapReuseSource struct {
	Namespace string `json:"namespace"`
	MapID     int32  `json:"mapID"`
}

type wowMapInstance struct {
	ReusedFrom   *wowMapReuseSource      `json:"reusedFrom,omitempty"`
	MapID        int32                   `json:"mapID"`
	Name         string                  `json:"name"`
	InstanceType int32                   `json:"instanceType"`
	Directory    string                  `json:"directory"`
	Floors       []wowMapInstanceFloor   `json:"floors"`
	Styled       *wowMapRenderedInstance `json:"styled,omitempty"`
	Mesh         *wowMapMeshInstance     `json:"mesh,omitempty"`
	Renders      *wowMapManualRender     `json:"renders,omitempty"`
}

// Manually published assets may be listed before their replay placement is calibrated.
type wowMapManualRender struct {
	Path   string             `json:"path"`
	Width  int32              `json:"width"`
	Height int32              `json:"height"`
	Bounds *wowMapFloorBounds `json:"bounds,omitempty"`
}

// wowMapMeshFrame is the only glTF axis convention the frontend places:
// Y-up with X mirrored, glTF (x, y, z) = (-wow_x, wow_z, wow_y).
const wowMapMeshFrame = "wow-yup-mirrored-x"

// wowMapMeshInstance announces a dungeon's 3D mesh (a glTF binary under
// meshes/) with the world extent that places it, so the frontend needs no
// artwork or rendered layer to use it.
type wowMapMeshInstance struct {
	Path   string            `json:"path"`
	Bounds wowMapFloorBounds `json:"bounds"`
	ZMin   float64           `json:"zMin"`
	ZMax   float64           `json:"zMax"`
	Frame  string            `json:"frame"`
	// Liquid tints the mesh's `liquid_*` planes (lava, slime); absent, the
	// frontend keeps the GLB's own translucent water.
	Liquid *wowMapMeshLiquid `json:"liquid,omitempty"`
}

// wowMapMeshLiquid is a CSS hex colour (#rrggbb) and an opacity in (0, 1].
type wowMapMeshLiquid struct {
	Color   string  `json:"color"`
	Opacity float64 `json:"opacity"`
}

type wowMapRenderedInstance struct {
	Path      string            `json:"path"`
	Width     int32             `json:"width"`
	Height    int32             `json:"height"`
	Source    string            `json:"source"`
	Bounds    wowMapFloorBounds `json:"bounds"`
	Triangles int64             `json:"triangles,omitempty"`
}

type wowMapFloorBounds struct {
	MinX float64 `json:"minX"`
	MaxX float64 `json:"maxX"`
	MinY float64 `json:"minY"`
	MaxY float64 `json:"maxY"`
}

type wowMapGeneratedFloor struct {
	Name   string            `json:"name"`
	Bounds wowMapFloorBounds `json:"bounds"`
}

type wowMapInstanceFloor struct {
	Generated   *wowMapGeneratedFloor `json:"generated,omitempty"`
	Floor       int32                 `json:"floor"`
	Width       int32                 `json:"width"`
	Height      int32                 `json:"height"`
	TileWidth   int32                 `json:"tileWidth"`
	TileHeight  int32                 `json:"tileHeight"`
	Bounds      *wowMapFloorBounds    `json:"bounds,omitempty"`
	Tiles       []wowMapTile          `json:"tiles"`
	Preferred2D string                `json:"preferred2D,omitempty"`
	Renders     *wowMapManualRender   `json:"renders,omitempty"`
	Mesh        *wowMapMeshInstance   `json:"mesh,omitempty"`
}

type wowMapArtLayer struct {
	Index               int32        `json:"index"`
	Width               int32        `json:"width"`
	Height              int32        `json:"height"`
	TileWidth           int32        `json:"tileWidth"`
	TileHeight          int32        `json:"tileHeight"`
	MinScale            float64      `json:"minScale"`
	MaxScale            float64      `json:"maxScale"`
	AdditionalZoomSteps int32        `json:"additionalZoomSteps"`
	Tiles               []wowMapTile `json:"tiles"`
}

type wowMapTile struct {
	Row        int32  `json:"row"`
	Column     int32  `json:"column"`
	FileDataID int32  `json:"fileDataID"`
	Path       string `json:"path"`
}

type wowdataUiMap struct {
	ID            int32  `json:"ID"`
	Name          string `json:"Name_lang"`
	ParentUiMapID int32  `json:"ParentUiMapID"`
	Type          int32  `json:"Type"`
	Flags         int32  `json:"Flags"`
}

type wowdataUiMapAssignment struct {
	ID                   int32      `json:"ID"`
	AreaID               int32      `json:"AreaID"`
	MapID                int32      `json:"MapID"`
	OrderIndex           int32      `json:"OrderIndex"`
	Region               [6]float64 `json:"Region"`
	UiMapID              int32      `json:"UiMapID"`
	UiMin                [2]float64 `json:"UiMin"`
	UiMax                [2]float64 `json:"UiMax"`
	WMODoodadPlacementID int32      `json:"WMODoodadPlacementID"`
	WMOGroupID           int32      `json:"WMOGroupID"`
}

type wowdataUiMapXMapArt struct {
	ID         int32 `json:"ID"`
	PhaseID    int32 `json:"PhaseID"`
	UiMapArtID int32 `json:"UiMapArtID"`
	UiMapID    int32 `json:"UiMapID"`
}

type wowdataUiMapArt struct {
	ID              int32 `json:"ID"`
	UiMapArtStyleID int32 `json:"UiMapArtStyleID"`
}

type wowdataUiMapArtStyleLayer struct {
	ID                  int32   `json:"ID"`
	UiMapArtStyleID     int32   `json:"UiMapArtStyleID"`
	LayerIndex          int32   `json:"LayerIndex"`
	LayerWidth          int32   `json:"LayerWidth"`
	LayerHeight         int32   `json:"LayerHeight"`
	TileWidth           int32   `json:"TileWidth"`
	TileHeight          int32   `json:"TileHeight"`
	MinScale            float64 `json:"MinScale"`
	MaxScale            float64 `json:"MaxScale"`
	AdditionalZoomSteps int32   `json:"AdditionalZoomSteps"`
}

type wowdataUiMapArtTile struct {
	ID         int32 `json:"ID"`
	ColIndex   int32 `json:"ColIndex"`
	RowIndex   int32 `json:"RowIndex"`
	LayerIndex int32 `json:"LayerIndex"`
	FileDataID int32 `json:"FileDataID"`
	UiMapArtID int32 `json:"UiMapArtID"`
}

type wowdataWorldMapOverlay struct {
	ID            int32 `json:"ID"`
	UiMapArtID    int32 `json:"UiMapArtID"`
	OffsetX       int32 `json:"OffsetX"`
	OffsetY       int32 `json:"OffsetY"`
	TextureWidth  int32 `json:"TextureWidth"`
	TextureHeight int32 `json:"TextureHeight"`
}

type wowdataWorldMapOverlayTile struct {
	ID                int32 `json:"ID"`
	WorldMapOverlayID int32 `json:"WorldMapOverlayID"`
	LayerIndex        int32 `json:"LayerIndex"`
	RowIndex          int32 `json:"RowIndex"`
	ColIndex          int32 `json:"ColIndex"`
	FileDataID        int32 `json:"FileDataID"`
}

type wowdataMap struct {
	ID              int32  `json:"ID"`
	Name            string `json:"MapName_lang"`
	Directory       string `json:"Directory"`
	InstanceType    int32  `json:"InstanceType"`
	ExpansionID     int32  `json:"ExpansionID"`
	LoadingScreenID int32  `json:"LoadingScreenID"`
}

type wowdataFile struct {
	FileDataID int32  `json:"fileDataID"`
	FileName   string `json:"fileName"`
}

type wowdataStreamEnvelope struct {
	OK      bool   `json:"ok"`
	Command string `json:"command"`
	Data    struct {
		Row json.RawMessage `json:"row"`
	} `json:"data"`
}

type wowMapSource struct {
	Maps         []wowdataUiMap
	Assignments  []wowdataUiMapAssignment
	Links        []wowdataUiMapXMapArt
	Art          []wowdataUiMapArt
	Layers       []wowdataUiMapArtStyleLayer
	Tiles        []wowdataUiMapArtTile
	Overlays     []wowdataWorldMapOverlay
	OverlayTiles []wowdataWorldMapOverlayTile
	WorldMaps    []wowdataMap
	Files        []wowdataFile
}

type wowMapExtractOptions struct {
	WowdataBin       string
	OutDir           string
	Client           string
	Source           string
	Product          string
	Build            string
	Region           string
	Locale           string
	Cache            string
	ReuseManifestURL string
	Workers          int64
	MetadataOnly     bool
}

// ExtractWowdataMapsCmd exports WoW Forever UI map artwork and a manifest that
// preserves the DB2 world-to-UI coordinate assignments used by C_Map.
func ExtractWowdataMapsCmd() *serpent.Command {
	var opts wowMapExtractOptions
	var dbcPath, server string

	return &serpent.Command{
		Use:   "extract-wowdata-maps",
		Short: "Extract WoW Forever UI map tiles and coordinate metadata.",
		Options: serpent.OptionSet{
			DBCOption(&dbcPath),
			ServerOption(&server),
			{Name: "out", Description: "Output directory for manifest.original.json and map tiles.", Flag: "out", Value: serpent.StringOf(&opts.OutDir)},
			{Name: "wowdata", Description: "Wowdata executable. A pinned build is provisioned when omitted.", Flag: "wowdata", Env: "WOWDATA_BIN", Default: wowdataDefaultBinary, Value: serpent.StringOf(&opts.WowdataBin)},
			{Name: "source", Description: "Read CASC data from local client archives or Blizzard's CDN.", Flag: "source", Default: "remote", Value: serpent.StringOf(&opts.Source)},
			{Name: "product", Description: "CASC product to extract.", Flag: "product", Default: "wow_classic_beta", Value: serpent.StringOf(&opts.Product)},
			{Name: "build", Description: "WoW Forever build to extract; latest is resolved and pinned for the run.", Flag: "build", Default: "latest", Value: serpent.StringOf(&opts.Build)},
			{Name: "region", Description: "Blizzard region.", Flag: "region", Env: "WOW_REGION", Default: "us", Value: serpent.StringOf(&opts.Region)},
			{Name: "locale", Description: "Data locale.", Flag: "locale", Env: "WOW_LOCALE", Default: "enUS", Value: serpent.StringOf(&opts.Locale)},
			{Name: "cache", Description: "Optional wowdata cache directory.", Flag: "cache", Env: "WOWDATA_CACHE", Value: serpent.StringOf(&opts.Cache)},
			{Name: "reuse-manifest-url", Description: "Published manifest whose immutable tiles can be reused without downloading them again.", Flag: "reuse-manifest-url", Value: serpent.StringOf(&opts.ReuseManifestURL)},
			{Name: "workers", Description: "Concurrent wowdata tile export processes; cache preparation is coordinated between workers.", Flag: "workers", Default: "4", Value: serpent.Int64Of(&opts.Workers)},
			{Name: "metadata-only", Description: "Write manifest.original.json without downloading map tiles.", Flag: "metadata-only", Value: serpent.BoolOf(&opts.MetadataOnly)},
		},
		Handler: func(inv *serpent.Invocation) error {
			if opts.OutDir == "" {
				return fmt.Errorf("--out is required")
			}
			if opts.Build == "" {
				return fmt.Errorf("--build is required")
			}
			if opts.Workers < 1 || opts.Workers > 32 {
				return fmt.Errorf("--workers must be between 1 and 32")
			}
			if err := validateWowdataExtractionSource(opts.Source); err != nil {
				return err
			}
			if opts.Source == "local" {
				client, err := ResolveDBCPath(dbcPath, server)
				if err != nil {
					return err
				}
				opts.Client = client
			}
			resolvedWowdata, err := resolveWowdataBinary(inv, opts.WowdataBin)
			if err != nil {
				return err
			}
			opts.WowdataBin = resolvedWowdata
			return extractWowdataMaps(inv.Context(), inv.Stdout, inv.Stderr, opts)
		},
	}
}

func extractWowdataMaps(ctx context.Context, stdout, stderr io.Writer, opts wowMapExtractOptions) error {
	resolvedBuild, err := resolveWowdataBuild(ctx, stderr, opts)
	if err != nil {
		return err
	}
	if opts.Build != resolvedBuild {
		_, _ = fmt.Fprintf(stdout, "Resolved build %s to %s\n", opts.Build, resolvedBuild)
	}
	opts.Build = resolvedBuild

	var source wowMapSource
	if err := readWowMapTable(ctx, stdout, stderr, opts, "UiMap", &source.Maps); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "UiMapAssignment", &source.Assignments); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "UiMapXMapArt", &source.Links); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "UiMapArt", &source.Art); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "UiMapArtStyleLayer", &source.Layers); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "UiMapArtTile", &source.Tiles); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "WorldMapOverlay", &source.Overlays); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "WorldMapOverlayTile", &source.OverlayTiles); err != nil {
		return err
	}
	if err := readWowMapTable(ctx, stdout, stderr, opts, "Map", &source.WorldMaps); err != nil {
		return err
	}
	if err := readWowMapFiles(ctx, stdout, stderr, opts, source.WorldMaps, &source.Files); err != nil {
		return err
	}

	manifest, fileDataIDs, err := buildWowMapManifest(source, wowMapTarget{
		Product: opts.Product,
		Build:   opts.Build,
		Region:  opts.Region,
		Locale:  opts.Locale,
	})
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Join(opts.OutDir, "original"), 0o755); err != nil {
		return fmt.Errorf("create map output directory: %w", err)
	}
	if !opts.MetadataOnly {
		reusable := make(map[int32]struct{})
		if opts.ReuseManifestURL != "" {
			reusable, err = readReusableWowMapTileIDs(ctx, opts.ReuseManifestURL, manifest.Target)
			if err != nil {
				_, _ = fmt.Fprintf(stderr, "Warning: cannot reuse published map tiles: %v\n", err)
				reusable = make(map[int32]struct{})
			} else {
				_, _ = fmt.Fprintf(stdout, "Found %d reusable published map tiles\n", len(reusable))
			}
		}
		var exportIDs []int32
		reused := 0
		for _, fileDataID := range fileDataIDs {
			output := filepath.Join(opts.OutDir, "original", fmt.Sprintf("%d.webp", fileDataID))
			if info, statErr := os.Stat(output); statErr == nil && info.Size() > 0 {
				continue
			}
			if _, ok := reusable[fileDataID]; ok {
				reused++
				continue
			}
			exportIDs = append(exportIDs, fileDataID)
		}
		if reused > 0 {
			_, _ = fmt.Fprintf(stdout, "Reused %d published map tiles\n", reused)
		}
		unavailable, err := exportWowdataTextures(ctx, stdout, stderr, opts, exportIDs, wowMapInstanceFloorTilesByFileDataID(manifest))
		if err != nil {
			return err
		}
		skippedFloors, err := pruneUnavailableWowMapTiles(&manifest, unavailable)
		if err != nil {
			return err
		}
		for _, floor := range skippedFloors {
			_, _ = fmt.Fprintf(stdout, "Skipped unavailable instance map floor %s\n", floor)
		}
		fileDataIDs = wowMapManifestFileDataIDs(manifest)
	}
	if err := writeWowMapManifest(filepath.Join(opts.OutDir, "manifest.original.json"), manifest); err != nil {
		return err
	}
	_, _ = fmt.Fprintf(stdout, "Wrote %d maps and %d instances referencing %d unique tiles to %s\n", len(manifest.Maps), len(manifest.Instances), len(fileDataIDs), opts.OutDir)
	return nil
}

func resolveWowdataBuild(ctx context.Context, stderr io.Writer, opts wowMapExtractOptions) (string, error) {
	args := append([]string{"casc", "info"}, wowdataTargetArgs(opts)...)
	cmd := exec.CommandContext(ctx, opts.WowdataBin, args...)
	cmd.Stderr = stderr
	output, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("resolve wowdata build %q: %w", opts.Build, err)
	}
	var response struct {
		OK   bool `json:"ok"`
		Data struct {
			BuildName string `json:"buildName"`
		} `json:"data"`
	}
	if err := json.Unmarshal(output, &response); err != nil {
		return "", fmt.Errorf("decode wowdata build information: %w", err)
	}
	if !response.OK || response.Data.BuildName == "" {
		return "", fmt.Errorf("wowdata did not resolve build %q", opts.Build)
	}
	return response.Data.BuildName, nil
}

func wowdataTargetArgs(opts wowMapExtractOptions) []string {
	args := []string{
		"--source", opts.Source,
		"--region", opts.Region,
		"--product", opts.Product,
		"--build", opts.Build,
		"--locale", opts.Locale,
	}
	if opts.Source == "local" {
		args = append(args, "--path", opts.Client)
	}
	if opts.Cache != "" {
		args = append(args, "--cache", opts.Cache)
	}
	return args
}

func readWowMapTable[T any](ctx context.Context, stdout, stderr io.Writer, opts wowMapExtractOptions, table string, rows *[]T) error {
	if _, err := fmt.Fprintf(stdout, "Reading %s...\n", table); err != nil {
		return err
	}
	args := append([]string{"db2", "stream", table}, wowdataTargetArgs(opts)...)
	cmd := exec.CommandContext(ctx, opts.WowdataBin, args...)
	pipe, err := cmd.StdoutPipe()
	if err != nil {
		return fmt.Errorf("read wowdata %s output: %w", table, err)
	}
	cmd.Stderr = stderr
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("start wowdata %s stream: %w", table, err)
	}

	scanner := bufio.NewScanner(pipe)
	scanner.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for scanner.Scan() {
		var envelope wowdataStreamEnvelope
		if err := json.Unmarshal(scanner.Bytes(), &envelope); err != nil {
			_ = cmd.Wait()
			return fmt.Errorf("decode wowdata %s envelope: %w", table, err)
		}
		if !envelope.OK || len(envelope.Data.Row) == 0 {
			_ = cmd.Wait()
			return fmt.Errorf("wowdata %s returned an unsuccessful row", table)
		}
		var row T
		if err := json.Unmarshal(envelope.Data.Row, &row); err != nil {
			_ = cmd.Wait()
			return fmt.Errorf("decode wowdata %s row: %w", table, err)
		}
		*rows = append(*rows, row)
	}
	if err := scanner.Err(); err != nil {
		_ = cmd.Wait()
		return fmt.Errorf("scan wowdata %s output: %w", table, err)
	}
	if err := cmd.Wait(); err != nil {
		return fmt.Errorf("stream wowdata %s: %w", table, err)
	}
	return nil
}

func readWowMapFiles(
	ctx context.Context,
	stdout, stderr io.Writer,
	opts wowMapExtractOptions,
	maps []wowdataMap,
	files *[]wowdataFile,
) error {
	if _, err := fmt.Fprintln(stdout, "Reading instance map artwork..."); err != nil {
		return err
	}
	queries := []string{"interface/worldmap/"}
	for _, mapRow := range maps {
		if _, ok := minimapInstanceMapIDs[mapRow.ID]; ok {
			queries = append(queries, fmt.Sprintf("world/minimaps/%s/", mapRow.Directory))
		}
	}
	for _, query := range queries {
		found, err := searchWowMapFiles(ctx, stderr, opts, query)
		if err != nil {
			return err
		}
		*files = append(*files, found...)
	}
	return nil
}

func searchWowMapFiles(ctx context.Context, stderr io.Writer, opts wowMapExtractOptions, query string) ([]wowdataFile, error) {
	args := []string{"file", "search", "--query", query, "--limit", "100000"}
	args = append(args, wowdataTargetArgs(opts)...)
	cmd := exec.CommandContext(ctx, opts.WowdataBin, args...)
	cmd.Stderr = stderr
	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("search wowdata map files for %q: %w", query, err)
	}
	var response struct {
		OK   bool `json:"ok"`
		Data struct {
			Files []wowdataFile `json:"files"`
		} `json:"data"`
	}
	if err := json.Unmarshal(output, &response); err != nil {
		return nil, fmt.Errorf("decode wowdata map files for %q: %w", query, err)
	}
	if !response.OK {
		return nil, fmt.Errorf("wowdata map file search for %q failed", query)
	}
	return response.Data.Files, nil
}

type wowdataPrepareGate struct {
	token chan struct{}
}

func newWowdataPrepareGate() *wowdataPrepareGate {
	gate := &wowdataPrepareGate{token: make(chan struct{}, 1)}
	gate.token <- struct{}{}
	return gate
}

func (gate *wowdataPrepareGate) acquire(ctx context.Context) (func(), error) {
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-gate.token:
	}
	var once sync.Once
	return func() {
		once.Do(func() { gate.token <- struct{}{} })
	}, nil
}

type wowdataPrepareWriter struct {
	destination io.Writer
	onReady     func()
	pending     []byte
}

func (writer *wowdataPrepareWriter) Write(data []byte) (int, error) {
	n, err := writer.destination.Write(data)
	writer.pending = append(writer.pending, data[:n]...)
	for {
		newline := bytes.IndexByte(writer.pending, '\n')
		if newline < 0 {
			break
		}
		writer.observeLine(writer.pending[:newline])
		writer.pending = writer.pending[newline+1:]
	}
	return n, err
}

func (writer *wowdataPrepareWriter) Flush() {
	if len(writer.pending) > 0 {
		writer.observeLine(writer.pending)
		writer.pending = nil
	}
}

func (writer *wowdataPrepareWriter) observeLine(line []byte) {
	if string(bytes.TrimSpace(line)) == "prepare status=ready" {
		writer.onReady()
	}
}

func runWowdataWithPrepareGate(ctx context.Context, cmd *exec.Cmd, stderr io.Writer, gate *wowdataPrepareGate) error {
	release, err := gate.acquire(ctx)
	if err != nil {
		return err
	}
	writer := &wowdataPrepareWriter{destination: stderr, onReady: release}
	cmd.Stderr = writer
	err = cmd.Run()
	writer.Flush()
	release()
	return err
}

func exportWowdataTextures(
	ctx context.Context,
	stdout, stderr io.Writer,
	opts wowMapExtractOptions,
	fileDataIDs []int32,
	instanceFloorTiles map[int32][]int32,
) (map[int32]struct{}, error) {
	unavailable := make(map[int32]struct{})
	if len(fileDataIDs) == 0 {
		return unavailable, nil
	}

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	jobs := make(chan int32)
	var workers sync.WaitGroup
	var stateMu sync.Mutex
	var outputMu sync.Mutex
	var firstErr error
	completed := 0
	prepareGate := newWowdataPrepareGate()

	worker := func() {
		defer workers.Done()
		for fileDataID := range jobs {
			stateMu.Lock()
			_, skip := unavailable[fileDataID]
			failed := firstErr != nil
			stateMu.Unlock()
			if skip || failed {
				continue
			}

			output := filepath.Join(opts.OutDir, "original", fmt.Sprintf("%d.webp", fileDataID))
			var commandStderr bytes.Buffer
			err := exportWowdataTextureWithRetries(ctx, &commandStderr, opts, fileDataID, output, wowdataTextureExportRetryDelays, prepareGate)
			if commandStderr.Len() > 0 {
				outputMu.Lock()
				_, _ = stderr.Write(commandStderr.Bytes())
				outputMu.Unlock()
			}

			stateMu.Lock()
			switch {
			case err == nil:
				completed++
				if completed%100 == 0 || completed == len(fileDataIDs) {
					outputMu.Lock()
					_, _ = fmt.Fprintf(stdout, "Exported %d/%d new map tiles\n", completed, len(fileDataIDs))
					outputMu.Unlock()
				}
			case errors.Is(err, errWowdataFileUnavailable):
				unavailable[fileDataID] = struct{}{}
				for _, floorTileID := range instanceFloorTiles[fileDataID] {
					unavailable[floorTileID] = struct{}{}
				}
			case firstErr == nil:
				firstErr = err
				cancel()
			}
			stateMu.Unlock()
		}
	}

	for range int(opts.Workers) {
		workers.Add(1)
		go worker()
	}
feed:
	for _, fileDataID := range fileDataIDs {
		select {
		case jobs <- fileDataID:
		case <-ctx.Done():
			break feed
		}
	}
	close(jobs)
	workers.Wait()
	if firstErr != nil {
		return nil, firstErr
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return unavailable, nil
}

var errWowdataFileUnavailable = errors.New("wowdata file unavailable for locale")

var wowdataTextureExportRetryDelays = []time.Duration{time.Second, 2 * time.Second}

type wowdataErrorResponse struct {
	Error struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

func exportWowdataTexture(ctx context.Context, stderr io.Writer, opts wowMapExtractOptions, fileDataID int32, output string) error {
	return exportWowdataTextureWithRetries(ctx, stderr, opts, fileDataID, output, wowdataTextureExportRetryDelays, newWowdataPrepareGate())
}

func exportWowdataTextureWithRetries(
	ctx context.Context,
	stderr io.Writer,
	opts wowMapExtractOptions,
	fileDataID int32,
	output string,
	retryDelays []time.Duration,
	prepareGate *wowdataPrepareGate,
) error {
	tmp := output + ".tmp"
	args := []string{"icon", "export", "--file-data-id", fmt.Sprint(fileDataID), "--format", "webp", "--output", tmp}
	args = append(args, wowdataTargetArgs(opts)...)
	for attempt := 0; attempt <= len(retryDelays); attempt++ {
		_ = os.Remove(tmp)
		cmd := exec.CommandContext(ctx, opts.WowdataBin, args...)
		var stdout bytes.Buffer
		cmd.Stdout = &stdout
		err := runWowdataWithPrepareGate(ctx, cmd, stderr, prepareGate)
		if err == nil {
			if err := os.Rename(tmp, output); err != nil {
				_ = os.Remove(tmp)
				return fmt.Errorf("install texture FileDataID %d: %w", fileDataID, err)
			}
			return nil
		}
		_ = os.Remove(tmp)
		if ctx.Err() != nil {
			return fmt.Errorf("export texture FileDataID %d: %w", fileDataID, ctx.Err())
		}

		var response wowdataErrorResponse
		_ = json.Unmarshal(stdout.Bytes(), &response)
		if response.Error.Code == "not_found" {
			return fmt.Errorf("%w: FileDataID %d: %s", errWowdataFileUnavailable, fileDataID, response.Error.Message)
		}
		if stdout.Len() > 0 {
			_, _ = stderr.Write(stdout.Bytes())
		}
		if response.Error.Code != "cache_lock_failed" || attempt == len(retryDelays) {
			return fmt.Errorf("export texture FileDataID %d: %w", fileDataID, err)
		}
		_, _ = fmt.Fprintf(stderr, "retrying texture FileDataID %d after cache lock failure (%d/%d)\n", fileDataID, attempt+1, len(retryDelays))
		timer := time.NewTimer(retryDelays[attempt])
		select {
		case <-ctx.Done():
			timer.Stop()
			return fmt.Errorf("export texture FileDataID %d: %w", fileDataID, ctx.Err())
		case <-timer.C:
		}
	}
	return fmt.Errorf("export texture FileDataID %d: retries exhausted", fileDataID)
}

func buildWowMapManifest(source wowMapSource, target wowMapTarget) (wowMapManifest, []int32, error) {
	assignmentsByMap := make(map[int32][]wowMapAssignment)
	for _, assignment := range source.Assignments {
		assignmentsByMap[assignment.UiMapID] = append(assignmentsByMap[assignment.UiMapID], wowMapAssignment{
			ID: assignment.ID, MapID: assignment.MapID, AreaID: assignment.AreaID, OrderIndex: assignment.OrderIndex,
			Region: assignment.Region, UiMin: assignment.UiMin, UiMax: assignment.UiMax,
			WMODoodadPlacementID: assignment.WMODoodadPlacementID, WMOGroupID: assignment.WMOGroupID,
		})
	}
	for id := range assignmentsByMap {
		sort.Slice(assignmentsByMap[id], func(i, j int) bool { return assignmentsByMap[id][i].ID < assignmentsByMap[id][j].ID })
	}

	artByID := make(map[int32]wowdataUiMapArt, len(source.Art))
	for _, art := range source.Art {
		artByID[art.ID] = art
	}
	layersByStyle := make(map[int32][]wowdataUiMapArtStyleLayer)
	for _, layer := range source.Layers {
		layersByStyle[layer.UiMapArtStyleID] = append(layersByStyle[layer.UiMapArtStyleID], layer)
	}
	tilesByArtAndLayer := make(map[[2]int32][]wowMapTile)
	for _, tile := range source.Tiles {
		key := [2]int32{tile.UiMapArtID, tile.LayerIndex}
		tilesByArtAndLayer[key] = append(tilesByArtAndLayer[key], wowMapTile{
			Row: tile.RowIndex, Column: tile.ColIndex, FileDataID: tile.FileDataID,
			Path: fmt.Sprintf("original/%d.webp", tile.FileDataID),
		})
	}
	for key := range tilesByArtAndLayer {
		sort.Slice(tilesByArtAndLayer[key], func(i, j int) bool {
			left, right := tilesByArtAndLayer[key][i], tilesByArtAndLayer[key][j]
			if left.Row != right.Row {
				return left.Row < right.Row
			}
			if left.Column != right.Column {
				return left.Column < right.Column
			}
			return left.FileDataID < right.FileDataID
		})
	}
	overlayTilesByID := make(map[int32][]wowMapTile)
	for _, tile := range source.OverlayTiles {
		if tile.LayerIndex != 0 {
			continue
		}
		overlayTilesByID[tile.WorldMapOverlayID] = append(overlayTilesByID[tile.WorldMapOverlayID], wowMapTile{
			Row: tile.RowIndex, Column: tile.ColIndex, FileDataID: tile.FileDataID,
			Path: fmt.Sprintf("original/%d.webp", tile.FileDataID),
		})
	}
	for id := range overlayTilesByID {
		sort.Slice(overlayTilesByID[id], func(i, j int) bool {
			left, right := overlayTilesByID[id][i], overlayTilesByID[id][j]
			if left.Row != right.Row {
				return left.Row < right.Row
			}
			if left.Column != right.Column {
				return left.Column < right.Column
			}
			return left.FileDataID < right.FileDataID
		})
	}
	overlaysByArt := make(map[int32][]wowMapArtOverlay)
	for _, overlay := range source.Overlays {
		tiles := overlayTilesByID[overlay.ID]
		if len(tiles) == 0 {
			continue
		}
		overlaysByArt[overlay.UiMapArtID] = append(overlaysByArt[overlay.UiMapArtID], wowMapArtOverlay{
			ID: overlay.ID, OffsetX: overlay.OffsetX, OffsetY: overlay.OffsetY,
			TextureWidth: overlay.TextureWidth, TextureHeight: overlay.TextureHeight, Tiles: tiles,
		})
	}
	for artID := range overlaysByArt {
		sort.Slice(overlaysByArt[artID], func(i, j int) bool { return overlaysByArt[artID][i].ID < overlaysByArt[artID][j].ID })
	}

	linksByMap := make(map[int32][]wowdataUiMapXMapArt)
	for _, link := range source.Links {
		linksByMap[link.UiMapID] = append(linksByMap[link.UiMapID], link)
	}
	manifest := wowMapManifest{Format: wowMapManifestFormat, Target: target}
	for _, mapRow := range source.Maps {
		record := wowMapRecord{
			ID: mapRow.ID, Name: mapRow.Name, ParentID: mapRow.ParentUiMapID,
			Type: mapRow.Type, Flags: mapRow.Flags, Assignments: assignmentsByMap[mapRow.ID],
		}
		for _, link := range linksByMap[mapRow.ID] {
			art, ok := artByID[link.UiMapArtID]
			if !ok {
				return wowMapManifest{}, nil, fmt.Errorf("UiMap %d references missing UiMapArt %d", mapRow.ID, link.UiMapArtID)
			}
			association := wowMapArtAssociation{
				PhaseID: link.PhaseID, ArtID: art.ID, StyleID: art.UiMapArtStyleID,
				Overlays: overlaysByArt[art.ID],
			}
			layers := append([]wowdataUiMapArtStyleLayer(nil), layersByStyle[art.UiMapArtStyleID]...)
			sort.Slice(layers, func(i, j int) bool { return layers[i].LayerIndex < layers[j].LayerIndex })
			for _, layer := range layers {
				tiles := tilesByArtAndLayer[[2]int32{art.ID, layer.LayerIndex}]
				association.Layers = append(association.Layers, wowMapArtLayer{
					Index: layer.LayerIndex, Width: layer.LayerWidth, Height: layer.LayerHeight,
					TileWidth: layer.TileWidth, TileHeight: layer.TileHeight,
					MinScale: layer.MinScale, MaxScale: layer.MaxScale,
					AdditionalZoomSteps: layer.AdditionalZoomSteps,
					Tiles:               tiles,
				})
			}
			record.Art = append(record.Art, association)
		}
		sort.Slice(record.Art, func(i, j int) bool {
			if record.Art[i].PhaseID != record.Art[j].PhaseID {
				return record.Art[i].PhaseID < record.Art[j].PhaseID
			}
			return record.Art[i].ArtID < record.Art[j].ArtID
		})
		manifest.Maps = append(manifest.Maps, record)
	}
	sort.Slice(manifest.Maps, func(i, j int) bool { return manifest.Maps[i].ID < manifest.Maps[j].ID })
	manifest.Instances = buildWowMapInstances(source.WorldMaps, source.Files)
	return manifest, wowMapManifestFileDataIDs(manifest), nil
}

func wowMapManifestFileDataIDs(manifest wowMapManifest) []int32 {
	fileDataIDSet := make(map[int32]struct{})
	for _, mapRecord := range manifest.Maps {
		for _, art := range mapRecord.Art {
			for _, layer := range art.Layers {
				for _, tile := range layer.Tiles {
					fileDataIDSet[tile.FileDataID] = struct{}{}
				}
			}
			for _, overlay := range art.Overlays {
				for _, tile := range overlay.Tiles {
					fileDataIDSet[tile.FileDataID] = struct{}{}
				}
			}
		}
	}
	for _, instance := range manifest.Instances {
		for _, floor := range instance.Floors {
			for _, tile := range floor.Tiles {
				fileDataIDSet[tile.FileDataID] = struct{}{}
			}
		}
	}
	fileDataIDs := make([]int32, 0, len(fileDataIDSet))
	for id := range fileDataIDSet {
		fileDataIDs = append(fileDataIDs, id)
	}
	sort.Slice(fileDataIDs, func(i, j int) bool { return fileDataIDs[i] < fileDataIDs[j] })
	return fileDataIDs
}

func readReusableWowMapTileIDs(ctx context.Context, manifestURL string, target wowMapTarget) (map[int32]struct{}, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, manifestURL, nil)
	if err != nil {
		return nil, fmt.Errorf("create reusable map manifest request: %w", err)
	}
	resp, err := (&http.Client{Timeout: 15 * time.Second}).Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch reusable map manifest: %w", err)
	}
	defer func() {
		_ = resp.Body.Close()
	}()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("fetch reusable map manifest: %s", resp.Status)
	}

	var manifest wowMapManifest
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64<<20)).Decode(&manifest); err != nil {
		return nil, fmt.Errorf("decode reusable map manifest: %w", err)
	}
	if manifest.Format != wowMapManifestFormat {
		return nil, fmt.Errorf("reuse manifest format %q is not %q", manifest.Format, wowMapManifestFormat)
	}
	if manifest.Target != target {
		return nil, fmt.Errorf("reuse manifest target %s/%s/%s/%s does not match %s/%s/%s/%s",
			manifest.Target.Product, manifest.Target.Build, manifest.Target.Region, manifest.Target.Locale,
			target.Product, target.Build, target.Region, target.Locale)
	}

	ids := make(map[int32]struct{})
	for _, id := range wowMapManifestFileDataIDs(manifest) {
		ids[id] = struct{}{}
	}
	return ids, nil
}

func wowMapInstanceFloorTilesByFileDataID(manifest wowMapManifest) map[int32][]int32 {
	floorsByFileDataID := make(map[int32][]int32)
	for _, instance := range manifest.Instances {
		for _, floor := range instance.Floors {
			ids := make([]int32, 0, len(floor.Tiles))
			for _, tile := range floor.Tiles {
				ids = append(ids, tile.FileDataID)
			}
			for _, id := range ids {
				floorsByFileDataID[id] = ids
			}
		}
	}
	return floorsByFileDataID
}

func pruneUnavailableWowMapTiles(manifest *wowMapManifest, unavailable map[int32]struct{}) ([]string, error) {
	if len(unavailable) == 0 {
		return nil, nil
	}
	for _, mapRecord := range manifest.Maps {
		for _, art := range mapRecord.Art {
			for _, layer := range art.Layers {
				for _, tile := range layer.Tiles {
					if _, missing := unavailable[tile.FileDataID]; missing {
						return nil, fmt.Errorf("UI map %d art %d references unavailable FileDataID %d", mapRecord.ID, art.ArtID, tile.FileDataID)
					}
				}
			}
			for _, overlay := range art.Overlays {
				for _, tile := range overlay.Tiles {
					if _, missing := unavailable[tile.FileDataID]; missing {
						return nil, fmt.Errorf("UI map %d overlay %d references unavailable FileDataID %d", mapRecord.ID, overlay.ID, tile.FileDataID)
					}
				}
			}
		}
	}

	var skipped []string
	instances := manifest.Instances[:0]
	for _, instance := range manifest.Instances {
		floors := instance.Floors[:0]
		for _, floor := range instance.Floors {
			missing := false
			for _, tile := range floor.Tiles {
				if _, unavailable := unavailable[tile.FileDataID]; unavailable {
					missing = true
					break
				}
			}
			if missing {
				skipped = append(skipped, fmt.Sprintf("%q floor %d", instance.Name, floor.Floor))
				continue
			}
			floors = append(floors, floor)
		}
		instance.Floors = floors
		if len(instance.Floors) > 0 {
			instances = append(instances, instance)
		}
	}
	manifest.Instances = instances
	return skipped, nil
}

var nonAlphaNumeric = regexp.MustCompile(`[^a-z0-9]+`)
var trailingNumber = regexp.MustCompile(`([0-9]+)$`)

var instanceMapAliases = map[int32][]string{
	109: {"thetempleofatalhakkar"},
}

// These instances ship navigable minimap tiles but no legacy
// interface/worldmap floor artwork.
var minimapInstanceMapIDs = map[int32]struct{}{
	2998: {}, // Excavation Site: Wetlands
}

type wowMapInstanceAsset struct {
	Directory string
	Floors    map[int32]map[int32]wowMapTile
}

type wowMapMinimapAsset struct {
	Directory string
	Tiles     map[[2]int32]wowMapTile
}

func buildWowMapInstances(maps []wowdataMap, files []wowdataFile) []wowMapInstance {
	assets := make(map[string]*wowMapInstanceAsset)
	minimapAssets := make(map[string]*wowMapMinimapAsset)
	for _, file := range files {
		directory, floor, tileIndex, ok := parseWowMapInstanceTile(file.FileName)
		if ok {
			key := normalizeWowMapName(directory)
			asset := assets[key]
			if asset == nil {
				asset = &wowMapInstanceAsset{Directory: directory, Floors: make(map[int32]map[int32]wowMapTile)}
				assets[key] = asset
			}
			if asset.Floors[floor] == nil {
				asset.Floors[floor] = make(map[int32]wowMapTile)
			}
			asset.Floors[floor][tileIndex] = wowMapTile{
				Row: (tileIndex - 1) / 4, Column: (tileIndex - 1) % 4,
				FileDataID: file.FileDataID, Path: fmt.Sprintf("original/%d.webp", file.FileDataID),
			}
			continue
		}

		directory, column, row, ok := parseWowMinimapTile(file.FileName)
		if !ok {
			continue
		}
		key := normalizeWowMapName(directory)
		asset := minimapAssets[key]
		if asset == nil {
			asset = &wowMapMinimapAsset{Directory: directory, Tiles: make(map[[2]int32]wowMapTile)}
			minimapAssets[key] = asset
		}
		asset.Tiles[[2]int32{column, row}] = wowMapTile{
			FileDataID: file.FileDataID, Path: fmt.Sprintf("original/%d.webp", file.FileDataID),
		}
	}

	sortedMaps := append([]wowdataMap(nil), maps...)
	sort.Slice(sortedMaps, func(i, j int) bool { return sortedMaps[i].ID < sortedMaps[j].ID })
	claimedAssets := make(map[string]struct{})
	claimedMinimapAssets := make(map[string]struct{})
	instances := make([]wowMapInstance, 0)
	for _, mapRow := range sortedMaps {
		if mapRow.ExpansionID != 0 || (mapRow.InstanceType != 1 && mapRow.InstanceType != 2) {
			continue
		}
		candidates := append([]string(nil), instanceMapAliases[mapRow.ID]...)
		candidates = append(candidates, normalizeWowMapName(mapRow.Name), normalizeWowMapName(mapRow.Directory))
		var asset *wowMapInstanceAsset
		var assetKey string
		for _, candidate := range candidates {
			candidate = normalizeWowMapName(candidate)
			if candidate == "" {
				continue
			}
			if _, claimed := claimedAssets[candidate]; claimed {
				continue
			}
			if assets[candidate] != nil {
				asset, assetKey = assets[candidate], candidate
				break
			}
		}
		if asset == nil {
			var minimapAsset *wowMapMinimapAsset
			var minimapAssetKey string
			for _, candidate := range candidates {
				candidate = normalizeWowMapName(candidate)
				if candidate == "" {
					continue
				}
				if _, claimed := claimedMinimapAssets[candidate]; claimed {
					continue
				}
				if minimapAssets[candidate] != nil {
					minimapAsset, minimapAssetKey = minimapAssets[candidate], candidate
					break
				}
			}
			floor, ok := buildWowMinimapFloor(minimapAsset)
			if !ok {
				continue
			}
			claimedMinimapAssets[minimapAssetKey] = struct{}{}
			instances = append(instances, wowMapInstance{
				MapID: mapRow.ID, Name: mapRow.Name, InstanceType: mapRow.InstanceType,
				Directory: minimapAsset.Directory, Floors: []wowMapInstanceFloor{floor},
			})
			continue
		}

		instance := wowMapInstance{
			MapID: mapRow.ID, Name: mapRow.Name, InstanceType: mapRow.InstanceType, Directory: asset.Directory,
		}
		floorNumbers := make([]int32, 0, len(asset.Floors))
		for floor := range asset.Floors {
			floorNumbers = append(floorNumbers, floor)
		}
		sort.Slice(floorNumbers, func(i, j int) bool { return floorNumbers[i] < floorNumbers[j] })
		for _, floorNumber := range floorNumbers {
			tilesByIndex := asset.Floors[floorNumber]
			if len(tilesByIndex) != 12 {
				continue
			}
			floor := wowMapInstanceFloor{
				Floor: floorNumber, Width: 1002, Height: 668, TileWidth: 256, TileHeight: 256,
				Bounds: classicDungeonFloorBounds(mapRow.ID, floorNumber),
			}
			for tileIndex := int32(1); tileIndex <= 12; tileIndex++ {
				tile, ok := tilesByIndex[tileIndex]
				if !ok {
					floor.Tiles = nil
					break
				}
				floor.Tiles = append(floor.Tiles, tile)
			}
			if len(floor.Tiles) == 12 {
				instance.Floors = append(instance.Floors, floor)
			}
		}
		if len(instance.Floors) == 0 {
			continue
		}
		claimedAssets[assetKey] = struct{}{}
		instances = append(instances, instance)
	}
	sort.Slice(instances, func(i, j int) bool {
		if instances[i].Name != instances[j].Name {
			return instances[i].Name < instances[j].Name
		}
		return instances[i].MapID < instances[j].MapID
	})
	return instances
}

const wowMapWorldTileSize = 1600.0 / 3.0

func buildWowMinimapFloor(asset *wowMapMinimapAsset) (wowMapInstanceFloor, bool) {
	if asset == nil || len(asset.Tiles) == 0 {
		return wowMapInstanceFloor{}, false
	}

	var minColumn, maxColumn, minRow, maxRow int32
	initialized := false
	for coordinate := range asset.Tiles {
		column, row := coordinate[0], coordinate[1]
		if !initialized {
			minColumn, maxColumn, minRow, maxRow = column, column, row, row
			initialized = true
			continue
		}
		minColumn = min(minColumn, column)
		maxColumn = max(maxColumn, column)
		minRow = min(minRow, row)
		maxRow = max(maxRow, row)
	}

	floor := wowMapInstanceFloor{
		Floor: 1, Width: (maxColumn - minColumn + 1) * 256,
		Height: (maxRow - minRow + 1) * 256, TileWidth: 256, TileHeight: 256,
		Bounds: &wowMapFloorBounds{
			MinX: float64(32-(maxColumn+1)) * wowMapWorldTileSize,
			MaxX: float64(32-minColumn) * wowMapWorldTileSize,
			MinY: float64(32-(maxRow+1)) * wowMapWorldTileSize,
			MaxY: float64(32-minRow) * wowMapWorldTileSize,
		},
	}
	for coordinate, tile := range asset.Tiles {
		tile.Column = coordinate[0] - minColumn
		tile.Row = coordinate[1] - minRow
		floor.Tiles = append(floor.Tiles, tile)
	}
	sort.Slice(floor.Tiles, func(i, j int) bool {
		if floor.Tiles[i].Row != floor.Tiles[j].Row {
			return floor.Tiles[i].Row < floor.Tiles[j].Row
		}
		if floor.Tiles[i].Column != floor.Tiles[j].Column {
			return floor.Tiles[i].Column < floor.Tiles[j].Column
		}
		return floor.Tiles[i].FileDataID < floor.Tiles[j].FileDataID
	})
	return floor, true
}

// classicDungeonMapBounds comes from 3.3.5-compatible DungeonMap.dbc records
// paired with the classic 4x3 instance-floor artwork. WoW Forever ships the
// artwork but not the retired DungeonMap table, so retain compatible scale and
// orientation data for floors present in that table. Wailing Caverns uses the
// corrected bounds distributed with the artwork backport rather than the stale
// stock 3.3.5 row. Its flattened artwork still needs encounter calibration in
// the frontend because no single affine transform fits every cavern region.
var classicDungeonMapBounds = map[[2]int32]wowMapFloorBounds{
	{43, 1}:  {MinX: -375.946014, MaxX: 560.528992, MinY: -410.145996, MaxY: 214.169998},
	{533, 1}: {MinX: -3734.100098, MaxX: -2640.270020, MinY: 2886.610107, MaxY: 3615.830078},
	{533, 2}: {MinX: -4234.100098, MaxX: -3140.270020, MinY: 2886.610107, MaxY: 3615.830078},
	{533, 3}: {MinX: -3787, MaxX: -2587, MinY: 2336, MaxY: 3136},
	{533, 4}: {MinX: -4287.350098, MaxX: -3087.020020, MinY: 2336.610107, MaxY: 3136.830078},
	{533, 5}: {MinX: -4400.089844, MaxX: -2330.280029, MinY: 2311.340088, MaxY: 3691.219971},
	{533, 6}: {MinX: -5522.290039, MaxX: -4866.350098, MinY: 3379.25, MaxY: 3816.540039},
	// Stock 3.3.5 DungeonMap row 37. Some client tables omit Ulduar's
	// outdoor first floor while retaining floors 2-5.
	{603, 1}: {MinX: -1704.1666259765625, MaxX: 1583.3333740234375, MinY: -1022.9166259765625, MaxY: 1168.75},
	// Stock 3.3.5 DungeonMap row 52. The local Warmane DBC's vector fields
	// decode as degenerate, so retain its scalar calibration as a fallback.
	{608, 1}: {MinX: 665.346985, MaxX: 921.575989, MinY: 1813.349976, MaxY: 1984.170044},
}

func classicDungeonFloorBounds(mapID, floor int32) *wowMapFloorBounds {
	bounds, ok := classicDungeonMapBounds[[2]int32{mapID, floor}]
	if !ok {
		return nil
	}
	return &bounds
}

var legacySingleFloorInstanceDirectories = map[string]struct{}{
	"ruinsofahnqiraj": {},
	"zulfarrak":       {},
	"zulgurub":        {},
}

func parseWowMapInstanceTile(fileName string) (directory string, floor, tileIndex int32, ok bool) {
	const prefix = "interface/worldmap/"
	fileName = strings.ToLower(fileName)
	if !strings.HasPrefix(fileName, prefix) || !strings.HasSuffix(fileName, ".blp") {
		return "", 0, 0, false
	}
	parts := strings.Split(strings.TrimSuffix(strings.TrimPrefix(fileName, prefix), ".blp"), "/")
	if len(parts) != 2 {
		return "", 0, 0, false
	}
	directory, base := parts[0], parts[1]
	if underscore := strings.LastIndexByte(base, '_'); underscore >= 0 {
		floorValue, floorOK := parseTrailingWowMapNumber(base[:underscore])
		tileValue, tileOK := parseWowMapNumber(base[underscore+1:])
		if !floorOK || !tileOK || tileValue < 1 || tileValue > 12 {
			return "", 0, 0, false
		}
		return directory, floorValue, tileValue, true
	}
	if _, allowed := legacySingleFloorInstanceDirectories[directory]; !allowed {
		return "", 0, 0, false
	}
	tileValue, tileOK := parseTrailingWowMapNumber(base)
	if !tileOK || tileValue < 1 || tileValue > 12 {
		return "", 0, 0, false
	}
	return directory, 1, tileValue, true
}

func parseWowMinimapTile(fileName string) (directory string, column, row int32, ok bool) {
	const prefix = "world/minimaps/"
	fileName = strings.ToLower(fileName)
	if !strings.HasPrefix(fileName, prefix) || !strings.HasSuffix(fileName, ".blp") {
		return "", 0, 0, false
	}
	parts := strings.Split(strings.TrimSuffix(strings.TrimPrefix(fileName, prefix), ".blp"), "/")
	if len(parts) != 2 || !strings.HasPrefix(parts[1], "map") {
		return "", 0, 0, false
	}
	coordinates := strings.Split(strings.TrimPrefix(parts[1], "map"), "_")
	if len(coordinates) != 2 {
		return "", 0, 0, false
	}
	column, columnOK := parseWowMapNumber(coordinates[0])
	row, rowOK := parseWowMapNumber(coordinates[1])
	if !columnOK || !rowOK {
		return "", 0, 0, false
	}
	return parts[0], column, row, true
}

func parseTrailingWowMapNumber(value string) (int32, bool) {
	match := trailingNumber.FindStringSubmatch(value)
	if len(match) != 2 {
		return 0, false
	}
	return parseWowMapNumber(match[1])
}

func parseWowMapNumber(value string) (int32, bool) {
	parsed, err := strconv.ParseInt(value, 10, 32)
	return int32(parsed), err == nil
}

func normalizeWowMapName(value string) string {
	return nonAlphaNumeric.ReplaceAllString(strings.ToLower(value), "")
}

func writeWowMapManifest(path string, manifest wowMapManifest) error {
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal map manifest: %w", err)
	}
	data = append(data, '\n')
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return fmt.Errorf("write map manifest: %w", err)
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return fmt.Errorf("install map manifest: %w", err)
	}
	return nil
}
