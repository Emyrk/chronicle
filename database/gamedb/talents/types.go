// Package talents provides the TalentFetcher for loading and caching
// pre-computed talent tree data from the database.
package talents

// SpellRankChain is a dataset-local world_spell_chain relationship, not a name match.
type SpellRankChain struct {
	SpellID, PrevSpell, FirstSpell, Rank int32
}

// TalentTreeData is the top-level JSON structure keyed by class ID.
// Its JSON matches the frontend's TalentTreeJSON type exactly.
type TalentTreeData struct {
	// SpellRankChains is loaded alongside talent metadata, never accepted from its JSON.
	SpellRankChains []SpellRankChain `json:"-"`

	Classes               map[int32]ClassTalentData `json:"classes"`
	Pets                  map[int32]ClassTalentData `json:"pets,omitempty"`
	LegacyTrees           []LegacyTalentTreeData    `json:"legacyTrees,omitempty"`
	LegacyMaxPoints       int32                     `json:"legacyMaxPoints,omitempty"`
	LegacyPointsPerColumn int32                     `json:"legacyPointsPerColumn,omitempty"`
}

// LegacyTalentTreeData is one horizontal tree in Forever's account-wide Legacy system.
type LegacyTalentTreeData struct {
	ID         int32               `json:"id"`
	Name       string              `json:"name"`
	OrderIndex int32               `json:"orderIndex"`
	Talents    []LegacyTalentEntry `json:"talents"`
}

// LegacyTalentEntry is a node in a left-to-right Forever Legacy tree.
type LegacyTalentEntry struct {
	ID                 int32               `json:"id"`
	TraitNodeEntryIDs  []int32             `json:"traitNodeEntryIDs,omitempty"`
	Name               string              `json:"name"`
	ColumnIndex        int32               `json:"columnIndex"`
	RowIndex           int32               `json:"rowIndex"`
	MaxRank            int32               `json:"maxRank"`
	TabIndex           int32               `json:"tabIndex"`
	SpellRanks         []int32             `json:"spellRanks"`
	RankEffectPoints   [][]RankEffectPoint `json:"rankEffectPoints,omitempty"`
	PrereqTalent       []int32             `json:"prereqTalent,omitempty"`
	PrereqAnyTalent    []int32             `json:"prereqAnyTalent,omitempty"`
	VisualPrereqTalent []int32             `json:"visualPrereqTalent,omitempty"`
	IconTexture        string              `json:"iconTexture"`
}

// ClassTalentData holds the talent tabs (specs) for a single class.
type ClassTalentData struct {
	Tabs []TalentTabData `json:"tabs"`
}

// TalentTabData represents a single talent tree tab (e.g. "Arms" for Warrior).
type TalentTabData struct {
	ID             int32         `json:"id"`
	Name           string        `json:"name"`
	BackgroundFile string        `json:"backgroundFile"`
	OrderIndex     int32         `json:"orderIndex"`
	SpellIconID    int32         `json:"spellIconID"`
	IconTexture    string        `json:"iconTexture"`
	Talents        []TalentEntry `json:"talents"`
}

// RankEffectPoint is an absolute effective base-point override for one spell effect.
// RankEffectPoints[rank-1] only overrides listed effects, not level coefficients.
type RankEffectPoint struct {
	EffectIndex int32   `json:"effectIndex"`
	Value       float64 `json:"value"`
}

// TalentEntry represents a single talent within a tab.
type TalentEntry struct {
	ID                 int32               `json:"id"`
	TraitNodeEntryIDs  []int32             `json:"traitNodeEntryIDs,omitempty"`
	Name               string              `json:"name"`
	TierID             int32               `json:"tierID"`
	ColumnIndex        int32               `json:"columnIndex"`
	MaxRank            int32               `json:"maxRank"`
	TabIndex           int32               `json:"tabIndex"` // 0-based index within tab (sorted by tier, then column)
	SpellRanks         []int32             `json:"spellRanks"`
	RankEffectPoints   [][]RankEffectPoint `json:"rankEffectPoints,omitempty"`
	PrereqTalent       []int32             `json:"prereqTalent,omitempty"`
	PrereqAnyTalent    []int32             `json:"prereqAnyTalent,omitempty"`
	VisualPrereqTalent []int32             `json:"visualPrereqTalent,omitempty"`
	PrereqRank         []int32             `json:"prereqRank,omitempty"`
	IconTexture        string              `json:"iconTexture"`
}
