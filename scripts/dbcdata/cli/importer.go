package cli

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Emyrk/chronicle/database/gamedb/dbcdb"
	"github.com/Gophercraft/core/format/content"
)

// DBCFile is a file extractable from a WoW client's DBFilesClient directory.
type DBCFile string

const (
	FileSkillLineAbility          DBCFile = "SkillLineAbility.dbc"
	FileSpell                     DBCFile = "Spell.dbc"
	FileSpellIcon                 DBCFile = "SpellIcon.dbc"
	FileTalent                    DBCFile = "Talent.dbc"
	FileTalentTab                 DBCFile = "TalentTab.dbc"
	FileItemDisplayInfo           DBCFile = "ItemDisplayInfo.dbc"
	FileSpellItemEnchantment      DBCFile = "SpellItemEnchantment.dbc"
	FileItemRandomProperties      DBCFile = "ItemRandomProperties.dbc"
	FileItemSet                   DBCFile = "ItemSet.dbc"
	FileSpellCastTimes            DBCFile = "SpellCastTimes.dbc"
	FileSpellDuration             DBCFile = "SpellDuration.dbc"
	FileSpellRange                DBCFile = "SpellRange.dbc"
	FileSpellCategory             DBCFile = "SpellCategory.dbc"
	FileSpellRadius               DBCFile = "SpellRadius.dbc"
	FileSpellFocusObject          DBCFile = "SpellFocusObject.dbc"
	FileSpellDescriptionVariables DBCFile = "SpellDescriptionVariables.dbc"
)

// UploadKind describes how an artifact is sent to the Chronicle API.
type UploadKind string

const (
	// UploadDBC POSTs raw DBC bytes to /game-data/dbc/upload?dbc_type=<DBCType>.
	UploadDBC UploadKind = "dbc"
	// UploadTalentTrees PUTs computed talent-tree JSON for a dataset.
	UploadTalentTrees UploadKind = "talent-trees"
	UploadSpellRanks  UploadKind = "spell-ranks"
)

// Artifact is a produced output ready to export to disk or upload via HTTP.
type Artifact struct {
	// Filename is used when exporting to disk (e.g. "ItemSet.dbc",
	// "talent-trees.json").
	Filename string
	// Data is the raw bytes (DBC file contents or computed JSON).
	Data []byte
	// UploadKind selects the API transport when uploading.
	UploadKind UploadKind
	// DBCType is the dbc_type query parameter for UploadDBC artifacts
	// (e.g. "ItemSet", "ItemDisplayInfo").
	DBCType string
}

// Importer produces one category of game data from a WoW client.
// Each importer declares the DBC files it needs so the extractor can read
// each file exactly once across all selected importers.
type Importer interface {
	// Key is the stable CLI selector value (e.g. "talents", "item-sets").
	Key() string
	// Name is a human-readable label for display in the selector.
	Name() string
	// RequiredFiles lists the DBC files this importer reads.
	RequiredFiles() []DBCFile
	// Produce builds the artifacts from extracted file bytes.
	// wc is provided for importers that need typed DBC parsing helpers.
	Produce(wc *dbcdb.WoWClient, files map[DBCFile][]byte) ([]Artifact, error)
}

// Registry returns all known importers in display order.
func Registry() []Importer {
	return []Importer{
		&talentImporter{},
		&spellRankImporter{},
		// Companion spell tables must be uploaded before Spell.dbc. The server
		// resolves legacy spell metadata from these dataset-scoped rows while
		// deriving cooldowns and parser metadata.
		&rawDBCImporter{key: "spell-cast-times", name: "Spell Cast Times", file: FileSpellCastTimes, dbcType: "SpellCastTimes"},
		&rawDBCImporter{key: "spell-durations", name: "Spell Durations", file: FileSpellDuration, dbcType: "SpellDuration"},
		&rawDBCImporter{key: "spell-ranges", name: "Spell Ranges", file: FileSpellRange, dbcType: "SpellRange"},
		&rawDBCImporter{key: "spell-icons", name: "Spell Icons", file: FileSpellIcon, dbcType: "SpellIcon"},
		&rawDBCImporter{key: "spell-categories", name: "Spell Categories", file: FileSpellCategory, dbcType: "SpellCategory"},
		&rawDBCImporter{key: "spell-radii", name: "Spell Radii", file: FileSpellRadius, dbcType: "SpellRadius"},
		&rawDBCImporter{key: "spell-focus-objects", name: "Spell Focus Objects", file: FileSpellFocusObject, dbcType: "SpellFocusObject"},
		&rawDBCImporter{key: "spell-desc-vars", name: "Spell Description Variables", file: FileSpellDescriptionVariables, dbcType: "SpellDescriptionVariables"},
		&rawDBCImporter{key: "spells", name: "Spells", file: FileSpell, dbcType: "Spell"},
		&rawDBCImporter{key: "item-display-info", name: "Item Display Info", file: FileItemDisplayInfo, dbcType: "ItemDisplayInfo"},
		&rawDBCImporter{key: "spell-enchantments", name: "Spell Item Enchantments", file: FileSpellItemEnchantment, dbcType: "SpellItemEnchantment"},
		&rawDBCImporter{key: "item-random-properties", name: "Item Random Properties", file: FileItemRandomProperties, dbcType: "ItemRandomProperties"},
		&rawDBCImporter{key: "item-sets", name: "Item Sets", file: FileItemSet, dbcType: "ItemSet"},
	}
}

// ImporterByKey returns the importer with the given key, or false.
func ImporterByKey(key string) (Importer, bool) {
	for _, imp := range Registry() {
		if imp.Key() == key {
			return imp, true
		}
	}
	return nil, false
}

type dbcFileReader interface {
	ReadFile(name string) ([]byte, error)
}

// extractFiles reads each requested DBC file from the client exactly once.
// Direct MPQ lookup is preferred because custom patch archives frequently omit
// their (listfile), making their files invisible to the indexed WoWClient pool.
// Files already present in the map are not re-read, so callers can share a
// single map across many importers.
func extractFiles(indexed, direct dbcFileReader, into map[DBCFile][]byte, needed []DBCFile) error {
	for _, f := range needed {
		if _, ok := into[f]; ok {
			continue
		}

		name := "DBFilesClient\\" + string(f)
		var (
			data []byte
			err  error
		)
		if direct != nil {
			data, err = direct.ReadFile(name)
		}
		if direct == nil || err != nil {
			data, err = indexed.ReadFile(name)
		}
		if err != nil {
			// Treat "not found" as non-fatal — some DBC files don't exist
			// in every client version (e.g. SpellDescriptionVariables.dbc
			// is absent in vanilla 1.12 clients).
			if strings.Contains(strings.ToLower(err.Error()), "not found") {
				fmt.Printf("warning: %s not found, skipping importers that need it\n", f)
				continue
			}
			return fmt.Errorf("extract %s: %w", f, err)
		}
		into[f] = data
	}
	return nil
}

type extractedDBCVolume struct {
	content.Volume
	files map[DBCFile][]byte
}

func (v *extractedDBCVolume) ReadFile(name string) ([]byte, error) {
	file := DBCFile(strings.TrimPrefix(name, "DBFilesClient\\"))
	data, ok := v.files[file]
	if !ok {
		return nil, fmt.Errorf("file not found in extracted DBCs: %s", name)
	}
	return data, nil
}

func wowClientFromExtractedFiles(wc *dbcdb.WoWClient, files map[DBCFile][]byte) *dbcdb.WoWClient {
	return &dbcdb.WoWClient{Volume: &extractedDBCVolume{Volume: wc.Volume, files: files}}
}

// ─── Raw DBC importer ────────────────────────────────────────────
// Passes a single DBC file through unchanged. The server parses it.

type rawDBCImporter struct {
	key     string
	name    string
	file    DBCFile
	dbcType string
}

func (r *rawDBCImporter) Key() string              { return r.key }
func (r *rawDBCImporter) Name() string             { return r.name }
func (r *rawDBCImporter) RequiredFiles() []DBCFile { return []DBCFile{r.file} }

func (r *rawDBCImporter) Produce(_ *dbcdb.WoWClient, files map[DBCFile][]byte) ([]Artifact, error) {
	data, ok := files[r.file]
	if !ok {
		// File was not available in this client — skip gracefully.
		return nil, nil
	}
	return []Artifact{{
		Filename:   string(r.file),
		Data:       data,
		UploadKind: UploadDBC,
		DBCType:    r.dbcType,
	}}, nil
}

// ─── Talent importer ─────────────────────────────────────────────
// Computes the talent-tree JSON locally from 4 DBC files because the
// transformation (icon resolution, prereq graph, tab sorting) is complex
// and would otherwise require the server to stage multiple raw files.

type talentImporter struct{}

func (t *talentImporter) Key() string  { return "talents" }
func (t *talentImporter) Name() string { return "Talent Trees" }
func (t *talentImporter) RequiredFiles() []DBCFile {
	return []DBCFile{FileTalent, FileTalentTab, FileSpellIcon, FileSpell}
}

func (t *talentImporter) Produce(wc *dbcdb.WoWClient, files map[DBCFile][]byte) ([]Artifact, error) {
	data, err := collectTalentTrees(wowClientFromExtractedFiles(wc, files))
	if err != nil {
		return nil, fmt.Errorf("collect talent trees: %w", err)
	}
	exported := convertToExportedTypes(data)
	jsonData, err := json.Marshal(exported)
	if err != nil {
		return nil, fmt.Errorf("marshal talent trees: %w", err)
	}
	return []Artifact{{
		Filename:   "talent-trees.json",
		Data:       jsonData,
		UploadKind: UploadTalentTrees,
	}}, nil
}
