package chroniclesdk

import (
	"encoding/json"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

type PeriodMoment struct {
	Timestamp   time.Time       `json:"timestamp"`
	Reason      string          `json:"reason"`
	MessageType string          `json:"message_type,omitempty"`
	Message     json.RawMessage `json:"message,omitempty"`
}

// EndState describes how an activity period ended
type EndState string

const (
	EndStateSlain   EndState = "slain"   // Unit was killed
	EndStateReset   EndState = "reset"   // Unit left combat without dying
	EndStateTimeout EndState = "timeout" // Inactivity timeout
)

type ActivityPeriod struct {
	Start      *PeriodMoment `json:"start,omitempty"`
	End        *PeriodMoment `json:"end,omitempty"`
	LastActive *PeriodMoment `json:"last_active,omitempty"`
	EndState   EndState      `json:"end_state,omitempty"`
}

type GUIDString = guid.GUID

type WoWLogGroup struct {
	ID           uuid.UUID          `json:"id"`
	Owner        uuid.UUID          `json:"owner"`
	OwnerName    string             `json:"owner_name,omitempty"`
	CreatedAt    pgtype.Timestamptz `json:"created_at"`
	UpdatedAt    pgtype.Timestamptz `json:"updated_at"`
	LogType      string             `json:"log_type"`
	Format       string             `json:"format,omitempty"`
	Flavor       []string           `json:"flavor,omitempty"`
	UploadSource string             `json:"upload_source"`
	Unlisted     bool               `json:"unlisted"`

	Pinned         bool `json:"pinned,omitempty"`
	RawFilesPinned bool `json:"raw_files_pinned"`

	InvalidatedAt *time.Time `json:"invalidated_at,omitempty"`
	InvalidReason string     `json:"invalid_reason,omitempty"`

	Files            []WoWLogFile     `json:"files"`
	Artifacts        []WoWLogArtifact `json:"artifacts,omitempty"`
	ProcessingOutput json.RawMessage  `json:"processing_output,omitempty"`
	// ParsedBytes is the total size, in bytes, of the parsed combat-log event
	// streams (log_instance_events.events) for this log group. It does not
	// count against the owner's raw storage allowance.
	ParsedBytes int64 `json:"parsed_bytes"`
}

type UpdateRawFilesPinnedRequest struct {
	Pinned bool `json:"pinned"`
}

type WoWLogFile struct {
	ID                  uuid.UUID          `json:"id"`
	Owner               uuid.UUID          `json:"owner"`
	WowLogID            uuid.UUID          `json:"wow_log_id"`
	Hash                string             `json:"hash"`
	SizeBytes           int64              `json:"size_bytes"`
	MimeType            string             `json:"mime_type"`
	CompressedSizeBytes *int64             `json:"compressed_size_bytes,omitempty"`
	ContentEncoding     *string            `json:"content_encoding,omitempty"`
	CreatedAt           pgtype.Timestamptz `json:"created_at"`
	UpdatedAt           pgtype.Timestamptz `json:"updated_at"`
	StorageDeletedAt    pgtype.Timestamptz `json:"storage_deleted_at,omitempty"`
	Parts               []WoWLogFilePart   `json:"parts,omitempty"`
}

type WoWLogFilePart struct {
	ID                  uuid.UUID          `json:"id"`
	Sequence            int64              `json:"sequence"`
	SourceSequence      *int64             `json:"source_sequence,omitempty"`
	Hash                string             `json:"hash"`
	SizeBytes           int64              `json:"size_bytes"`
	CompressedSizeBytes *int64             `json:"compressed_size_bytes,omitempty"`
	ContentEncoding     *string            `json:"content_encoding,omitempty"`
	Artifact            *WoWLogArtifact    `json:"artifact,omitempty"`
	CreatedAt           pgtype.Timestamptz `json:"created_at"`
	FinalizedAt         pgtype.Timestamptz `json:"finalized_at"`
}

type WoWLogArtifact struct {
	ID               uuid.UUID          `json:"id"`
	LogGroupID       uuid.UUID          `json:"log_group_id"`
	LogFilePartID    *uuid.UUID         `json:"log_file_part_id,omitempty"`
	Kind             string             `json:"kind"`
	SchemaVersion    int32              `json:"schema_version"`
	Hash             string             `json:"hash"`
	SizeBytes        int64              `json:"size_bytes"`
	MimeType         string             `json:"mime_type"`
	ContentEncoding  *string            `json:"content_encoding,omitempty"`
	OriginalFilename *string            `json:"original_filename,omitempty"`
	StorageDeletedAt pgtype.Timestamptz `json:"storage_deleted_at,omitempty"`
	CreatedAt        pgtype.Timestamptz `json:"created_at"`
	UpdatedAt        pgtype.Timestamptz `json:"updated_at"`
}

type Guild struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

type VehicleControlMetadata struct {
	Intervals   []VehicleControlInterval   `json:"intervals,omitempty"`
	Diagnostics []VehicleControlDiagnostic `json:"diagnostics,omitempty"`
}

type VehicleControlInterval struct {
	SessionID       string     `json:"session_id,omitempty"`
	VehicleGUID     GUIDString `json:"vehicle_guid"`
	ControllerGUID  GUIDString `json:"controller_guid"`
	VehicleName     string     `json:"vehicle_name,omitempty"`
	ControllerName  string     `json:"controller_name,omitempty"`
	AssignedAtMs    int64      `json:"assigned_at_ms"`
	ReleasedAtMs    *int64     `json:"released_at_ms,omitempty"`
	AssignedOrdinal uint64     `json:"assigned_ordinal"`
	ReleaseReason   string     `json:"release_reason,omitempty"`
	InferredRelease bool       `json:"inferred_release,omitempty"`
}

type VehicleControlDiagnostic struct {
	Kind                 string      `json:"kind"`
	SessionID            string      `json:"session_id,omitempty"`
	TimestampMs          int64       `json:"timestamp_ms"`
	Ordinal              uint64      `json:"ordinal"`
	VehicleGUID          GUIDString  `json:"vehicle_guid"`
	ControllerGUID       GUIDString  `json:"controller_guid"`
	VehicleName          string      `json:"vehicle_name,omitempty"`
	ControllerName       string      `json:"controller_name,omitempty"`
	ActiveControllerGUID *GUIDString `json:"active_controller_guid,omitempty"`
}

// PositionCoordinateSpace describes how unit-position X/Y values map to artwork.
type PositionCoordinateSpace string

const (
	PositionCoordinateSpaceWorld           PositionCoordinateSpace = "world"
	PositionCoordinateSpaceUIMapNormalized PositionCoordinateSpace = "ui-map-normalized"
)

type WoWInstance struct {
	Repairs []EventRepairReceipt `json:"repairs,omitempty"`
	ID      uuid.UUID            `json:"id"`
	RealmID uuid.UUID            `json:"realm_id"`
	// DatasetID is the resolved game-data dataset for this instance's realm.
	// Frontends use it to fetch matching talent/spell data regardless of the
	// tenant domain serving the request. Only populated on the detail endpoint.
	DatasetID   *uuid.UUID `json:"dataset_id"`
	IconBaseURL string     `json:"icon_base_url,omitempty"`
	// Format is the log group's parse format (e.g. "1.12a-cc-addon").
	// Flavor is the server-mechanics tag set. Both come from the log group and
	// are only populated on the detail endpoint.
	Format                  string                  `json:"format,omitempty"`
	Flavor                  []string                `json:"flavor,omitempty"`
	RealmName               string                  `json:"realm_name,omitempty"`
	ServerName              string                  `json:"server_name,omitempty"`
	TenantName              string                  `json:"tenant_name,omitempty"`
	TenantSlug              string                  `json:"tenant_slug,omitempty"`
	TenantIncludeAll        bool                    `json:"tenant_include_in_all,omitempty"`
	OwnerAdsFree            bool                    `json:"owner_ads_free"`
	LogGroupID              uuid.UUID               `json:"log_group_id"`
	UploadSource            string                  `json:"upload_source"`
	Unlisted                bool                    `json:"unlisted"`
	Name                    string                  `json:"name"`
	Slug                    string                  `json:"slug"`
	StartTime               *time.Time              `json:"start_time,omitempty"`
	EndTime                 *time.Time              `json:"end_time,omitempty"`
	Guild                   *Guild                  `json:"guild,omitempty"`
	Capabilities            []string                `json:"capabilities"`
	PositionCoordinateSpace PositionCoordinateSpace `json:"position_coordinate_space,omitempty"`
	Versions                map[string]string       `json:"versions"`
	RecorderName            string                  `json:"recorder_name"`
	RecorderGUID            string                  `json:"recorder_guid"`
	DuplicateGroupID        *uuid.UUID              `json:"duplicate_group_id,omitempty"`
	DifficultyName          string                  `json:"difficulty_name"`
	MaxPlayers              int                     `json:"max_players"`
	DynamicDifficulty       int                     `json:"dynamic_difficulty"`
	Difficulties            []string                `json:"difficulties,omitempty"`
	MixedDifficulty         bool                    `json:"mixed_difficulty,omitempty"`
	InvalidatedAt           *time.Time              `json:"invalidated_at,omitempty"`
	InvalidReason           string                  `json:"invalid_reason,omitempty"`
	VehicleControlIntervals *VehicleControlMetadata `json:"vehicle_control_intervals,omitempty"`
}

// KillType represents the outcome of an encounter.
type KillType string

const (
	// KillTypeClean means all hostiles were killed - a complete victory.
	KillTypeClean KillType = "clean"
	// KillTypePartial means the boss was killed but adds remain alive.
	KillTypePartial KillType = "partial"
	// KillTypeWipe means the boss was not killed - raid wiped or reset.
	KillTypeWipe  KillType = "wipe"
	KillTypeReset KillType = "reset"
)

// EncounterVariantTooltipData is optional rich display metadata, never a ranking dimension.
type EncounterVariantTooltipData struct {
	Type  string  `json:"type"`
	Auras []int32 `json:"auras"`
}

type WoWEncounter struct {
	EncounterVariantTooltipData *EncounterVariantTooltipData `json:"encounter_variant_tooltip_data,omitempty"`
	// EncounterVariantTooltip is display-only and does not affect ranking identity.
	EncounterVariantTooltip string `json:"encounter_variant_tooltip,omitempty"`
	// EncounterVariant is absent for unclassified/legacy kills, which belong only to Combined.
	EncounterVariant string            `json:"encounter_variant,omitempty"`
	ID               uuid.UUID         `json:"id"`
	InstanceID       uuid.UUID         `json:"instance_id"`
	Boss             bool              `json:"boss"`
	Name             string            `json:"name"`
	MapID            int               `json:"map_id"`
	KillType         KillType          `json:"kill_type"`
	Remaining        []guid.GUID       `json:"remaining,omitempty"`
	StartTime        time.Time         `json:"start_time"`
	EndTime          time.Time         `json:"end_time"`
	Difficulty       string            `json:"difficulty"`
	InvalidatedAt    *time.Time        `json:"invalidated_at,omitempty"`
	InvalidReason    string            `json:"invalid_reason,omitempty"`
	RankingWindow    *WoWRankingWindow `json:"ranking_window,omitempty"`
}

// WoWRankingWindow marks the interval scored for boss rankings, relative to the
// original encounter start. Absent when the full encounter is scored.
type WoWRankingWindow struct {
	Basis         string `json:"basis"` // "selected-unit-activity" or "phase"
	StartOffsetMs int64  `json:"start_offset_ms"`
	EndOffsetMs   int64  `json:"end_offset_ms"`
	DurationMs    int64  `json:"duration_ms"`
}

type WoWEncounterWithHostiles struct {
	WoWEncounter
	Hostiles []WoWEncounterHostile `json:"hostiles"`
	Phases   []WoWEncounterPhase   `json:"phases,omitempty"`
}

type WoWEncounterHostile struct {
	ID      guid.GUID        `json:"id"`
	Boss    bool             `json:"boss"`
	Periods []ActivityPeriod `json:"periods"`
}

// WoWEncounterPhase represents a named sub-range within an encounter.
type WoWEncounterPhase struct {
	ID            uuid.UUID `json:"id"`
	Key           string    `json:"key"`
	Name          string    `json:"name"`
	Order         int       `json:"order"`
	StartOffsetMs int64     `json:"start_offset_ms"`
	EndOffsetMs   int64     `json:"end_offset_ms"`
	KillType      KillType  `json:"kill_type"`
}

type WoWLogGroupState struct {
	WoWLogGroup

	Status JobStatus `json:"status"`
}

type WoWParsedLogJobOutput struct {
	Complete         *time.Time                `json:"complete"`
	InstanceFailures map[string]string         `json:"instance_failures"`
	Instances        []WoWSimpleParsedInstance `json:"instances"`

	// Report contains detailed timing and performance metrics for the parse job.
	Report *LogParseReport `json:"report,omitempty"`
}

// LogParseReport contains detailed timing breakdown for a log parse job.
type LogParseReport struct {
	// Format is the log format used for parsing (e.g. "1.12a-cc-addon").
	Format string `json:"format,omitempty"`
	// Flavor is the resolved flavor tag set used for parsing.
	Flavor []string `json:"flavor,omitempty"`

	TotalDuration    Duration `json:"total_duration_ms"`
	LoadFileDuration Duration `json:"load_file_duration_ms"`
	ParseDuration    Duration `json:"parse_duration_ms"`
	FinalizeDuration Duration `json:"finalize_duration_ms"`
	DBInsertDuration Duration `json:"db_insert_duration_ms"`

	TotalLines int64 `json:"total_lines"`

	// Instances contains per-instance timing breakdown.
	Instances []InstanceReport `json:"instances,omitempty"`

	// ConsumerTimes contains timing for each consumer (encounter detection, etc.)
	ConsumerTimes map[string]Duration `json:"consumer_times,omitempty"`

	// MissedSpells maps spell IDs not found in the DBC to their lookup count and name.
	MissedSpells map[int32]MissedSpell `json:"missed_spells,omitempty"`

	// Identity contains all creatures/spells seen, populated only when identity_mode is enabled.
	Identity *IdentityReport `json:"identity,omitempty"`

	// CPUProfileAvailable indicates that an admin-requested parse CPU profile can be downloaded.
	CPUProfileAvailable bool `json:"cpu_profile_available,omitempty"`
}

// MissedSpell holds the count and name of a spell not found in the DBC.
type MissedSpell struct {
	Count int    `json:"count"`
	Name  string `json:"name,omitempty"`
}

// InstanceReport contains timing details for a single parsed instance.
type InstanceReport struct {
	Zone             string   `json:"zone,omitempty"`
	Name             string   `json:"name"`
	ParseDuration    Duration `json:"parse_duration_ms"`
	FinalizeDuration Duration `json:"finalize_duration_ms"`
	DBInsertDuration Duration `json:"db_insert_duration_ms"`
	EncounterCount   int      `json:"encounter_count"`
	// UnknownUnits groups finalized uncategorized GUIDs with valid, nonzero entry IDs.
	UnknownUnits map[uint32]UnknownUnit `json:"unknown_units,omitempty"`
	// TalentCoverage is absent on older reports or when combat stats are unavailable.
	TalentCoverage *TalentCoverageReport `json:"talent_coverage,omitempty"`
}

// TalentCoverageReport measures player-fight snapshots in retained encounters with
// combat stats, including trash and wipes. Pets and NPCs are excluded. A shortfall
// is diagnostic only: the player may genuinely have unspent points. Unknown levels
// cannot be checked for completeness. Percentages use PlayerFights as denominator.
type TalentCoverageReport struct {
	PlayerFights           int                   `json:"player_fights"`
	MissingSnapshots       int                   `json:"missing_snapshots"`
	IncompleteBuilds       int                   `json:"incomplete_builds"`
	UnknownLevelBuilds     int                   `json:"unknown_level_builds"`
	AffectedPlayers        int                   `json:"affected_players"`
	MissingSnapshotPercent float64               `json:"missing_snapshot_percent"`
	IncompleteBuildPercent float64               `json:"incomplete_build_percent"`
	Issues                 []TalentCoverageIssue `json:"issues,omitempty"`
}

// TalentCoverageIssue identifies an absent or short talent snapshot for one fight.
// Point counts are absent when no snapshot or no known player level is available.
type TalentCoverageIssue struct {
	EncounterID    uuid.UUID  `json:"encounter_id"`
	EncounterName  string     `json:"encounter_name"`
	PlayerGUID     GUIDString `json:"player_guid"`
	PlayerName     string     `json:"player_name"`
	Status         string     `json:"status"` // "missing_snapshot" or "incomplete_build"
	RecordedPoints *int       `json:"recorded_points,omitempty"`
	ExpectedPoints *int       `json:"expected_points,omitempty"`
	MissingPoints  *int       `json:"missing_points,omitempty"`
}

// UnknownUnit counts unique observed GUIDs within one finalized instance.
type UnknownUnit struct {
	Samples []string `json:"samples,omitempty"`
	Name    string   `json:"name"`
	Count   int      `json:"count"`
}

// IdentityReport contains finalized unit categories and spell diagnostics.
type IdentityReport struct {
	// PossibleHostilesGoCode is a review-required candidate scaffold, not a hostile classification.
	PossibleHostilesGoCode string `json:"possible_hostiles_go_code,omitempty"`
	// Instances contains finalized observed units, including instances without retained encounters.
	Instances []IdentityInstance `json:"instances,omitempty"`
	// ZonedUnits is retained for reading legacy stored reports.
	ZonedUnits map[string][]IdentityCreature `json:"zoned_units,omitempty"`
	// ZoneSpells maps zone name → list of spells seen in that zone.
	ZoneSpells map[string][]IdentitySpell `json:"zone_spells,omitempty"`
	// UnitSpells maps creature entry ID → list of spell names that creature cast.
	UnitSpells map[uint32][]string `json:"unit_spells,omitempty"`
}

// IdentityInstance groups units by category and entry within one parser instance.
type IdentityInstance struct {
	Name  string         `json:"name"`
	Zone  string         `json:"zone"`
	Units []IdentityUnit `json:"units"`
}

type IdentityUnit struct {
	Boss        bool     `json:"boss,omitempty"`
	Category    string   `json:"category"`
	EntryID     uint32   `json:"entry_id"`
	Name        string   `json:"name"`
	UniqueCount int      `json:"unique_count"`
	Samples     []string `json:"samples"`
}

// IdentityCreature represents a creature seen during identity mode parsing.
type IdentityCreature struct {
	EntryID     uint32 `json:"entry_id"`
	Name        string `json:"name"`
	UniqueCount int    `json:"unique_count"`
}

// IdentitySpell represents a spell seen during identity mode parsing.
type IdentitySpell struct {
	SpellID int32 `json:"spell_id"`
	Count   int   `json:"count"`
}

// Duration wraps time.Duration for JSON serialization as milliseconds.
type Duration int64

// DurationFrom converts a time.Duration to Duration (milliseconds).
func DurationFrom(d time.Duration) Duration {
	return Duration(d.Milliseconds())
}

type WoWSimpleParsedInstance struct {
	WoWInstance
	Encounters []WoWEncounter `json:"encounters"`
}

type InstanceUnit struct {
	Category string     `json:"category"`
	Name     string     `json:"name,omitempty"`
	Owner    *guid.GUID `json:"owner,omitempty"`
	Entry    uint32     `json:"entry"`
}

type InstancePlayer struct {
	// RealmID is stored participant evidence. Null is explicit; callers may choose
	// the instance realm as a display fallback, but the API does not assert it.
	RealmID *uuid.UUID        `json:"realm_id"`
	Name    string            `json:"name"`
	Class   types.HeroClasses `json:"class"`
	Race    types.HeroRaces   `json:"race"`
	Level   int32             `json:"level"`
}

// WoWAttendanceInstance is the lightweight instance detail response used when
// only the raid roster is needed.
type WoWAttendanceInstance struct {
	WoWInstance
	RealmName string                        `json:"realm_name,omitempty"`
	Players   map[GUIDString]InstancePlayer `json:"players"`
}

type WoWParsedInstance struct {
	WoWInstance
	RealmName      string                        `json:"realm_name,omitempty"`
	Encounters     []WoWEncounterWithHostiles    `json:"encounters"`
	Units          map[GUIDString]InstanceUnit   `json:"units"`
	NamesByEntry   map[uint32]string             `json:"names_by_entry,omitempty"`
	SummonsByOwner map[GUIDString][]GUIDString   `json:"summons_by_owner,omitempty"`
	Players        map[GUIDString]InstancePlayer `json:"players"`
}

// SpeedrunRequirement describes one rule for a valid speedrun.
type SpeedrunRequirement struct {
	Name     string   `json:"name"`
	EntryIDs []uint32 `json:"entry_ids"`
	Count    int      `json:"count"`
	Category string   `json:"category"`
}

// SpeedrunKillRecord captures a single kill contributing to a requirement.
type SpeedrunKillRecord struct {
	EntryID   uint32    `json:"entry_id"`
	GUID      string    `json:"guid"`
	Timestamp time.Time `json:"timestamp"`
}

// SpeedrunProof ties a requirement to the kills that satisfied (or failed to satisfy) it.
type SpeedrunProof struct {
	Requirement SpeedrunRequirement  `json:"requirement"`
	Kills       []SpeedrunKillRecord `json:"kills"`
	Satisfied   bool                 `json:"satisfied"`
}

// SpeedrunLevelRangeRequirement constrains the player levels allowed in a qualifying speedrun.
type SpeedrunLevelRangeRequirement struct {
	MinLevel int32 `json:"min_level"`
	MaxLevel int32 `json:"max_level"`
}

// SpeedrunLevelViolation records a single player that violated the level range.
type SpeedrunLevelViolation struct {
	PlayerGUID guid.GUID `json:"player_guid"`
	PlayerName string    `json:"player_name"`
	Level      int32     `json:"level"`
}

// SpeedrunProofPayload is the JSON structure stored in the database proof column.
// It wraps the proof array alongside optional level range data.
type SpeedrunProofPayload struct {
	Proof      []SpeedrunProof           `json:"proof"`
	LevelRange *SpeedrunLevelRangeResult `json:"level_range,omitempty"`
}

// SpeedrunLevelRangeResult shows whether the level range was satisfied and who violated it.
type SpeedrunLevelRangeResult struct {
	Requirement SpeedrunLevelRangeRequirement `json:"requirement"`
	Satisfied   bool                          `json:"satisfied"`
	Violators   []SpeedrunLevelViolation      `json:"violators"`
}

// SpeedrunResult is the outcome of evaluating speedrun rules against an instance.
type SpeedrunResult struct {
	Qualified                bool                      `json:"qualified"`
	StartTime                time.Time                 `json:"start_time"`
	CompletionTime           time.Time                 `json:"completion_time"`
	DurationMs               int64                     `json:"duration_ms"`
	RankedStartTime          *time.Time                `json:"ranked_start_time,omitempty"`
	RankedCompletionTime     *time.Time                `json:"ranked_completion_time,omitempty"`
	RankedDurationMs         *int64                    `json:"ranked_duration_ms,omitempty"`
	BossToBossStartTime      *time.Time                `json:"boss_to_boss_start_time,omitempty"`
	BossToBossCompletionTime *time.Time                `json:"boss_to_boss_completion_time,omitempty"`
	BossToBossDurationMs     *int64                    `json:"boss_to_boss_duration_ms,omitempty"`
	Proof                    []SpeedrunProof           `json:"proof"`
	LevelRange               *SpeedrunLevelRangeResult `json:"level_range,omitempty"`
	MixedDifficulty          bool                      `json:"mixed_difficulty,omitempty"`
	DataSourceStatus         *SpeedrunDataSourceStatus `json:"data_source,omitempty"`
	DpsRankingsStatus        *DpsRankingsStatus        `json:"dps_rankings,omitempty"`
	EncounterKillTimes       []EncounterKillTime       `json:"encounter_kill_times"`
}

type EncounterKillTime struct {
	EncounterName string `json:"encounter_name"`
	DurationMs    int64  `json:"duration_ms"`
}

type InstanceOverviewMetrics struct {
	RequirementsComplete       *bool                           `json:"requirements_complete"`
	PlayerDeaths               int32                           `json:"player_deaths"`
	WipeCount                  int32                           `json:"wipe_count"`
	TopIncomingDamageAbilities []OverviewIncomingDamageAbility `json:"top_incoming_damage_abilities"`
	EncounterSpanDurationMs    int64                           `json:"encounter_span_duration_ms"`
	TotalCombatDurationMs      int64                           `json:"total_combat_duration_ms"`
	TotalBossDurationMs        int64                           `json:"total_boss_duration_ms"`
	MetricsVersion             int32                           `json:"metrics_version"`
}

type OverviewIncomingDamageAbility struct {
	SpellID         *int32 `json:"spell_id,omitempty"`
	Name            string `json:"name"`
	Damage          int64  `json:"damage"`
	Hits            int64  `json:"hits"`
	EnvironmentType string `json:"environment_type,omitempty"`
}

type SpeedrunCohortIncomingDamageAbility struct {
	SpellID         *int32 `json:"spell_id,omitempty"`
	Name            string `json:"name"`
	Damage          int64  `json:"damage"`
	Hits            int64  `json:"hits"`
	Runs            int    `json:"runs"`
	EnvironmentType string `json:"environment_type,omitempty"`
}

type SpeedrunCohortOverviewMetrics struct {
	Runs                       int                                   `json:"runs"`
	TopIncomingDamageAbilities []SpeedrunCohortIncomingDamageAbility `json:"top_incoming_damage_abilities"`
}

type SpeedrunCohortRunOverviewMetrics struct {
	RequirementsComplete    *bool `json:"requirements_complete"`
	PlayerDeaths            int32 `json:"player_deaths"`
	WipeCount               int32 `json:"wipe_count"`
	EncounterSpanDurationMs int64 `json:"encounter_span_duration_ms"`
	TotalCombatDurationMs   int64 `json:"total_combat_duration_ms"`
	TotalBossDurationMs     int64 `json:"total_boss_duration_ms"`
	MetricsVersion          int32 `json:"metrics_version"`
}

type SpeedrunCohortScope string

const (
	SpeedrunCohortScopeServer SpeedrunCohortScope = "server"
	SpeedrunCohortScopeRealm  SpeedrunCohortScope = "realm"
	SpeedrunCohortScopeGuild  SpeedrunCohortScope = "guild"
)

// SpeedrunCohortResponse contains lightweight rankings-backed observations
// comparable to one anchor instance. It never includes full instance data.
type SpeedrunCohortResponse struct {
	Cohort   SpeedrunCohortDefinition      `json:"cohort"`
	Overview SpeedrunCohortOverviewMetrics `json:"overview"`
	Runs     []SpeedrunCohortRun           `json:"runs"`
}

type SpeedrunCohortDefinition struct {
	Scope                   SpeedrunCohortScope `json:"scope"`
	Label                   string              `json:"label"`
	InstanceName            string              `json:"instance_name"`
	DifficultyName          string              `json:"difficulty_name"`
	MaxPlayers              int32               `json:"max_players"`
	LookbackDays            int32               `json:"lookback_days"`
	WindowStart             time.Time           `json:"window_start"`
	WindowEnd               time.Time           `json:"window_end"`
	EligibleRuns            int                 `json:"eligible_runs"`
	RunsWithOverviewMetrics int                 `json:"runs_with_overview_metrics"`
	OverviewMetricsVersion  int32               `json:"overview_metrics_version"`
	GuildID                 *uuid.UUID          `json:"guild_id,omitempty"`
}

type SpeedrunCohortRun struct {
	InstanceID            uuid.UUID                         `json:"instance_id"`
	Slug                  string                            `json:"slug"`
	StartTime             time.Time                         `json:"start_time"`
	CompletionTime        *time.Time                        `json:"completion_time,omitempty"`
	DurationMs            *int64                            `json:"duration_ms,omitempty"`
	RequirementsComplete  bool                              `json:"requirements_complete"`
	Qualified             bool                              `json:"qualified"`
	RequirementsSatisfied int                               `json:"requirements_satisfied"`
	RequirementsTotal     int                               `json:"requirements_total"`
	GuildID               *uuid.UUID                        `json:"guild_id,omitempty"`
	GuildName             string                            `json:"guild_name,omitempty"`
	Overview              *SpeedrunCohortRunOverviewMetrics `json:"overview,omitempty"`
	EncounterKillTimes    []EncounterKillTime               `json:"encounter_kill_times"`
}

// DpsRankingsStatus reports whether DPS rankings were recorded for this instance.
type DpsRankingsStatus struct {
	HasRankings bool `json:"has_rankings"`
}

// SpeedrunDataSourceStatus reports whether the instance has a valid data source
// (server-side capability or addon version) required for speedrun eligibility.
type SpeedrunDataSourceStatus struct {
	HasServerSide   bool `json:"has_server_side"`
	HasAddonVersion bool `json:"has_addon_version"`
	Eligible        bool `json:"eligible"`
}

// SpeedrunInstanceBoard identifies one leaderboard: each (instance,
// difficulty) combination has its own board. DifficultyName may be empty for
// runs whose logs recorded no difficulty.
//
// Record is the board's first place under full timing, nil when no run ranks
// there yet (an unclaimed throne on the landing page).
type SpeedrunInstanceBoard struct {
	InstanceName   string               `json:"instance_name"`
	DifficultyName string               `json:"difficulty_name"`
	Record         *SpeedrunBoardRecord `json:"record,omitempty"`
}

// SpeedrunBoardRecord is the fastest ranked full clear of one board.
type SpeedrunBoardRecord struct {
	DurationMs     int64     `json:"duration_ms"`
	CompletionTime time.Time `json:"completion_time"`
	GuildName      string    `json:"guild_name"`
	// InstanceID is the record run, for opening its replay from the throne.
	InstanceID uuid.UUID `json:"instance_id"`
	// HasPositions is true when the record run's log recorded unit positions (a replay).
	HasPositions bool `json:"has_positions,omitempty"`
}

// SpeedrunLeaderboardEntry is one row in the leaderboard.
type SpeedrunLeaderboardEntry struct {
	InstanceID       uuid.UUID  `json:"instance_id"`
	Slug             string     `json:"slug"`
	DifficultyName   string     `json:"difficulty_name"`
	DurationMs       int64      `json:"duration_ms"`
	GuildID          uuid.UUID  `json:"guild_id"`
	GuildName        string     `json:"guild_name"`
	RealmName        string     `json:"realm_name"`
	StartTime        time.Time  `json:"start_time"`
	CompletionTime   time.Time  `json:"completion_time"`
	PlayerCount      int64      `json:"player_count"`
	GuildLogoURL     string     `json:"guild_logo_url,omitempty"`
	ParserVersion    string     `json:"parser_version"`
	AddonVersion     string     `json:"addon_version"`
	DuplicateGroupID *uuid.UUID `json:"duplicate_group_id,omitempty"`
}

// SpeedrunGuildClearsEntry is one guild's qualified full-clear count for an instance.
type SpeedrunGuildClearsEntry struct {
	GuildID      uuid.UUID `json:"guild_id"`
	GuildName    string    `json:"guild_name"`
	GuildLogoURL string    `json:"guild_logo_url,omitempty"`
	Clears       int64     `json:"clears"`
}

// SpeedrunRulesResponse is the response for the speedrun rules endpoint.
type SpeedrunRulesResponse struct {
	InstanceName string                         `json:"instance_name"`
	Requirements []SpeedrunRequirement          `json:"requirements"`
	LevelRange   *SpeedrunLevelRangeRequirement `json:"level_range,omitempty"`
}

// RecentInstancesResponse is the response for listing recently uploaded instances.
type RecentInstancesResponse struct {
	Instances  []RecentInstance `json:"instances"`
	NextCursor string           `json:"next_cursor,omitempty"`
	HasMore    bool             `json:"has_more"`
}

// RecentInstance represents a recent raid or dungeon instance.
type RecentInstance struct {
	ID                 uuid.UUID `json:"id"`
	Slug               string    `json:"slug"`
	Name               string    `json:"name"`
	RealmID            uuid.UUID `json:"realm_id"`
	RealmName          string    `json:"realm_name"`
	UploaderID         uuid.UUID `json:"uploader_id"`
	UploaderName       string    `json:"uploader_name"`
	UploadedAt         time.Time `json:"uploaded_at"`
	FirstEncounterTime time.Time `json:"first_encounter_time"`
	PlayerCount        int64     `json:"player_count"`
	BossCount          int64     `json:"boss_count"`
	BossKills          int64     `json:"boss_kills"`
	DurationMs         *float64  `json:"duration_ms"` // nullable if no encounters
	// CombatDurationMs is the summed boss + trash combat time from the
	// overview metrics; nil when metrics were not computed for the instance.
	CombatDurationMs  *int64            `json:"combat_duration_ms,omitempty"`
	GuildID           *uuid.UUID        `json:"guild_id,omitempty"`
	GuildName         *string           `json:"guild_name,omitempty"`
	Encounters        []RecentEncounter `json:"encounters,omitempty"`
	HasYoutubeVideo   bool              `json:"has_youtube_video"`
	DuplicateGroupID  *uuid.UUID        `json:"duplicate_group_id,omitempty"`
	RecorderName      string            `json:"recorder_name"`
	DifficultyName    string            `json:"difficulty_name"`
	MaxPlayers        int               `json:"max_players"`
	DynamicDifficulty int               `json:"dynamic_difficulty"`
	// MixedDifficulty is true when bosses in the run were fought on more
	// than one difficulty (e.g. some heroic, some normal).
	MixedDifficulty bool `json:"mixed_difficulty,omitempty"`
	// HasPositions is true when the log recorded unit positions, so the run
	// has a replay. Set by /raidlogs/recent only.
	HasPositions bool `json:"has_positions,omitempty"`
	// KillTimeParse is the run's average server-wide boss kill-time parse
	// (0-100). Set by /raidlogs/top only.
	KillTimeParse *int `json:"kill_time_parse,omitempty"`
	// ClassCounts is the number of players per class (WARRIOR, DEATH_KNIGHT, ...).
	// Set by /raidlogs/top only.
	ClassCounts map[string]int `json:"class_counts,omitempty"`
}

// RecentEncounter is a simplified encounter summary for the recent raids list.
type RecentEncounter struct {
	Name     string   `json:"name"`
	Boss     bool     `json:"boss"`
	KillType KillType `json:"kill_type"`
}

// DungeonInstanceSetMember is one dungeon instance from the same uploaded log
// with the same name, such as one of several resets. The list is in log order.
type DungeonInstanceSetMember struct {
	ID        uuid.UUID  `json:"id"`
	Slug      string     `json:"slug"`
	Name      string     `json:"name"`
	StartTime *time.Time `json:"start_time,omitempty"`
	EndTime   *time.Time `json:"end_time,omitempty"`
	// BossKills counts distinct bosses killed in this instance.
	BossKills int64 `json:"boss_kills"`
	// Wipes counts encounters, boss or trash, that ended in a wipe.
	Wipes int64 `json:"wipes"`
}

// DuplicateInstance is a sibling instance in the same duplicate group.
type DuplicateInstance struct {
	ID           uuid.UUID `json:"id"`
	Slug         string    `json:"slug"`
	Name         string    `json:"name"`
	RecorderName string    `json:"recorder_name"`
	UploaderName string    `json:"uploader_name"`
	PlayerCount  int64     `json:"player_count"`
	DurationMs   *float64  `json:"duration_ms,omitempty"`
	// IsRanked marks the duplicate that represents this run in rankings and ratings.
	IsRanked bool `json:"is_ranked"`
}
