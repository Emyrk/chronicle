package servicegamedata

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/httpapi"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/spelldb"
	"github.com/Emyrk/chronicle/internal/services/servicedbstore"
)

func badRequest(ctx context.Context, w http.ResponseWriter, msg string) {
	httpapi.Write(ctx, w, http.StatusBadRequest, map[string]string{"error": msg})
}

// parseIntList parses a comma-separated string of ints into a slice.
// Returns nil (not empty) when input is empty, so SQL array_length() returns NULL.
func parseIntList(s string) []int32 {
	if s == "" {
		return nil
	}
	parts := strings.Split(s, ",")
	var out []int32
	for _, p := range parts {
		p = strings.TrimSpace(p)
		n, err := strconv.Atoi(p)
		if err != nil {
			continue
		}
		out = append(out, int32(n))
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// Invalid or non-positive values disable the corresponding SQL filter.
func parsePositiveInt32(value string) int32 {
	level, err := strconv.ParseInt(value, 10, 32)
	if err != nil || level < 1 {
		return 0
	}
	return int32(level)
}

func (s *Service) handleSearchItems(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	db := servicedbstore.DatabaseStore(s.broker)

	qualities := parseIntList(r.URL.Query().Get("quality"))
	slots := parseIntList(r.URL.Query().Get("slot"))
	classes := parseIntList(r.URL.Query().Get("class"))

	// An empty query is allowed when an inventory-slot or item-class filter
	// narrows the scan. Gear item browsing uses slots; gem browsing uses the
	// gem item class because gems do not have an equipment slot.
	q := r.URL.Query().Get("q")
	filteredBrowse := len(q) == 0 && (len(slots) > 0 || len(classes) > 0)
	if len(q) < 2 && !filteredBrowse {
		badRequest(ctx, w, "Query parameter 'q' must be at least 2 characters.")
		return
	}

	// sort param: "quality_desc" (default), "item_level_desc", "item_level_asc",
	// "required_level_desc", "required_level_asc"
	sortParam := r.URL.Query().Get("sort")
	params := database.SearchItemTemplatesParams{
		DatasetID:        datasetIDFromContext(ctx),
		SearchTerm:       q,
		Qualities:        qualities,
		InventoryTypes:   slots,
		ItemClasses:      classes,
		MaxRequiredLevel: parsePositiveInt32(r.URL.Query().Get("max_required_level")),
		MaxItemLevel:     parsePositiveInt32(r.URL.Query().Get("max_item_level")),
		EquipClassMask:   parsePositiveInt32(r.URL.Query().Get("equip_class_mask")),
		WeaponSubclasses: parseIntList(r.URL.Query().Get("weapon_subclasses")),
		ItemSubclasses:   parseIntList(r.URL.Query().Get("subclass")),
	}
	switch sortParam {
	case "score":
		// Only equipment pickers may request the full candidate set.
		if len(slots) == 0 || len(slots) > 4 {
			badRequest(ctx, w, "Points sorting requires one equipment slot.")
			return
		}
		for _, slot := range slots {
			if slot <= 0 || slot > 28 {
				badRequest(ctx, w, "Invalid equipment slot.")
				return
			}
		}
		params.ScoreCandidates = true
		params.ItemLevelDesc = true // tie breaker
	case "item_level_desc":
		params.ItemLevelDesc = true
	case "item_level_asc":
		params.ItemLevelAsc = true
	case "required_level_desc":
		params.RequiredLevelDesc = true
	case "required_level_asc":
		params.RequiredLevelAsc = true
	default:
		params.QualityDesc = true
	}

	rows, err := db.SearchItemTemplates(ctx, params)
	if err != nil {
		httpapi.InternalServerError(w, err)
		return
	}

	results := make([]chroniclesdk.ItemSearchResult, 0, len(rows))
	for _, row := range rows {
		results = append(results, chroniclesdk.ItemSearchResult{
			Entry:             row.Entry,
			Name:              row.Name,
			Quality:           row.Quality,
			InventoryType:     row.InventoryType,
			Class:             row.Class,
			SubClass:          row.Subclass,
			ItemLevel:         row.ItemLevel,
			RequiredLevel:     row.RequiredLevel,
			Delay:             row.Delay,
			DmgMin1:           row.DmgMin1,
			DmgMax1:           row.DmgMax1,
			ContainerSlots:    row.ContainerSlots,
			RequiredSkill:     row.RequiredSkill,
			RequiredSkillRank: row.RequiredSkillRank,
			Armor:             row.Armor,
			GemEnchantID:      row.GemEnchantID,
			Icon:              row.Icon,
		})
	}

	if params.ScoreCandidates && len(results) > 0 {
		if err := attachScoreCandidates(ctx, db, results); err != nil {
			httpapi.InternalServerError(w, err)
			return
		}
	}
	w.Header().Set("Cache-Control", "public, max-age=3600")
	httpapi.Write(ctx, w, http.StatusOK, results)
}

// Load the same stats as /sim/item in batches, not one request per candidate.
func attachScoreCandidates(ctx context.Context, db database.Store, results []chroniclesdk.ItemSearchResult) error {
	datasetID := datasetIDFromContext(ctx)
	entries := make([]int32, len(results))
	byID := make(map[int32]*chroniclesdk.ItemSearchResult, len(results))
	for i, result := range results {
		entries[i] = result.Entry
		byID[result.Entry] = &results[i]
	}
	items, err := db.GetItemTemplatesByEntries(ctx, database.GetItemTemplatesByEntriesParams{DatasetID: datasetID, Entries: entries})
	if err != nil {
		return err
	}
	var ids []int32
	recipients := make(map[int32][]*chroniclesdk.SimItem)
	for _, item := range items {
		sim := buildSimItem(item)
		byID[item.Entry].Sim = &sim
		for _, spell := range sim.Spells {
			if spell.Trigger != itemSpellTriggerEquip {
				continue
			}
			if recipients[spell.SpellID] == nil {
				ids = append(ids, spell.SpellID)
			}
			recipients[spell.SpellID] = append(recipients[spell.SpellID], &sim)
		}
		sim.Spells = nil // proc details are not needed for scoring
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := db.ListItemEquipEffects(ctx, database.ListItemEquipEffectsParams{DatasetID: datasetID, SpellIds: ids})
	if err != nil {
		return err
	}
	for _, row := range rows {
		var spell spelldb.SpellRow
		if err := json.Unmarshal([]byte(row.EffectsJson), &spell.Effects); err != nil {
			return err
		}
		for _, sim := range recipients[row.SpellID] {
			applyEquipSpellRowStats(&spell, sim)
		}
	}
	return nil
}
