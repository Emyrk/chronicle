package wowdata

import (
	"bufio"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/spelldb"
)

var requiredTables = []string{
	"TraitTree", "TraitNode", "TraitNodeEntry", "TraitDefinition", "TraitEdge",
	"TraitNodeXTraitNodeEntry", "TraitNodeGroup", "TraitNodeGroupXTraitNode",
	"TraitNodeGroupDisplayInfo", "SkillLineXTraitTree", "SkillLine",
	"Spell", "SpellName", "SpellMisc", "SpellEffect",
	"SpellAuraOptions", "SpellAuraRestrictions", "SpellCastingRequirements", "SpellCategories",
	"SpellClassOptions", "SpellCooldowns", "SpellEquippedItems", "SpellInterrupts", "SpellLevels",
	"SpellPower", "SpellReagents", "SpellShapeshift", "SpellTargetRestrictions", "SpellTotems",
	"SpellXDescriptionVariables", "SpellCastTimes", "SpellDuration", "SpellRange", "SpellCategory",
	"SpellRadius", "SpellFocusObject", "SpellDescriptionVariables", "Item", "ItemSparse", "RandPropPoints", "ItemEffect",
	"ItemXItemEffect", "ItemDisplayInfo", "SpellItemEnchantment", "ItemSet",
}

func Convert(dir, expectedProduct, expectedBuild string) (*Import, error) {
	manifest, err := readManifest(dir)
	if err != nil {
		return nil, err
	}
	if manifest.Format != SnapshotFormat {
		return nil, fmt.Errorf("manifest format %q, want %q", manifest.Format, SnapshotFormat)
	}
	if manifest.RowLimit != 0 {
		return nil, fmt.Errorf("snapshot is limited to %d rows per table; a complete snapshot is required", manifest.RowLimit)
	}
	if manifest.Target.Product == "" || manifest.Target.BuildName == "" {
		return nil, fmt.Errorf("manifest target product and buildName are required")
	}
	if expectedProduct != "" && manifest.Target.Product != expectedProduct {
		return nil, fmt.Errorf("manifest product %q, want %q", manifest.Target.Product, expectedProduct)
	}
	if expectedBuild != "" && manifest.Target.BuildName != expectedBuild {
		return nil, fmt.Errorf("manifest build %q, want %q", manifest.Target.BuildName, expectedBuild)
	}
	if err := validateHotfixProvenance(dir, manifest); err != nil {
		return nil, err
	}
	present := make(map[string]bool, len(manifest.Tables))
	for _, table := range manifest.Tables {
		present[table.Name] = true
		if table.Rows == "" {
			return nil, fmt.Errorf("manifest table %s has no rows path", table.Name)
		}
		if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(table.Rows))); err != nil {
			return nil, fmt.Errorf("manifest table %s: %w", table.Name, err)
		}
	}
	for _, name := range requiredTables {
		if !present[name] {
			return nil, fmt.Errorf("manifest missing required table %s", name)
		}
	}

	if manifest.TalentRankCurves {
		for _, name := range talentCurveTables {
			if !present[name] {
				return nil, fmt.Errorf("manifest missing required talent curve table %s", name)
			}
		}
	}

	out := &Import{Format: SnapshotFormat, Product: manifest.Target.Product, Build: manifest.Target.BuildName}
	out.Losses.Policies = []string{
		"All modern spell effects, powers, attributes, and difficulty-aware component rows are preserved in normalized storage.",
		"Component-only spell IDs are preserved in normalized storage even when the base Spell table has no matching row.",
		"Modern EffectBasePointsF is preserved directly in normalized storage.",
		"Modern icon FileDataIDs are resolved through the client listfile for spells and items when present; item display IDs are not guessed.",
		"Items without ItemSparse are reported and skipped; modern damage and armor curves are not imported.",
	}
	if err := convertSpells(dir, out); err != nil {
		return nil, err
	}
	if err := convertIcons(dir, manifest, out); err != nil {
		return nil, err
	}
	if err := convertItems(dir, out); err != nil {
		return nil, err
	}
	if err := convertTalents(dir, out); err != nil {
		return nil, err
	}
	if err := convertMetadata(dir, out); err != nil {
		return nil, err
	}
	if err := convertEnchantments(dir, out); err != nil {
		return nil, err
	}
	if err := convertItemSets(dir, out); err != nil {
		return nil, err
	}
	return out, nil
}

func readManifest(dir string) (Manifest, error) {
	var m Manifest
	data, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return m, fmt.Errorf("read manifest: %w", err)
	}
	if err := json.Unmarshal(data, &m); err != nil {
		return m, fmt.Errorf("decode manifest: %w", err)
	}
	return m, nil
}

func readRows[T any](dir, table string) ([]T, error) {
	f, err := os.Open(filepath.Join(dir, "tables", table+".jsonl"))
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", table, err)
	}
	defer func() { _ = f.Close() }()
	var rows []T
	s := bufio.NewScanner(f)
	s.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for line := 1; s.Scan(); line++ {
		var row T
		if err := json.Unmarshal(s.Bytes(), &row); err != nil {
			return nil, fmt.Errorf("decode %s line %d: %w", table, line, err)
		}
		rows = append(rows, row)
	}
	if err := s.Err(); err != nil {
		return nil, fmt.Errorf("scan %s: %w", table, err)
	}
	return rows, nil
}

type spellTextRow struct {
	ID              int32
	Name            string `json:"Name_lang"`
	NameSubtext     string `json:"NameSubtext_lang"`
	Description     string `json:"Description_lang"`
	AuraDescription string `json:"AuraDescription_lang"`
}
type spellNameRow struct {
	ID   int32
	Name string `json:"Name_lang"`
}
type spellMiscRow struct {
	ID, SpellID, DifficultyID                        int32
	ActiveIconFileDataID, ActiveSpellVisualScript    int32
	Attributes                                       []int32
	CastingTimeIndex, ContentTuningID, DurationIndex int32
	LaunchDelay, MinDuration                         float32
	PvPDurationIndex, RangeIndex, SchoolMask         int32
	ShowFutureSpellPlayerConditionID                 int32
	Speed                                            float32
	SpellIconFileDataID, SpellVisualScript           int32
}
type spellEffectRow struct {
	ID, SpellID, DifficultyID, EffectIndex                     int32
	BonusCoefficientFromAP, Coefficient                        float32
	Effect, EffectAttributes, EffectAura, EffectAuraPeriod     int32
	EffectAmplitude, EffectBasePointsF, EffectBonusCoefficient float32
	EffectChainAmplitude                                       float32
	EffectChainTargets, EffectItemType, EffectMechanic         int32
	EffectMiscValue                                            []int32
	EffectPointsPerResource, EffectPosFacing                   float32
	EffectRadiusIndex, EffectSpellClassMask                    []int32
	EffectRealPointsPerLevel                                   float32
	EffectTriggerSpell                                         int32
	GroupSizeBasePointsCoefficient                             float32
	NodeField120063534001                                      int32 `json:"Node__Field_12_0_0_63534_001"`
	PvpMultiplier, ResourceCoefficient                         float32
	ScalingClass                                               int32
	ImplicitTarget                                             []int32
	Variance                                                   float32
}
type auraOptionsRow struct {
	ID, SpellID, DifficultyID, CumulativeAura, ProcCategoryRecovery int32
	ProcChance, ProcCharges                                         int32
	ProcTypeMask                                                    []int32
	SpellProcsPerMinuteID                                           int32
}
type auraRestrictionsRow struct {
	ID, SpellID, DifficultyID, CasterAuraSpell, CasterAuraState, CasterAuraType int32
	ExcludeCasterAuraSpell, ExcludeCasterAuraState, ExcludeCasterAuraType       int32
	ExcludeTargetAuraSpell, ExcludeTargetAuraState, ExcludeTargetAuraType       int32
	TargetAuraSpell, TargetAuraState, TargetAuraType                            int32
}
type castingReqRow struct{ ID, SpellID, MinFactionID, MinReputation, RequiredAuraVision, RequiresSpellFocus int32 }
type categoriesRow struct {
	ID, SpellID, DifficultyID, Category, ChargeCategory, DefenseType int32
	DiminishType, DispelType, Mechanic, PreventionType               int32
	StartRecoveryCategory                                            int32
}
type classOptionsRow struct {
	ID, SpellID, ModalNextSpell, SpellClassSet int32
	SpellClassMask                             []int32
}
type cooldownRow struct {
	ID, SpellID, DifficultyID, AuraSpellID                int32
	CategoryRecoveryTime, RecoveryTime, StartRecoveryTime int32
}
type equippedRow struct{ ID, SpellID, EquippedItemClass, EquippedItemInvTypes, EquippedItemSubclass int32 }
type interruptsRow struct {
	ID, SpellID, DifficultyID, InterruptFlags int32
	AuraInterruptFlags, ChannelInterruptFlags []int32
}
type levelsRow struct {
	ID, SpellID, DifficultyID, BaseLevel, MaxLevel int32
	MaxPassiveAuraLevel, SpellLevel                int32
}
type powerRow struct {
	ID, SpellID, OrderIndex, AltPowerBarID, ManaCost, ManaCostPerLevel int32
	ManaPerSecond, OptionalCost                                        int32
	OptionalCostPct, PowerCostMaxPct, PowerCostPct                     float32
	PowerDisplayID                                                     int32
	PowerPctPerSecond                                                  float32
	PowerType, RequiredAuraSpellID                                     int32
}
type reagentsRow struct {
	ID, SpellID           int32
	Reagent, ReagentCount []int32
}
type shapeshiftRow struct{ ID, SpellID, StanceBarOrder int32 }
type targetRestrictionsRow struct {
	ID, SpellID, DifficultyID, MaxTargetLevel, MaxTargets int32
	TargetCreatureType, Targets                           int32
	ConeDegrees, Width                                    float32
}
type totemsRow struct {
	ID, SpellID             int32
	Totem                   []int32
	RequiredTotemCategoryID []int32
}
type descXRow struct{ ID, SpellID, SpellDescriptionVariablesID int32 }

type iconFileRow struct {
	FileDataID int32  `json:"fileDataID"`
	FileName   string `json:"fileName"`
}

func convertIcons(dir string, manifest Manifest, out *Import) error {
	if manifest.Icons == nil || manifest.Icons.Rows == "" {
		return nil
	}
	out.SpellIcons = make([]SpellIcon, 0, manifest.Icons.Count)
	path := filepath.Join(dir, filepath.FromSlash(manifest.Icons.Rows))
	f, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("open icons: %w", err)
	}
	defer func() { _ = f.Close() }()

	s := bufio.NewScanner(f)
	s.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for line := 1; s.Scan(); line++ {
		var row iconFileRow
		if err := json.Unmarshal(s.Bytes(), &row); err != nil {
			return fmt.Errorf("decode icons line %d: %w", line, err)
		}
		texture, ok := iconTextureName(row.FileName)
		if !ok || row.FileDataID == 0 {
			continue
		}
		out.SpellIcons = append(out.SpellIcons, SpellIcon{ID: row.FileDataID, TextureFilename: texture})
	}
	if err := s.Err(); err != nil {
		return fmt.Errorf("scan icons: %w", err)
	}
	sort.Slice(out.SpellIcons, func(i, j int) bool { return out.SpellIcons[i].ID < out.SpellIcons[j].ID })
	return nil
}

func iconTextureName(name string) (string, bool) {
	name = strings.ToLower(strings.ReplaceAll(name, `\`, "/"))
	const prefix = "interface/icons/"
	if !strings.HasPrefix(name, prefix) || !strings.HasSuffix(name, ".blp") {
		return "", false
	}
	name = strings.TrimSuffix(strings.TrimPrefix(name, prefix), ".blp")
	if name == "" || strings.ContainsRune(name, '/') {
		return "", false
	}
	return name, true
}

func convertSpells(dir string, out *Import) error {
	texts, err := readRows[spellTextRow](dir, "Spell")
	if err != nil {
		return err
	}
	names, err := readRows[spellNameRow](dir, "SpellName")
	if err != nil {
		return err
	}
	byID := make(map[int32]*spelldb.SpellRow, len(texts))
	baseIDs := make(map[int32]struct{}, len(texts))
	for _, x := range texts {
		baseIDs[x.ID] = struct{}{}
		byID[x.ID] = &spelldb.SpellRow{SpellID: x.ID, NameSubtext: x.NameSubtext, Description: x.Description, AuraDescription: x.AuraDescription}
	}
	for _, x := range names {
		s := ensureSpell(byID, x.ID)
		s.Name = x.Name
	}
	type variantKey struct{ spellID, difficultyID int32 }
	variants := make(map[variantKey]*SpellVariant)
	ensureVariant := func(spellID, difficultyID int32) *SpellVariant {
		key := variantKey{spellID: spellID, difficultyID: difficultyID}
		if variants[key] == nil {
			variants[key] = &SpellVariant{SpellID: spellID, DifficultyID: difficultyID}
		}
		return variants[key]
	}
	misc, err := readRows[spellMiscRow](dir, "SpellMisc")
	if err != nil {
		return err
	}
	for _, x := range misc {
		ensureVariant(x.SpellID, x.DifficultyID).Misc = &SpellMisc{
			SourceID: x.ID, ActiveIconFileDataID: x.ActiveIconFileDataID, ActiveSpellVisualScript: x.ActiveSpellVisualScript,
			Attributes: append([]int32(nil), x.Attributes...), CastingTimeIndex: x.CastingTimeIndex, ContentTuningID: x.ContentTuningID,
			DurationIndex: x.DurationIndex, LaunchDelay: x.LaunchDelay, MinDuration: x.MinDuration, PvPDurationIndex: x.PvPDurationIndex,
			RangeIndex: x.RangeIndex, SchoolMask: x.SchoolMask, ShowFutureSpellPlayerConditionID: x.ShowFutureSpellPlayerConditionID,
			Speed: x.Speed, SpellIconFileDataID: x.SpellIconFileDataID, SpellVisualScript: x.SpellVisualScript,
		}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		if len(x.Attributes) > 9 {
			out.Losses.DroppedSpellAttributes += len(x.Attributes) - 9
		}
		s.Attributes = take(x.Attributes, 9)
		s.CastingTimeIndex = x.CastingTimeIndex
		s.DurationIndex = x.DurationIndex
		s.RangeIndex = x.RangeIndex
		s.School = x.SchoolMask
		s.Speed = x.Speed
		s.SpellIconID = x.SpellIconFileDataID
		s.ActiveIconID = x.ActiveIconFileDataID
	}
	effects, err := readRows[spellEffectRow](dir, "SpellEffect")
	if err != nil {
		return err
	}
	for _, x := range effects {
		out.SpellEffects = append(out.SpellEffects, SpellEffect{
			SourceID: x.ID, SpellID: x.SpellID, DifficultyID: x.DifficultyID, EffectIndex: x.EffectIndex,
			BonusCoefficientFromAP: x.BonusCoefficientFromAP, Coefficient: x.Coefficient, Effect: x.Effect,
			EffectAttributes: x.EffectAttributes, EffectAura: x.EffectAura, EffectAuraPeriod: x.EffectAuraPeriod,
			EffectAmplitude: x.EffectAmplitude, EffectBasePointsF: x.EffectBasePointsF, EffectBonusCoefficient: x.EffectBonusCoefficient,
			EffectChainAmplitude: x.EffectChainAmplitude, EffectChainTargets: x.EffectChainTargets, EffectItemType: x.EffectItemType,
			EffectMechanic: x.EffectMechanic, EffectMiscValue: append([]int32(nil), x.EffectMiscValue...),
			EffectPointsPerResource: x.EffectPointsPerResource, EffectPosFacing: x.EffectPosFacing,
			EffectRadiusIndex: append([]int32(nil), x.EffectRadiusIndex...), EffectSpellClassMask: append([]int32(nil), x.EffectSpellClassMask...),
			EffectRealPointsPerLevel: x.EffectRealPointsPerLevel, EffectTriggerSpell: x.EffectTriggerSpell,
			GroupSizeBasePointsCoefficient: x.GroupSizeBasePointsCoefficient, NodeField120063534001: x.NodeField120063534001,
			PvpMultiplier: x.PvpMultiplier, ResourceCoefficient: x.ResourceCoefficient, ScalingClass: x.ScalingClass,
			ImplicitTarget: append([]int32(nil), x.ImplicitTarget...), Variance: x.Variance,
		})
	}
	aura, err := readRows[auraOptionsRow](dir, "SpellAuraOptions")
	if err != nil {
		return err
	}
	for _, x := range aura {
		ensureVariant(x.SpellID, x.DifficultyID).AuraOptions = &SpellAuraOptions{
			SourceID: x.ID, CumulativeAura: x.CumulativeAura, ProcCategoryRecovery: x.ProcCategoryRecovery,
			ProcChance: x.ProcChance, ProcCharges: x.ProcCharges, ProcTypeMask: append([]int32(nil), x.ProcTypeMask...),
			SpellProcsPerMinuteID: x.SpellProcsPerMinuteID,
		}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		s.CumulativeAura = x.CumulativeAura
		s.ProcChance = x.ProcChance
		s.ProcCharges = x.ProcCharges
		s.ProcTypeMask = at(x.ProcTypeMask, 0)
	}
	restrictions, err := readRows[auraRestrictionsRow](dir, "SpellAuraRestrictions")
	if err != nil {
		return err
	}
	for _, x := range restrictions {
		ensureVariant(x.SpellID, x.DifficultyID).AuraRestrictions = &SpellAuraRestrictions{
			SourceID: x.ID, CasterAuraSpell: x.CasterAuraSpell, CasterAuraState: x.CasterAuraState, CasterAuraType: x.CasterAuraType,
			ExcludeCasterAuraSpell: x.ExcludeCasterAuraSpell, ExcludeCasterAuraState: x.ExcludeCasterAuraState, ExcludeCasterAuraType: x.ExcludeCasterAuraType,
			ExcludeTargetAuraSpell: x.ExcludeTargetAuraSpell, ExcludeTargetAuraState: x.ExcludeTargetAuraState, ExcludeTargetAuraType: x.ExcludeTargetAuraType,
			TargetAuraSpell: x.TargetAuraSpell, TargetAuraState: x.TargetAuraState, TargetAuraType: x.TargetAuraType,
		}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		s.CasterAuraSpell = x.CasterAuraSpell
		s.CasterAuraState = x.CasterAuraState
		s.ExcludeCasterAuraSpell = x.ExcludeCasterAuraSpell
		s.ExcludeCasterAuraState = x.ExcludeCasterAuraState
		s.ExcludeTargetAuraSpell = x.ExcludeTargetAuraSpell
		s.ExcludeTargetAuraState = x.ExcludeTargetAuraState
		s.TargetAuraSpell = x.TargetAuraSpell
		s.TargetAuraState = x.TargetAuraState
	}
	reqs, err := readRows[castingReqRow](dir, "SpellCastingRequirements")
	if err != nil {
		return err
	}
	for _, x := range reqs {
		s := ensureSpell(byID, x.SpellID)
		s.MinFactionID = x.MinFactionID
		s.MinReputation = x.MinReputation
		s.RequiredAuraVision = x.RequiredAuraVision
		s.RequiresSpellFocus = x.RequiresSpellFocus
	}
	cats, err := readRows[categoriesRow](dir, "SpellCategories")
	if err != nil {
		return err
	}
	for _, x := range cats {
		ensureVariant(x.SpellID, x.DifficultyID).Categories = &SpellCategories{SourceID: x.ID, Category: x.Category, ChargeCategory: x.ChargeCategory, DefenseType: x.DefenseType, DiminishType: x.DiminishType, DispelType: x.DispelType, Mechanic: x.Mechanic, PreventionType: x.PreventionType, StartRecoveryCategory: x.StartRecoveryCategory}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		s.Category = x.Category
		s.DefenseType = x.DefenseType
		s.DispelType = x.DispelType
		s.Mechanic = x.Mechanic
		s.PreventionType = x.PreventionType
		s.StartRecoveryCategory = x.StartRecoveryCategory
	}
	classes, err := readRows[classOptionsRow](dir, "SpellClassOptions")
	if err != nil {
		return err
	}
	for _, x := range classes {
		ensureVariant(x.SpellID, 0).ClassOptions = &SpellClassOptions{
			SourceID: x.ID, ModalNextSpell: x.ModalNextSpell, SpellClassSet: x.SpellClassSet,
			SpellClassMask: append([]int32(nil), x.SpellClassMask...),
		}
		s := ensureSpell(byID, x.SpellID)
		s.ModalNextSpell = x.ModalNextSpell
		s.SpellClassSet = x.SpellClassSet
		s.SpellClassMask = mask64(x.SpellClassMask)
	}
	cds, err := readRows[cooldownRow](dir, "SpellCooldowns")
	if err != nil {
		return err
	}
	for _, x := range cds {
		ensureVariant(x.SpellID, x.DifficultyID).Cooldowns = &SpellCooldowns{SourceID: x.ID, AuraSpellID: x.AuraSpellID, CategoryRecoveryTime: x.CategoryRecoveryTime, RecoveryTime: x.RecoveryTime, StartRecoveryTime: x.StartRecoveryTime}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		s.CategoryRecoveryTimeMs = int64(x.CategoryRecoveryTime)
		s.RecoveryTimeMs = int64(x.RecoveryTime)
		s.StartRecoveryTimeMs = int64(x.StartRecoveryTime)
	}
	equipped, err := readRows[equippedRow](dir, "SpellEquippedItems")
	if err != nil {
		return err
	}
	for _, x := range equipped {
		s := ensureSpell(byID, x.SpellID)
		s.EquippedItemClass = x.EquippedItemClass
		s.EquippedItemInvTypes = x.EquippedItemInvTypes
		s.EquippedItemSubclass = x.EquippedItemSubclass
	}
	ints, err := readRows[interruptsRow](dir, "SpellInterrupts")
	if err != nil {
		return err
	}
	for _, x := range ints {
		ensureVariant(x.SpellID, x.DifficultyID).Interrupts = &SpellInterrupts{SourceID: x.ID, InterruptFlags: x.InterruptFlags, AuraInterruptFlags: append([]int32(nil), x.AuraInterruptFlags...), ChannelInterruptFlags: append([]int32(nil), x.ChannelInterruptFlags...)}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		s.InterruptFlags = x.InterruptFlags
		s.AuraInterruptFlags = at(x.AuraInterruptFlags, 0)
	}
	levels, err := readRows[levelsRow](dir, "SpellLevels")
	if err != nil {
		return err
	}
	for _, x := range levels {
		ensureVariant(x.SpellID, x.DifficultyID).Levels = &SpellLevels{SourceID: x.ID, BaseLevel: x.BaseLevel, MaxLevel: x.MaxLevel, MaxPassiveAuraLevel: x.MaxPassiveAuraLevel, SpellLevel: x.SpellLevel}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		s.BaseLevel = x.BaseLevel
		s.MaxLevel = x.MaxLevel
		s.SpellLevel = x.SpellLevel
	}
	powers, err := readRows[powerRow](dir, "SpellPower")
	if err != nil {
		return err
	}
	sort.Slice(powers, func(i, j int) bool {
		if powers[i].SpellID != powers[j].SpellID {
			return powers[i].SpellID < powers[j].SpellID
		}
		if powers[i].OrderIndex != powers[j].OrderIndex {
			return powers[i].OrderIndex < powers[j].OrderIndex
		}
		return powers[i].ID < powers[j].ID
	})
	for _, x := range powers {
		out.SpellPowers = append(out.SpellPowers, SpellPower{
			SourceID: x.ID, SpellID: x.SpellID, OrderIndex: x.OrderIndex, AltPowerBarID: x.AltPowerBarID,
			ManaCost: x.ManaCost, ManaCostPerLevel: x.ManaCostPerLevel, ManaPerSecond: x.ManaPerSecond,
			OptionalCost: x.OptionalCost, OptionalCostPct: x.OptionalCostPct, PowerCostMaxPct: x.PowerCostMaxPct,
			PowerCostPct: x.PowerCostPct, PowerDisplayID: x.PowerDisplayID, PowerPctPerSecond: x.PowerPctPerSecond,
			PowerType: x.PowerType, RequiredAuraSpellID: x.RequiredAuraSpellID,
		})
	}
	reagents, err := readRows[reagentsRow](dir, "SpellReagents")
	if err != nil {
		return err
	}
	for _, x := range reagents {
		s := ensureSpell(byID, x.SpellID)
		s.Reagent = x.Reagent
		s.ReagentCount = x.ReagentCount
	}
	shapes, err := readRows[shapeshiftRow](dir, "SpellShapeshift")
	if err != nil {
		return err
	}
	for _, x := range shapes {
		ensureSpell(byID, x.SpellID).StanceBarOrder = x.StanceBarOrder
	}
	targets, err := readRows[targetRestrictionsRow](dir, "SpellTargetRestrictions")
	if err != nil {
		return err
	}
	for _, x := range targets {
		ensureVariant(x.SpellID, x.DifficultyID).TargetRestrictions = &SpellTargetRestrictions{SourceID: x.ID, MaxTargetLevel: x.MaxTargetLevel, MaxTargets: x.MaxTargets, TargetCreatureType: x.TargetCreatureType, Targets: x.Targets, ConeDegrees: x.ConeDegrees, Width: x.Width}
		if x.DifficultyID != 0 {
			continue
		}
		s := ensureSpell(byID, x.SpellID)
		s.MaxTargetLevel = x.MaxTargetLevel
		s.MaxTargets = x.MaxTargets
		s.TargetCreatureType = x.TargetCreatureType
		s.Targets = x.Targets
	}
	totems, err := readRows[totemsRow](dir, "SpellTotems")
	if err != nil {
		return err
	}
	for _, x := range totems {
		s := ensureSpell(byID, x.SpellID)
		s.Totem = x.Totem
		s.TotemsID = at(x.RequiredTotemCategoryID, 0)
	}
	dx, err := readRows[descXRow](dir, "SpellXDescriptionVariables")
	if err != nil {
		return err
	}
	for _, x := range dx {
		ensureSpell(byID, x.SpellID).DescriptionVariablesID = x.SpellDescriptionVariablesID
	}
	ids := make([]int, 0, len(baseIDs))
	for id := range byID {
		if _, ok := baseIDs[id]; !ok {
			out.Losses.DroppedOrphanSpellRows++
			continue
		}
		ids = append(ids, int(id))
	}
	sort.Ints(ids)
	out.Spells = make([]spelldb.SpellRow, 0, len(ids))
	for _, id := range ids {
		spell := *byID[int32(id)]
		normalizeSpellArrays(&spell)
		out.Spells = append(out.Spells, spell)
	}
	variantKeys := make([]variantKey, 0, len(variants))
	for key := range variants {
		variantKeys = append(variantKeys, key)
	}
	sort.Slice(variantKeys, func(i, j int) bool {
		if variantKeys[i].spellID != variantKeys[j].spellID {
			return variantKeys[i].spellID < variantKeys[j].spellID
		}
		return variantKeys[i].difficultyID < variantKeys[j].difficultyID
	})
	out.SpellVariants = make([]SpellVariant, 0, len(variantKeys))
	for _, key := range variantKeys {
		out.SpellVariants = append(out.SpellVariants, *variants[key])
	}
	return nil
}

func normalizeSpellArrays(spell *spelldb.SpellRow) {
	if spell.Reagent == nil {
		spell.Reagent = []int32{}
	}
	if spell.ReagentCount == nil {
		spell.ReagentCount = []int32{}
	}
	if spell.Attributes == nil {
		spell.Attributes = []int32{}
	}
	if spell.Totem == nil {
		spell.Totem = []int32{}
	}
	if spell.SpellVisualID == nil {
		spell.SpellVisualID = []int32{}
	}
}

func ensureSpell(m map[int32]*spelldb.SpellRow, id int32) *spelldb.SpellRow {
	if m[id] == nil {
		m[id] = &spelldb.SpellRow{SpellID: id}
	}
	return m[id]
}
func at(s []int32, i int) int32 {
	if i >= 0 && i < len(s) {
		return s[i]
	}
	return 0
}
func take(s []int32, n int) []int32 {
	if len(s) > n {
		s = s[:n]
	}
	return append([]int32(nil), s...)
}
func mask64(s []int32) int64 { return int64(uint64(uint32(at(s, 0))) | uint64(uint32(at(s, 1)))<<32) }

type itemBaseRow struct {
	ID, ClassID, SubclassID, InventoryType, Material, SheatheType, AmmunitionType int32
	IconFileDataID                                                                int32
}
type itemSparseRow struct {
	ID                                                                                                                                                                        int32
	Display                                                                                                                                                                   string `json:"Display_lang"`
	Description                                                                                                                                                               string `json:"Description_lang"`
	OverallQualityID                                                                                                                                                          int32
	Flags                                                                                                                                                                     []int32
	BuyPrice, SellPrice, InventoryType, AllowableClass                                                                                                                        int32
	AllowableRace                                                                                                                                                             []int32
	ItemLevel, RequiredLevel, RequiredSkill, RequiredSkillRank, RequiredAbility, RequiredPVPRank, MinFactionID, MinReputation, MaxCount, Stackable, ContainerSlots, ItemDelay int32
	Bonding, PageID, LanguageID, PageMaterialID, StartQuestID, LockID, Material, SheatheType, ItemSet, DurationInInventory, BagFamily, TotemCategoryID                        int32
	SocketType                                                                                                                                                                []int32
	StatModifierBonusStat                                                                                                                                                     []int32 `json:"StatModifier_bonusStat"`
	StatPercentEditor                                                                                                                                                         []int32
	Socket_match_enchantment_ID, Gem_properties, LimitCategory, RequiredHoliday, AmmunitionType                                                                               int32
	ZoneBound                                                                                                                                                                 []int32
}

type randPropPointsRow struct {
	ID        int32
	GoodF     []float32
	SuperiorF []float32
	EpicF     []float32
}

type itemEffectRow struct {
	ID, LegacySlotIndex, TriggerType, Charges, CoolDownMSec int32
	CategoryCoolDownMSec, SpellCategoryID, SpellID          int32
}

type itemXItemEffectRow struct {
	ID, ItemEffectID, ItemID int32
}

func setItemEffect(item *database.WorldItemTemplate, effect itemEffectRow) {
	switch effect.LegacySlotIndex {
	case 0:
		item.Spellid1 = effect.SpellID
		item.Spelltrigger1 = effect.TriggerType
		item.Spellcharges1 = effect.Charges
		item.Spellcooldown1 = effect.CoolDownMSec
		item.Spellcategory1 = effect.SpellCategoryID
		item.Spellcategorycooldown1 = effect.CategoryCoolDownMSec
	case 1:
		item.Spellid2 = effect.SpellID
		item.Spelltrigger2 = effect.TriggerType
		item.Spellcharges2 = effect.Charges
		item.Spellcooldown2 = effect.CoolDownMSec
		item.Spellcategory2 = effect.SpellCategoryID
		item.Spellcategorycooldown2 = effect.CategoryCoolDownMSec
	case 2:
		item.Spellid3 = effect.SpellID
		item.Spelltrigger3 = effect.TriggerType
		item.Spellcharges3 = effect.Charges
		item.Spellcooldown3 = effect.CoolDownMSec
		item.Spellcategory3 = effect.SpellCategoryID
		item.Spellcategorycooldown3 = effect.CategoryCoolDownMSec
	case 3:
		item.Spellid4 = effect.SpellID
		item.Spelltrigger4 = effect.TriggerType
		item.Spellcharges4 = effect.Charges
		item.Spellcooldown4 = effect.CoolDownMSec
		item.Spellcategory4 = effect.SpellCategoryID
		item.Spellcategorycooldown4 = effect.CategoryCoolDownMSec
	case 4:
		item.Spellid5 = effect.SpellID
		item.Spelltrigger5 = effect.TriggerType
		item.Spellcharges5 = effect.Charges
		item.Spellcooldown5 = effect.CoolDownMSec
		item.Spellcategory5 = effect.SpellCategoryID
		item.Spellcategorycooldown5 = effect.CategoryCoolDownMSec
	}
}

func itemStatPropertyIndex(inventoryType, subclass int32) (int, bool) {
	switch inventoryType {
	case 1, 4, 5, 7, 15, 17, 20, 25: // head, body, chest, legs, ranged, two-hand, robe, thrown
		return 0, true
	case 26: // ranged right; wands use the one-hand budget
		if subclass == 19 {
			return 3, true
		}
		return 0, true
	case 13, 21, 22: // one-hand, main hand, off hand
		return 3, true
	case 3, 6, 8, 10, 12: // shoulder, waist, feet, hands, trinket
		return 1, true
	case 2, 9, 11, 14, 16, 23: // neck, wrist, finger, shield, cloak, holdable
		return 2, true
	case 28: // relic
		return 4, true
	default:
		return 0, false
	}
}

func itemStatBudget(points randPropPointsRow, quality int32, propertyIndex int) float32 {
	var budgets []float32
	switch quality {
	case 2:
		budgets = points.GoodF
	case 3:
		budgets = points.SuperiorF
	case 4, 5, 6:
		budgets = points.EpicF
	default:
		return 0
	}
	if propertyIndex < 0 || propertyIndex >= len(budgets) {
		return 0
	}
	return budgets[propertyIndex]
}

func applyItemStats(item *database.WorldItemTemplate, base itemBaseRow, sparse itemSparseRow, points randPropPointsRow) {
	propertyIndex, ok := itemStatPropertyIndex(sparse.InventoryType, base.SubclassID)
	if !ok {
		return
	}
	budget := itemStatBudget(points, sparse.OverallQualityID, propertyIndex)
	if budget == 0 {
		return
	}

	statSlot := 0
	for i, statType := range sparse.StatModifierBonusStat {
		if statSlot >= 10 || statType < 0 || i >= len(sparse.StatPercentEditor) {
			continue
		}
		value := int32(math.Round(float64(sparse.StatPercentEditor[i]) * float64(budget) * 0.0001))
		if value == 0 {
			continue
		}
		statSlot++
		switch statSlot {
		case 1:
			item.StatType1, item.StatValue1 = statType, value
		case 2:
			item.StatType2, item.StatValue2 = statType, value
		case 3:
			item.StatType3, item.StatValue3 = statType, value
		case 4:
			item.StatType4, item.StatValue4 = statType, value
		case 5:
			item.StatType5, item.StatValue5 = statType, value
		case 6:
			item.StatType6, item.StatValue6 = statType, value
		case 7:
			item.StatType7, item.StatValue7 = statType, value
		case 8:
			item.StatType8, item.StatValue8 = statType, value
		case 9:
			item.StatType9, item.StatValue9 = statType, value
		case 10:
			item.StatType10, item.StatValue10 = statType, value
		}
	}
}

func convertItems(dir string, out *Import) error {
	bases, err := readRows[itemBaseRow](dir, "Item")
	if err != nil {
		return err
	}
	sparse, err := readRows[itemSparseRow](dir, "ItemSparse")
	if err != nil {
		return err
	}
	randPropPoints, err := readRows[randPropPointsRow](dir, "RandPropPoints")
	if err != nil {
		return err
	}
	effects, err := readRows[itemEffectRow](dir, "ItemEffect")
	if err != nil {
		return err
	}
	links, err := readRows[itemXItemEffectRow](dir, "ItemXItemEffect")
	if err != nil {
		return err
	}
	effectsByID := make(map[int32]itemEffectRow, len(effects))
	for _, effect := range effects {
		effectsByID[effect.ID] = effect
	}
	effectsByItemID := make(map[int32][]itemEffectRow)
	for _, link := range links {
		if effect, ok := effectsByID[link.ItemEffectID]; ok {
			effectsByItemID[link.ItemID] = append(effectsByItemID[link.ItemID], effect)
		}
	}
	bm := map[int32]itemBaseRow{}
	for _, x := range bases {
		bm[x.ID] = x
	}
	iconTextures := make(map[int32]string, len(out.SpellIcons))
	for _, icon := range out.SpellIcons {
		iconTextures[icon.ID] = icon.TextureFilename
	}
	pointsByItemLevel := make(map[int32]randPropPointsRow, len(randPropPoints))
	for _, points := range randPropPoints {
		pointsByItemLevel[points.ID] = points
	}
	sm := map[int32]itemSparseRow{}
	for _, x := range sparse {
		sm[x.ID] = x
		if _, ok := bm[x.ID]; !ok {
			out.Losses.MissingItemBaseIDs = append(out.Losses.MissingItemBaseIDs, x.ID)
		}
	}
	for _, b := range bases {
		x, ok := sm[b.ID]
		if !ok {
			out.Losses.MissingItemSparseIDs = append(out.Losses.MissingItemSparseIDs, b.ID)
			continue
		}
		r := database.WorldItemTemplate{Entry: b.ID, Class: b.ClassID, Subclass: b.SubclassID, Name: x.Display, Description: x.Description, Icon: iconTextures[b.IconFileDataID], Quality: x.OverallQualityID, Flags: at(x.Flags, 0), BuyPrice: x.BuyPrice, SellPrice: x.SellPrice, InventoryType: x.InventoryType, AllowableClass: x.AllowableClass, AllowableRace: at(x.AllowableRace, 0), ItemLevel: x.ItemLevel, RequiredLevel: x.RequiredLevel, RequiredSkill: x.RequiredSkill, RequiredSkillRank: x.RequiredSkillRank, RequiredSpell: x.RequiredAbility, RequiredHonorRank: x.RequiredPVPRank, RequiredReputationFaction: x.MinFactionID, RequiredReputationRank: x.MinReputation, MaxCount: x.MaxCount, Stackable: x.Stackable, ContainerSlots: x.ContainerSlots, Delay: x.ItemDelay, AmmoType: x.AmmunitionType, Bonding: x.Bonding, PageText: x.PageID, PageLanguage: x.LanguageID, PageMaterial: x.PageMaterialID, StartQuest: x.StartQuestID, LockID: x.LockID, Material: x.Material, Sheath: x.SheatheType, SetID: x.ItemSet, Duration: x.DurationInInventory, BagFamily: x.BagFamily, TotemCategory: x.TotemCategoryID, SocketColor1: at(x.SocketType, 0), SocketColor2: at(x.SocketType, 1), SocketColor3: at(x.SocketType, 2), SocketBonus: x.Socket_match_enchantment_ID, GemProperties: x.Gem_properties, ItemLimitCategory: x.LimitCategory, HolidayID: x.RequiredHoliday, AreaBound: at(x.ZoneBound, 0), MapBound: at(x.ZoneBound, 1)}
		if points, ok := pointsByItemLevel[x.ItemLevel]; ok {
			applyItemStats(&r, b, x, points)
		}
		for _, effect := range effectsByItemID[b.ID] {
			setItemEffect(&r, effect)
		}
		out.Items = append(out.Items, r)
	}
	sort.Slice(out.Items, func(i, j int) bool { return out.Items[i].Entry < out.Items[j].Entry })
	sort.Slice(out.Losses.MissingItemSparseIDs, func(i, j int) bool { return out.Losses.MissingItemSparseIDs[i] < out.Losses.MissingItemSparseIDs[j] })
	sort.Slice(out.Losses.MissingItemBaseIDs, func(i, j int) bool { return out.Losses.MissingItemBaseIDs[i] < out.Losses.MissingItemBaseIDs[j] })
	out.Losses.MissingItemSparseCount = len(out.Losses.MissingItemSparseIDs)
	out.Losses.MissingItemBaseCount = len(out.Losses.MissingItemBaseIDs)
	return nil
}

type traitTreeRow struct {
	ID, TraitSystemID int32
}
type traitNodeRow struct {
	ID, TraitTreeID, PosX, PosY int32
}
type traitNodeEntryRow struct {
	ID, TraitDefinitionID, MaxRanks int32
}
type traitDefinitionRow struct {
	ID, SpellID int32
}
type traitEdgeRow struct {
	ID, LeftTraitNodeID, RightTraitNodeID, Type int32
}
type traitNodeXEntryRow struct {
	ID, TraitNodeID, TraitNodeEntryID, Index int32
}
type traitNodeGroupRow struct {
	ID, TraitTreeID int32
}
type traitNodeGroupXNodeRow struct {
	ID, TraitNodeGroupID, TraitNodeID, Index int32
}
type traitNodeGroupDisplayInfoRow struct {
	ID, TraitNodeGroupID, SkillLineID, OrderIndex, TraitTreeID int32
}
type skillLineXTraitTreeRow struct {
	ID, SkillLineID, TraitTreeID, Variant int32
}
type skillLineRow struct {
	ID              int32
	DisplayName     string `json:"DisplayName_lang"`
	SpellIconFileID int32
}
type talentTrees struct {
	Classes               map[int32]talentClass `json:"classes"`
	Pets                  map[int32]talentClass `json:"pets,omitempty"`
	LegacyTrees           []legacyTalentTree    `json:"legacyTrees,omitempty"`
	LegacyMaxPoints       int32                 `json:"legacyMaxPoints,omitempty"`
	LegacyPointsPerColumn int32                 `json:"legacyPointsPerColumn,omitempty"`
}
type legacyTalentTree struct {
	ID         int32               `json:"id"`
	Name       string              `json:"name"`
	OrderIndex int32               `json:"orderIndex"`
	Talents    []legacyTalentEntry `json:"talents"`
}
type legacyTalentEntry struct {
	ID                 int32                     `json:"id"`
	TraitNodeEntryIDs  []int32                   `json:"traitNodeEntryIDs,omitempty"`
	Name               string                    `json:"name"`
	ColumnIndex        int32                     `json:"columnIndex"`
	RowIndex           int32                     `json:"rowIndex"`
	MaxRank            int32                     `json:"maxRank"`
	TabIndex           int32                     `json:"tabIndex"`
	SpellRanks         []int32                   `json:"spellRanks"`
	RankEffectPoints   [][]talentRankEffectPoint `json:"rankEffectPoints,omitempty"`
	PrereqTalent       []int32                   `json:"prereqTalent,omitempty"`
	PrereqAnyTalent    []int32                   `json:"prereqAnyTalent,omitempty"`
	VisualPrereqTalent []int32                   `json:"visualPrereqTalent,omitempty"`
	IconTexture        string                    `json:"iconTexture"`
}
type talentClass struct {
	Tabs []talentTab `json:"tabs"`
}
type talentTab struct {
	ID             int32         `json:"id"`
	Name           string        `json:"name"`
	BackgroundFile string        `json:"backgroundFile"`
	OrderIndex     int32         `json:"orderIndex"`
	SpellIconID    int32         `json:"spellIconID"`
	IconTexture    string        `json:"iconTexture"`
	Talents        []talentEntry `json:"talents"`
}
type talentEntry struct {
	ID                 int32                     `json:"id"`
	TraitNodeEntryIDs  []int32                   `json:"traitNodeEntryIDs,omitempty"`
	Name               string                    `json:"name"`
	TierID             int32                     `json:"tierID"`
	ColumnIndex        int32                     `json:"columnIndex"`
	MaxRank            int32                     `json:"maxRank"`
	TabIndex           int32                     `json:"tabIndex"`
	SpellRanks         []int32                   `json:"spellRanks"`
	RankEffectPoints   [][]talentRankEffectPoint `json:"rankEffectPoints,omitempty"`
	PrereqTalent       []int32                   `json:"prereqTalent,omitempty"`
	PrereqAnyTalent    []int32                   `json:"prereqAnyTalent,omitempty"`
	VisualPrereqTalent []int32                   `json:"visualPrereqTalent,omitempty"`
	PrereqRank         []int32                   `json:"prereqRank,omitempty"`
	IconTexture        string                    `json:"iconTexture"`
}

var foreverLegacyTreeInfo = map[int32]struct {
	Name       string
	OrderIndex int32
}{
	1187: {Name: "Professions", OrderIndex: 0},
	1188: {Name: "Adventure", OrderIndex: 1},
	1189: {Name: "Resourcefulness", OrderIndex: 2},
}

const (
	foreverLegacyTraitSystemID   = 45
	foreverLegacyMaxPoints       = 16
	foreverLegacyPointsPerColumn = 5
)

var foreverTalentBackgroundsByClass = map[int32][]string{
	1:  {"WarriorArms", "WarriorFury", "WarriorProtection"},
	2:  {"PaladinHoly", "PaladinProtection", "PaladinCombat"},
	3:  {"HunterBeastMastery", "HunterMarksmanship", "HunterSurvival"},
	4:  {"RogueAssassination", "RogueCombat", "RogueSubtlety"},
	5:  {"PriestDiscipline", "PriestHoly", "PriestShadow"},
	7:  {"ShamanElementalCombat", "ShamanEnhancement", "ShamanRestoration"},
	8:  {"MageArcane", "MageFire", "MageFrost"},
	9:  {"WarlockCurses", "WarlockSummoning", "WarlockDestruction"},
	11: {"DruidBalance", "DruidFeralCombat", "DruidRestoration"},
}

// ForeverTalentBackgroundNames returns every classic talent-tree background
// name referenced by the Forever talent conversion.
func ForeverTalentBackgroundNames() []string {
	var names []string
	for _, backgrounds := range foreverTalentBackgroundsByClass {
		names = append(names, backgrounds...)
	}
	sort.Strings(names)
	return names
}

var foreverClassBySkillLine = map[int32]int32{
	26: 1, 184: 2, 50: 3, 38: 4, 613: 5,
	373: 7, 237: 8, 354: 9, 574: 11,
}

func convertTalents(dir string, out *Import) error {
	rankCurves, err := readTalentRankCurves(dir, out.SpellEffects)
	if err != nil {
		return err
	}
	trees, err := readRows[traitTreeRow](dir, "TraitTree")
	if err != nil {
		return err
	}
	nodes, err := readRows[traitNodeRow](dir, "TraitNode")
	if err != nil {
		return err
	}
	entries, err := readRows[traitNodeEntryRow](dir, "TraitNodeEntry")
	if err != nil {
		return err
	}
	definitions, err := readRows[traitDefinitionRow](dir, "TraitDefinition")
	if err != nil {
		return err
	}
	edges, err := readRows[traitEdgeRow](dir, "TraitEdge")
	if err != nil {
		return err
	}
	nodeEntries, err := readRows[traitNodeXEntryRow](dir, "TraitNodeXTraitNodeEntry")
	if err != nil {
		return err
	}
	groups, err := readRows[traitNodeGroupRow](dir, "TraitNodeGroup")
	if err != nil {
		return err
	}
	groupNodes, err := readRows[traitNodeGroupXNodeRow](dir, "TraitNodeGroupXTraitNode")
	if err != nil {
		return err
	}
	displays, err := readRows[traitNodeGroupDisplayInfoRow](dir, "TraitNodeGroupDisplayInfo")
	if err != nil {
		return err
	}
	skillTrees, err := readRows[skillLineXTraitTreeRow](dir, "SkillLineXTraitTree")
	if err != nil {
		return err
	}
	skillLines, err := readRows[skillLineRow](dir, "SkillLine")
	if err != nil {
		return err
	}

	treeIDs := make(map[int32]bool, len(trees))
	for _, row := range trees {
		treeIDs[row.ID] = true
	}
	classByTree := map[int32]int32{}
	treeByClass := map[int32]int32{}
	for _, row := range skillTrees {
		classID, ok := foreverClassBySkillLine[row.SkillLineID]
		if !ok || !treeIDs[row.TraitTreeID] {
			continue
		}
		if existing := classByTree[row.TraitTreeID]; existing != 0 && existing != classID {
			return fmt.Errorf("trait tree %d maps to classes %d and %d", row.TraitTreeID, existing, classID)
		}
		if existing := treeByClass[classID]; existing != 0 && existing != row.TraitTreeID {
			return fmt.Errorf("class %d maps to trait trees %d and %d", classID, existing, row.TraitTreeID)
		}
		classByTree[row.TraitTreeID] = classID
		treeByClass[classID] = row.TraitTreeID
	}

	nodeByID := make(map[int32]traitNodeRow, len(nodes))
	for _, row := range nodes {
		nodeByID[row.ID] = row
	}
	entryByID := make(map[int32]traitNodeEntryRow, len(entries))
	for _, row := range entries {
		entryByID[row.ID] = row
	}
	definitionByID := make(map[int32]traitDefinitionRow, len(definitions))
	for _, row := range definitions {
		definitionByID[row.ID] = row
	}
	groupByID := make(map[int32]traitNodeGroupRow, len(groups))
	for _, row := range groups {
		groupByID[row.ID] = row
	}
	skillLineByID := make(map[int32]skillLineRow, len(skillLines))
	for _, row := range skillLines {
		skillLineByID[row.ID] = row
	}

	nodeEntriesByNode := map[int32][]traitNodeXEntryRow{}
	for _, row := range nodeEntries {
		nodeEntriesByNode[row.TraitNodeID] = append(nodeEntriesByNode[row.TraitNodeID], row)
	}
	for nodeID := range nodeEntriesByNode {
		sort.Slice(nodeEntriesByNode[nodeID], func(i, j int) bool {
			a, b := nodeEntriesByNode[nodeID][i], nodeEntriesByNode[nodeID][j]
			if a.Index != b.Index {
				return a.Index < b.Index
			}
			return a.ID < b.ID
		})
	}
	nodesByGroup := map[int32][]traitNodeGroupXNodeRow{}
	for _, row := range groupNodes {
		nodesByGroup[row.TraitNodeGroupID] = append(nodesByGroup[row.TraitNodeGroupID], row)
	}
	for groupID := range nodesByGroup {
		sort.Slice(nodesByGroup[groupID], func(i, j int) bool {
			a, b := nodesByGroup[groupID][i], nodesByGroup[groupID][j]
			if a.Index != b.Index {
				return a.Index < b.Index
			}
			return a.ID < b.ID
		})
	}

	names := map[int32]string{}
	spellIconIDs := map[int32]int32{}
	iconTextures := map[int32]string{}
	for i := range out.Spells {
		names[out.Spells[i].SpellID] = out.Spells[i].Name
		spellIconIDs[out.Spells[i].SpellID] = out.Spells[i].SpellIconID
	}
	for _, icon := range out.SpellIcons {
		iconTextures[icon.ID] = icon.TextureFilename
	}

	// TraitEdge direction is LeftTraitNodeID (parent) to RightTraitNodeID
	// (child). Type 0 is visual-only, type 2 means any incoming sufficient edge
	// unlocks the child, and type 3 requires every incoming edge.

	tree := talentTrees{Classes: map[int32]talentClass{}, Pets: map[int32]talentClass{}}
	sort.Slice(displays, func(i, j int) bool {
		a, b := displays[i], displays[j]
		if classByTree[a.TraitTreeID] != classByTree[b.TraitTreeID] {
			return classByTree[a.TraitTreeID] < classByTree[b.TraitTreeID]
		}
		if a.OrderIndex != b.OrderIndex {
			return a.OrderIndex < b.OrderIndex
		}
		return a.ID < b.ID
	})
	for _, display := range displays {
		classID := classByTree[display.TraitTreeID]
		if classID == 0 {
			continue
		}
		group, ok := groupByID[display.TraitNodeGroupID]
		if !ok || group.TraitTreeID != display.TraitTreeID {
			return fmt.Errorf("trait display %d has invalid group %d for tree %d", display.ID, display.TraitNodeGroupID, display.TraitTreeID)
		}
		skillLine, ok := skillLineByID[display.SkillLineID]
		if !ok {
			return fmt.Errorf("trait display %d references missing skill line %d", display.ID, display.SkillLineID)
		}

		members := nodesByGroup[group.ID]
		xs := make([]int32, 0, len(members))
		ys := make([]int32, 0, len(members))
		for _, member := range members {
			node, ok := nodeByID[member.TraitNodeID]
			if !ok || node.TraitTreeID != display.TraitTreeID {
				return fmt.Errorf("trait group %d references invalid node %d for tree %d", group.ID, member.TraitNodeID, display.TraitTreeID)
			}
			xs = append(xs, node.PosX)
			ys = append(ys, node.PosY)
		}
		members = filterTraitTalentGridMembers(members, nodeByID)
		xs = xs[:0]
		ys = ys[:0]
		for _, member := range members {
			node := nodeByID[member.TraitNodeID]
			xs = append(xs, node.PosX)
			ys = append(ys, node.PosY)
		}
		columns := compactTraitCoordinates(xs)
		tiers := compactTraitCoordinates(ys)
		backgrounds := foreverTalentBackgroundsByClass[classID]
		if display.OrderIndex < 0 || int(display.OrderIndex) >= len(backgrounds) {
			return fmt.Errorf("trait display %d has invalid background index %d for class %d", display.ID, display.OrderIndex, classID)
		}
		tab := talentTab{
			ID: display.ID, Name: skillLine.DisplayName, BackgroundFile: backgrounds[display.OrderIndex], OrderIndex: display.OrderIndex,
			SpellIconID: skillLine.SpellIconFileID, IconTexture: iconTextures[skillLine.SpellIconFileID],
			Talents: []talentEntry{},
		}
		for _, member := range members {
			node := nodeByID[member.TraitNodeID]
			links := nodeEntriesByNode[node.ID]
			if len(links) == 0 {
				continue
			}
			entryIDs := make([]int32, 0, len(links))
			var primary traitNodeEntryRow
			for _, link := range links {
				entry, ok := entryByID[link.TraitNodeEntryID]
				if !ok {
					return fmt.Errorf("trait node %d references missing entry %d", node.ID, link.TraitNodeEntryID)
				}
				if len(entryIDs) == 0 {
					primary = entry
				}
				entryIDs = append(entryIDs, entry.ID)
			}
			definition, ok := definitionByID[primary.TraitDefinitionID]
			if !ok || definition.SpellID == 0 || primary.MaxRanks <= 0 {
				continue
			}
			spellRanks := make([]int32, primary.MaxRanks)
			for i := range spellRanks {
				spellRanks[i] = definition.SpellID
			}
			rankPoints, err := rankCurves.evaluate(definition, primary.MaxRanks)
			if err != nil {
				return err
			}
			tab.Talents = append(tab.Talents, talentEntry{
				ID: node.ID, TraitNodeEntryIDs: entryIDs, Name: names[definition.SpellID],
				TierID: tiers[node.PosY], ColumnIndex: columns[node.PosX], MaxRank: primary.MaxRanks,
				SpellRanks: spellRanks, RankEffectPoints: rankPoints, IconTexture: iconTextures[spellIconIDs[definition.SpellID]],
			})
		}

		talentIndex := make(map[int32]int, len(tab.Talents))
		for i := range tab.Talents {
			talentIndex[tab.Talents[i].ID] = i
		}
		for _, edge := range edges {
			if _, ok := talentIndex[edge.LeftTraitNodeID]; !ok {
				continue
			}
			targetIndex, ok := talentIndex[edge.RightTraitNodeID]
			if !ok {
				continue
			}
			target := &tab.Talents[targetIndex]
			switch edge.Type {
			case 0:
				target.VisualPrereqTalent = appendUniqueInt32(target.VisualPrereqTalent, edge.LeftTraitNodeID)
			case 2:
				target.PrereqAnyTalent = appendUniqueInt32(target.PrereqAnyTalent, edge.LeftTraitNodeID)
			case 3:
				target.PrereqTalent = appendUniqueInt32(target.PrereqTalent, edge.LeftTraitNodeID)
			}
		}
		for i := range tab.Talents {
			sort.Slice(tab.Talents[i].PrereqTalent, func(a, b int) bool { return tab.Talents[i].PrereqTalent[a] < tab.Talents[i].PrereqTalent[b] })
			sort.Slice(tab.Talents[i].PrereqAnyTalent, func(a, b int) bool { return tab.Talents[i].PrereqAnyTalent[a] < tab.Talents[i].PrereqAnyTalent[b] })
			sort.Slice(tab.Talents[i].VisualPrereqTalent, func(a, b int) bool {
				return tab.Talents[i].VisualPrereqTalent[a] < tab.Talents[i].VisualPrereqTalent[b]
			})
		}
		sort.Slice(tab.Talents, func(i, j int) bool {
			a, b := tab.Talents[i], tab.Talents[j]
			if a.TierID != b.TierID {
				return a.TierID < b.TierID
			}
			if a.ColumnIndex != b.ColumnIndex {
				return a.ColumnIndex < b.ColumnIndex
			}
			return a.ID < b.ID
		})
		for i := range tab.Talents {
			tab.Talents[i].TabIndex = int32(i)
		}
		class := tree.Classes[classID]
		class.Tabs = append(class.Tabs, tab)
		tree.Classes[classID] = class
	}

	for _, treeRow := range trees {
		info, ok := foreverLegacyTreeInfo[treeRow.ID]
		if !ok || treeRow.TraitSystemID != foreverLegacyTraitSystemID {
			continue
		}
		legacy, err := convertLegacyTalentTree(
			treeRow.ID, info.Name, info.OrderIndex, nodes, nodeEntriesByNode,
			entryByID, definitionByID, edges, names, spellIconIDs, iconTextures, rankCurves,
		)
		if err != nil {
			return err
		}
		if len(legacy.Talents) > 0 {
			tree.LegacyTrees = append(tree.LegacyTrees, legacy)
		}
	}
	if len(tree.LegacyTrees) > 0 {
		sort.Slice(tree.LegacyTrees, func(i, j int) bool { return tree.LegacyTrees[i].OrderIndex < tree.LegacyTrees[j].OrderIndex })
		tree.LegacyMaxPoints = foreverLegacyMaxPoints
		tree.LegacyPointsPerColumn = foreverLegacyPointsPerColumn
	}

	out.TalentTrees, err = json.Marshal(tree)
	return err
}

func convertLegacyTalentTree(
	treeID int32,
	name string,
	orderIndex int32,
	nodes []traitNodeRow,
	nodeEntriesByNode map[int32][]traitNodeXEntryRow,
	entryByID map[int32]traitNodeEntryRow,
	definitionByID map[int32]traitDefinitionRow,
	edges []traitEdgeRow,
	names map[int32]string,
	spellIconIDs map[int32]int32,
	iconTextures map[int32]string,
	rankCurves *talentRankCurves,
) (legacyTalentTree, error) {
	members := make([]traitNodeRow, 0)
	xs := make([]int32, 0)
	ys := make([]int32, 0)
	for _, node := range nodes {
		if node.TraitTreeID != treeID {
			continue
		}
		members = append(members, node)
		xs = append(xs, node.PosX)
		ys = append(ys, node.PosY)
	}
	columns := compactTraitCoordinates(xs)
	rows := compactTraitCoordinates(ys)
	legacy := legacyTalentTree{ID: treeID, Name: name, OrderIndex: orderIndex, Talents: []legacyTalentEntry{}}
	for _, node := range members {
		links := nodeEntriesByNode[node.ID]
		if len(links) == 0 {
			continue
		}
		entryIDs := make([]int32, 0, len(links))
		var primary traitNodeEntryRow
		for _, link := range links {
			entry, ok := entryByID[link.TraitNodeEntryID]
			if !ok {
				return legacyTalentTree{}, fmt.Errorf("legacy trait node %d references missing entry %d", node.ID, link.TraitNodeEntryID)
			}
			if len(entryIDs) == 0 {
				primary = entry
			}
			entryIDs = append(entryIDs, entry.ID)
		}
		definition, ok := definitionByID[primary.TraitDefinitionID]
		if !ok || definition.SpellID == 0 || primary.MaxRanks <= 0 {
			continue
		}
		talentName := names[definition.SpellID]
		if talentName == "" || strings.EqualFold(talentName, "Unknown") {
			continue
		}
		spellRanks := make([]int32, primary.MaxRanks)
		for i := range spellRanks {
			spellRanks[i] = definition.SpellID
		}
		rankPoints, err := rankCurves.evaluate(definition, primary.MaxRanks)
		if err != nil {
			return legacyTalentTree{}, err
		}
		legacy.Talents = append(legacy.Talents, legacyTalentEntry{
			ID: node.ID, TraitNodeEntryIDs: entryIDs, Name: talentName,
			ColumnIndex: columns[node.PosX], RowIndex: rows[node.PosY], MaxRank: primary.MaxRanks,
			SpellRanks: spellRanks, RankEffectPoints: rankPoints, IconTexture: iconTextures[spellIconIDs[definition.SpellID]],
		})
	}

	talentIndex := make(map[int32]int, len(legacy.Talents))
	for i := range legacy.Talents {
		talentIndex[legacy.Talents[i].ID] = i
	}
	for _, edge := range edges {
		if _, ok := talentIndex[edge.LeftTraitNodeID]; !ok {
			continue
		}
		targetIndex, ok := talentIndex[edge.RightTraitNodeID]
		if !ok {
			continue
		}
		target := &legacy.Talents[targetIndex]
		switch edge.Type {
		case 0:
			target.VisualPrereqTalent = appendUniqueInt32(target.VisualPrereqTalent, edge.LeftTraitNodeID)
		case 2:
			target.PrereqAnyTalent = appendUniqueInt32(target.PrereqAnyTalent, edge.LeftTraitNodeID)
		case 3:
			target.PrereqTalent = appendUniqueInt32(target.PrereqTalent, edge.LeftTraitNodeID)
		}
	}
	sort.Slice(legacy.Talents, func(i, j int) bool {
		a, b := legacy.Talents[i], legacy.Talents[j]
		if a.ColumnIndex != b.ColumnIndex {
			return a.ColumnIndex < b.ColumnIndex
		}
		if a.RowIndex != b.RowIndex {
			return a.RowIndex < b.RowIndex
		}
		return a.ID < b.ID
	})
	for i := range legacy.Talents {
		legacy.Talents[i].TabIndex = int32(i)
		sort.Slice(legacy.Talents[i].PrereqTalent, func(a, b int) bool { return legacy.Talents[i].PrereqTalent[a] < legacy.Talents[i].PrereqTalent[b] })
		sort.Slice(legacy.Talents[i].PrereqAnyTalent, func(a, b int) bool {
			return legacy.Talents[i].PrereqAnyTalent[a] < legacy.Talents[i].PrereqAnyTalent[b]
		})
		sort.Slice(legacy.Talents[i].VisualPrereqTalent, func(a, b int) bool {
			return legacy.Talents[i].VisualPrereqTalent[a] < legacy.Talents[i].VisualPrereqTalent[b]
		})
	}
	return legacy, nil
}

func appendUniqueInt32(values []int32, value int32) []int32 {
	for _, existing := range values {
		if existing == value {
			return values
		}
	}
	return append(values, value)
}

const (
	traitTalentGridColumns int32 = 4
	traitTalentGridRows    int32 = 7
)

// filterTraitTalentGridMembers removes legacy nodes that remain in modern
// Trait groups outside the class talent grid. These nodes otherwise
// create invisible fifth columns or eighth rows after coordinate compaction.
func filterTraitTalentGridMembers(members []traitNodeGroupXNodeRow, nodes map[int32]traitNodeRow) []traitNodeGroupXNodeRow {
	xs := make([]int32, 0, len(members))
	ys := make([]int32, 0, len(members))
	for _, member := range members {
		node, ok := nodes[member.TraitNodeID]
		if !ok {
			continue
		}
		xs = append(xs, node.PosX)
		ys = append(ys, node.PosY)
	}
	columns := compactTraitCoordinates(xs)
	tiers := compactTraitCoordinates(ys)

	filtered := make([]traitNodeGroupXNodeRow, 0, len(members))
	for _, member := range members {
		node, ok := nodes[member.TraitNodeID]
		if !ok {
			continue
		}
		if columns[node.PosX] >= traitTalentGridColumns || tiers[node.PosY] >= traitTalentGridRows {
			continue
		}
		filtered = append(filtered, member)
	}
	return filtered
}

func compactTraitCoordinates(values []int32) map[int32]int32 {
	sorted := append([]int32(nil), values...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
	out := make(map[int32]int32, len(sorted))
	var cluster int32 = -1
	var previous int32
	for i, value := range sorted {
		if i == 0 || value-previous > 50 {
			cluster++
		}
		out[value] = cluster
		previous = value
	}
	return out
}

func nonzero(s []int32) []int32 {
	out := make([]int32, 0, len(s))
	for _, v := range s {
		if v == 0 {
			break
		}
		out = append(out, v)
	}
	return out
}

type castTimeRow struct{ ID, Base, Minimum int32 }
type durationRow struct{ ID, Duration, MaxDuration int32 }
type rangeRow struct {
	ID, Flags          int32
	RangeMin, RangeMax []float32
	Name               string `json:"DisplayName_lang"`
}
type categoryRow struct {
	ID, Flags, UsesPerWeek                   int32
	Name                                     string `json:"Name_lang"`
	MaxCharges, ChargeRecoveryTime, TypeMask int32
}
type radiusRow struct {
	ID                                           int32
	Radius, RadiusPerLevel, RadiusMin, RadiusMax float32
}
type focusRow struct {
	ID   int32
	Name string `json:"Name_lang"`
}
type descRow struct {
	ID        int32
	Variables string
}

func convertMetadata(dir string, out *Import) error {
	a, e := readRows[castTimeRow](dir, "SpellCastTimes")
	if e != nil {
		return e
	}
	for _, x := range a {
		out.SpellCastTimes = append(out.SpellCastTimes, SpellCastTime(x))
	}
	b, e := readRows[durationRow](dir, "SpellDuration")
	if e != nil {
		return e
	}
	for _, x := range b {
		out.SpellDurations = append(out.SpellDurations, SpellDuration(x))
	}
	c, e := readRows[rangeRow](dir, "SpellRange")
	if e != nil {
		return e
	}
	for _, x := range c {
		out.SpellRanges = append(out.SpellRanges, SpellRange{x.ID, floatAt(x.RangeMin, 0), floatAt(x.RangeMax, 0), x.Flags, x.Name})
	}
	d, e := readRows[categoryRow](dir, "SpellCategory")
	if e != nil {
		return e
	}
	for _, x := range d {
		out.SpellCategories = append(out.SpellCategories, SpellCategory(x))
	}
	f, e := readRows[radiusRow](dir, "SpellRadius")
	if e != nil {
		return e
	}
	for _, x := range f {
		out.SpellRadii = append(out.SpellRadii, SpellRadius(x))
	}
	g, e := readRows[focusRow](dir, "SpellFocusObject")
	if e != nil {
		return e
	}
	for _, x := range g {
		out.SpellFocusObjects = append(out.SpellFocusObjects, SpellFocusObject(x))
	}
	h, e := readRows[descRow](dir, "SpellDescriptionVariables")
	if e != nil {
		return e
	}
	for _, x := range h {
		out.SpellDescriptionVariables = append(out.SpellDescriptionVariables, SpellDescriptionVariables(x))
	}
	return nil
}
func floatAt(s []float32, i int) float32 {
	if i < len(s) {
		return s[i]
	}
	return 0
}

type enchantRow struct {
	ID, Charges                                                               int32
	Effect, EffectPointsMin, EffectArg                                        []int32
	Name                                                                      string `json:"Name_lang"`
	ItemVisual, Flags, RequiredSkillID, RequiredSkillRank, MinLevel, MaxLevel int32
}

func convertEnchantments(dir string, out *Import) error {
	rows, e := readRows[enchantRow](dir, "SpellItemEnchantment")
	if e != nil {
		return e
	}
	for _, x := range rows {
		var r Enchantment
		r.ID = x.ID
		r.Charges = x.Charges
		r.Name = x.Name
		r.ItemVisual = x.ItemVisual
		r.Flags = x.Flags
		r.RequiredSkillID = x.RequiredSkillID
		r.RequiredSkillRank = x.RequiredSkillRank
		r.MinLevel = x.MinLevel
		r.MaxLevel = x.MaxLevel
		for i := 0; i < 3; i++ {
			r.Effect[i] = at(x.Effect, i)
			r.EffectPointsMin[i] = at(x.EffectPointsMin, i)
			r.EffectArg[i] = at(x.EffectArg, i)
		}
		out.Enchantments = append(out.Enchantments, r)
	}
	return nil
}

type itemSetRow struct {
	ID                               int32
	Name                             string `json:"Name_lang"`
	RequiredSkill, RequiredSkillRank int32
	ItemID                           []int32
}

func convertItemSets(dir string, out *Import) error {
	rows, e := readRows[itemSetRow](dir, "ItemSet")
	if e != nil {
		return e
	}
	for _, x := range rows {
		out.ItemSets = append(out.ItemSets, ItemSet{ID: x.ID, Name: x.Name, RequiredSkill: x.RequiredSkill, RequiredSkillRank: x.RequiredSkillRank, ItemIDs: nonzero(x.ItemID)})
	}
	return nil
}
