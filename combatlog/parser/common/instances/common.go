package instances

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/armory"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/instancehook"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/overviewmetrics"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/loot"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/participants"
	"github.com/Emyrk/chronicle/combatlog/parser/common/raidgroups"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/common/vehicles"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realm"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
)

// UnknownUnit represents an unresolved entry observed in this instance.
type UnknownUnit struct {
	Name    string      `json:"name"`
	Count   int         `json:"count"`
	Samples []guid.GUID `json:"samples,omitempty"`
}

type FinalizedInstance struct {
	Realm          *realm.Info
	Versions       map[string]string
	RecorderGUID   *guid.GUID
	Encounters     []encounter.Encounter
	Guilds         *armory.Tracker
	Loot           *loot.LootTracker
	Participants   *participants.Tracker
	Rankings       *rankings.RankingsResult
	Overview       overviewmetrics.Summary
	PlayerCounters map[guid.GUID]map[string]int32
	// RankingRules carries the eligibility rules (level range, etc.) for this instance.
	// Nil if this instance has no ranking configuration.
	RankingRules *rankings.Rankings
	// UnknownUnits groups unresolved entries by name, unique spawn count and samples.
	UnknownUnits map[uint32]UnknownUnit
	// PersistedUnits contains every nonzero GUID observed in this instance,
	// including passive references and messages outside retained encounters.
	PersistedUnits     []guid.GUID
	UnitCategories     map[guid.GUID]unitdb.Category
	VehicleMetadata    vehicles.Metadata
	RaidGroupSnapshots []raidgroups.InstanceSnapshot
}

type InstanceCategory string

const (
	InstanceCategoryDungeon InstanceCategory = "dungeon"
	InstanceCategoryRaid    InstanceCategory = "raid"
)

func (c InstanceCategory) Valid() bool {
	return c == InstanceCategoryDungeon || c == InstanceCategoryRaid
}

// RankingEncounterSet groups encounters that can be selected together on rankings pages.
// The set with an empty ID is the default and is omitted from URLs.
type RankingEncounterSet struct {
	ID         string
	Label      string
	Encounters []string
}

type CommonFactory struct {
	// ReentryGap splits visits to instances without speedrun rules. Zero keeps all visits together.
	ReentryGap time.Duration
	// EncounterVariant classifies finalized outcomes; empty preserves unknown history.
	EncounterVariant func(*encounter.Encounter, database.WoWFlavor, []instancehook.Preprocessor) string

	// VariantAuraSpells selects player auras to observe through the shared tracker.
	VariantAuraSpells []int32
	// VariantBossAuraSpells selects boss-target auras by creature entry.
	VariantBossAuraSpells map[uint32][]int32

	Name      string
	Category  InstanceCategory
	MultiZone bool

	// NameFromZone allows changing the instance name from metadata available on
	// the zone event. It runs when the Hookable is created, before fights are parsed.
	NameFromZone func(context.Context, zone.Zone, database.WoWFlavor) string

	// DerivedName creates a per-instance resolver that can change the name
	// dynamically based on fight data and the selected flavor.
	DerivedName func(database.WoWFlavor) *MultiInstanceZone
	// DerivedRankings maps derived instance names to their ranking configuration.
	// When set alongside DerivedName, each sub-instance gets its own independent
	// speedrun tracker. Keys must match the names used in DerivedName.
	DerivedRankings map[string]func(database.WoWFlavor) *rankings.Rankings
	// BossCount overrides the encounter count inferred from speedrun requirements.
	BossCount func(flavor database.WoWFlavor) *int
	// ProgressionBosses returns the ordered boss encounters used for progression.
	// When nil, canonical bosses are inferred from speedrun requirements.
	ProgressionBosses func(flavor database.WoWFlavor) []string
	// RankingEncounterSets returns named encounter groups for rankings pages.
	// The set with an empty ID is the default. When no default is configured,
	// ProgressionBosses is used as the default set.
	RankingEncounterSets func(flavor database.WoWFlavor) []RankingEncounterSet
	ZoneNames            []string
	// InstanceTypes restricts matching when the zone message includes explicit
	// instance metadata. Empty instance types preserve compatibility with older
	// log formats that only reported the zone name.
	InstanceTypes []string
	// MapIDs match localized or unexpected zone names. When exactly one is
	// known, it also fills a missing zone map ID for encounter persistence.
	MapIDs           []uint32
	Hostiles         func(flavor database.WoWFlavor) *identifier.Identifier
	FlavoredRankings func(flavor database.WoWFlavor) *rankings.Rankings
	// UseEncounterWindow selects messages that open or close a fight at its
	// explicit boundaries independently of hostile activity.
	UseEncounterWindow func(database.WoWFlavor, int32, messages.Message) bool
	// IgnoredEncounterBoundaries bypasses explicit start/end signals for encounters
	// whose server boundaries are unreliable. Normal hostile activity controls them.
	IgnoredEncounterBoundaries map[int32]struct{}
	// Preprocessors creates fresh message preprocessors for each parsed instance.
	Preprocessors func() []instancehook.Preprocessor
}

// MatchZone returns true if z matches any of the factory's zone names
// (case-insensitive) or, when present, one of the instance map IDs.
func (f *CommonFactory) MatchZone(z zone.Zone) bool {
	if len(f.InstanceTypes) > 0 && z.InstanceType != "" {
		if !z.IsInstance {
			return false
		}
		matched := false
		for _, instanceType := range f.InstanceTypes {
			if strings.EqualFold(z.InstanceType, instanceType) {
				matched = true
				break
			}
		}
		if !matched {
			return false
		}
	}

	for _, name := range f.ZoneNames {
		if strings.EqualFold(z.Name, name) {
			return true
		}
	}
	for _, mapID := range f.MapIDs {
		if z.MapID != 0 && z.MapID == mapID {
			return true
		}
	}
	return false
}

// New handles all the extra hooks
func (f *CommonFactory) New(ctx context.Context, logger *slog.Logger, db *unitdb.Units, z zone.Zone, flavor database.WoWFlavor) *Hookable {
	h := f.NewHookable(ctx, logger, db, z, flavor)
	if f.DerivedName != nil {
		h.derivedName = f.DerivedName(flavor)
	}
	if f.DerivedRankings != nil {
		h.initDerivedRankings(flavor, f.DerivedRankings)
	}
	return h
}
