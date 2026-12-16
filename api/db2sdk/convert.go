package db2sdk

import (
	"encoding/json"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/combatlog/parser/common/vehicles"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/maps"
	"github.com/Emyrk/chronicle/internal/slice"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/riverqueue/river/rivertype"
)

func nullUUIDPtr(n uuid.NullUUID) *uuid.UUID {
	if !n.Valid {
		return nil
	}
	return &n.UUID
}

func WoWServerRealm(r database.WowServerRealm) chroniclesdk.WoWServerRealm {
	var url *string
	if r.Url.Valid {
		url = &r.Url.String
	}
	return chroniclesdk.WoWServerRealm{
		ID:          r.ID,
		ServerID:    r.ServerID,
		Name:        r.Name,
		Aliases:     r.Aliases,
		Description: r.Description,
		URL:         url,
		CreatedBy:   nullUUIDPtr(r.CreatedBy),
	}
}

func User[T database.ChronicleUser | database.ListAllUsersRow](row T, roles []string) chroniclesdk.User {
	var user database.ChronicleUser
	var discordID string
	switch row := any(row).(type) {
	case database.ChronicleUser:
		user = row
	case database.ListAllUsersRow:
		user = row.ChronicleUser
		discordID = row.DiscordID
	}

	var dataLimitUpdated time.Time
	if t, ok := user.DataLimitUpdatedAt.(time.Time); ok {
		dataLimitUpdated = t
	}
	u := chroniclesdk.User{
		ID:                                 user.ID,
		Username:                           user.Username,
		Email:                              user.Email,
		DiscordID:                          discordID,
		Roles:                              roles,
		CreatedAt:                          user.CreatedAt.Time,
		UpdatedAt:                          user.UpdatedAt.Time,
		MaxStorageBytes:                    user.MaxStorageBytes,
		MaxStorageBytesUpdated:             dataLimitUpdated,
		AutoDeleteRawLogsAtStorageCapacity: user.AutoDeleteRawLogsAtStorageCapacity,
		ConsumedStorageBytes:               user.ConsumedStorageBytes,
	}
	if user.RawLogRetentionHours.Valid {
		v := user.RawLogRetentionHours.Int32
		u.RawLogRetentionHours = &v
	}
	return u
}

func WoWLogGroupRow[T database.GetWoWLogGroupsByOwnerRow | database.GetWoWLogGroupByIDRow](group T) chroniclesdk.WoWLogGroup {
	// Use type switch to handle both types
	switch g := any(group).(type) {
	case database.GetWoWLogGroupsByOwnerRow:
		invalidatedAt, invalidReason := invalidation(g.WoWLogGroup.InvalidatedAt, g.WoWLogGroup.InvalidReason)
		return chroniclesdk.WoWLogGroup{
			ID:               g.WoWLogGroup.ID,
			Owner:            g.WoWLogGroup.Owner,
			CreatedAt:        g.WoWLogGroup.CreatedAt,
			UpdatedAt:        g.WoWLogGroup.UpdatedAt,
			LogType:          string(g.WoWLogGroup.LogType),
			UploadSource:     string(g.WoWLogGroup.UploadSource),
			Unlisted:         g.WoWLogGroup.Unlisted,
			Pinned:           g.WoWLogGroup.AdminPinned,
			RawFilesPinned:   g.WoWLogGroup.RawFilesPinned,
			InvalidatedAt:    invalidatedAt,
			InvalidReason:    invalidReason,
			Files:            slice.List(g.Files, WoWLogFile),
			ProcessingOutput: g.ProcessingOutput,
			ParsedBytes:      g.ParsedBytes,
		}
	case database.GetWoWLogGroupByIDRow:
		invalidatedAt, invalidReason := invalidation(g.WoWLogGroup.InvalidatedAt, g.WoWLogGroup.InvalidReason)
		out := chroniclesdk.WoWLogGroup{
			ID:             g.WoWLogGroup.ID,
			Owner:          g.WoWLogGroup.Owner,
			OwnerName:      g.OwnerName,
			CreatedAt:      g.WoWLogGroup.CreatedAt,
			UpdatedAt:      g.WoWLogGroup.UpdatedAt,
			LogType:        string(g.WoWLogGroup.LogType),
			UploadSource:   string(g.WoWLogGroup.UploadSource),
			Unlisted:       g.WoWLogGroup.Unlisted,
			Flavor:         g.WoWLogGroup.Flavor,
			Pinned:         g.WoWLogGroup.AdminPinned,
			RawFilesPinned: g.WoWLogGroup.RawFilesPinned,
			InvalidatedAt:  invalidatedAt,
			InvalidReason:  invalidReason,
			Files:          slice.List(g.Files, WoWLogFile),
		}
		if g.WoWLogGroup.Format.Valid {
			out.Format = string(g.WoWLogGroup.Format.LogFormat)
		}
		return out
	default:
		panic("unexpected type")
	}
}

func invalidation(invalidatedAt pgtype.Timestamptz, reason string) (*time.Time, string) {
	if !invalidatedAt.Valid {
		return nil, ""
	}
	return &invalidatedAt.Time, reason
}

func WoWLogFile(file database.LogFile) chroniclesdk.WoWLogFile {
	var compressedSize *int64
	if file.CompressedSizeBytes.Valid {
		compressedSize = &file.CompressedSizeBytes.Int64
	}
	var contentEncoding *string
	if file.ContentEncoding.Valid {
		contentEncoding = &file.ContentEncoding.String
	}

	return chroniclesdk.WoWLogFile{
		ID:                  file.ID,
		Owner:               file.Owner,
		WowLogID:            file.WowLogID,
		Hash:                file.Hash,
		SizeBytes:           file.SizeBytes,
		MimeType:            file.MimeType,
		CompressedSizeBytes: compressedSize,
		ContentEncoding:     contentEncoding,
		CreatedAt:           file.CreatedAt,
		UpdatedAt:           file.UpdatedAt,
		StorageDeletedAt:    file.StorageDeletedAt,
	}
}

func WoWLogFilePart(part database.LogFilePart) chroniclesdk.WoWLogFilePart {
	var sourceSequence *int64
	if part.SourceSequence.Valid {
		sourceSequence = &part.SourceSequence.Int64
	}
	var compressedSize *int64
	if part.CompressedSizeBytes.Valid {
		compressedSize = &part.CompressedSizeBytes.Int64
	}
	var contentEncoding *string
	if part.ContentEncoding.Valid {
		contentEncoding = &part.ContentEncoding.String
	}

	return chroniclesdk.WoWLogFilePart{
		ID:                  part.ID,
		Sequence:            part.Sequence,
		SourceSequence:      sourceSequence,
		Hash:                part.Hash.String,
		SizeBytes:           part.SizeBytes.Int64,
		CompressedSizeBytes: compressedSize,
		ContentEncoding:     contentEncoding,
		CreatedAt:           part.CreatedAt,
		FinalizedAt:         part.FinalizedAt,
	}
}

func WoWLogArtifact(artifact database.LogGroupArtifact) chroniclesdk.WoWLogArtifact {
	var logFilePartID *uuid.UUID
	if artifact.LogFilePartID.Valid {
		logFilePartID = &artifact.LogFilePartID.UUID
	}
	var contentEncoding *string
	if artifact.ContentEncoding.Valid {
		contentEncoding = &artifact.ContentEncoding.String
	}
	var originalFilename *string
	if artifact.OriginalFilename.Valid {
		originalFilename = &artifact.OriginalFilename.String
	}

	return chroniclesdk.WoWLogArtifact{
		ID:               artifact.ID,
		LogGroupID:       artifact.LogGroupID,
		LogFilePartID:    logFilePartID,
		Kind:             artifact.Kind,
		SchemaVersion:    artifact.SchemaVersion,
		Hash:             artifact.Hash,
		SizeBytes:        artifact.SizeBytes,
		MimeType:         artifact.MimeType,
		ContentEncoding:  contentEncoding,
		OriginalFilename: originalFilename,
		StorageDeletedAt: artifact.StorageDeletedAt,
		CreatedAt:        artifact.CreatedAt,
		UpdatedAt:        artifact.UpdatedAt,
	}
}

func VehicleControlMetadata(metadata vehicles.Metadata) *chroniclesdk.VehicleControlMetadata {
	if len(metadata.Intervals) == 0 && len(metadata.Diagnostics) == 0 {
		return nil
	}
	result := &chroniclesdk.VehicleControlMetadata{
		Intervals:   make([]chroniclesdk.VehicleControlInterval, 0, len(metadata.Intervals)),
		Diagnostics: make([]chroniclesdk.VehicleControlDiagnostic, 0, len(metadata.Diagnostics)),
	}
	for _, interval := range metadata.Intervals {
		result.Intervals = append(result.Intervals, chroniclesdk.VehicleControlInterval{
			SessionID:       interval.SessionID,
			VehicleGUID:     interval.VehicleGUID,
			ControllerGUID:  interval.ControllerGUID,
			VehicleName:     interval.VehicleName,
			ControllerName:  interval.ControllerName,
			AssignedAtMs:    interval.AssignedAtMs,
			ReleasedAtMs:    interval.ReleasedAtMs,
			AssignedOrdinal: interval.AssignedOrdinal,
			ReleaseReason:   string(interval.ReleaseReason),
			InferredRelease: interval.InferredRelease,
		})
	}
	for _, diagnostic := range metadata.Diagnostics {
		result.Diagnostics = append(result.Diagnostics, chroniclesdk.VehicleControlDiagnostic{
			Kind:                 string(diagnostic.Kind),
			SessionID:            diagnostic.SessionID,
			TimestampMs:          diagnostic.TimestampMs,
			Ordinal:              diagnostic.Ordinal,
			VehicleGUID:          diagnostic.VehicleGUID,
			ControllerGUID:       diagnostic.ControllerGUID,
			VehicleName:          diagnostic.VehicleName,
			ControllerName:       diagnostic.ControllerName,
			ActiveControllerGUID: diagnostic.ActiveControllerGUID,
		})
	}
	return result
}

func WoWInstanceWithGuild(instance database.LogInstance, dbG *database.Guild) chroniclesdk.WoWInstance {
	invalidatedAt, invalidReason := invalidation(instance.InvalidatedAt, instance.InvalidReason)
	var g *chroniclesdk.Guild
	if dbG != nil {
		g = &chroniclesdk.Guild{
			ID:        dbG.ID,
			Name:      dbG.Name,
			CreatedAt: dbG.CreatedAt.Time,
		}
	}
	ret := chroniclesdk.WoWInstance{
		ID:                      instance.ID,
		RealmID:                 instance.RealmID,
		LogGroupID:              instance.LogGroupID,
		Name:                    instance.Name,
		Slug:                    instance.HashedSlug.String,
		Guild:                   g,
		Capabilities:            instance.Capabilities,
		Versions:                map[string]string(instance.Versions),
		RecorderName:            instance.RecorderName,
		RecorderGUID:            instance.RecorderGuid,
		DifficultyName:          instance.DifficultyName,
		MaxPlayers:              int(instance.MaxPlayers),
		DynamicDifficulty:       int(instance.DynamicDifficulty),
		MixedDifficulty:         instance.MixedDifficulty,
		InvalidatedAt:           invalidatedAt,
		InvalidReason:           invalidReason,
		VehicleControlIntervals: VehicleControlMetadata(instance.VehicleControlIntervals),
	}
	if instance.StartTime.Valid {
		ret.StartTime = &instance.StartTime.Time
	}
	if instance.EndTime.Valid {
		ret.EndTime = &instance.EndTime.Time
	}
	if instance.DuplicateGroupID.Valid {
		ret.DuplicateGroupID = &instance.DuplicateGroupID.UUID
	}
	return ret
}

func positionCoordinateSpace(format database.NullLogFormat) chroniclesdk.PositionCoordinateSpace {
	if !format.Valid {
		return ""
	}
	switch format.LogFormat {
	case database.LogFormat243CcAddon, database.LogFormat335aCcAddon:
		return chroniclesdk.PositionCoordinateSpaceUIMapNormalized
	default:
		return chroniclesdk.PositionCoordinateSpaceWorld
	}
}

func WoWInstance(instance database.LogInstancesGuild) chroniclesdk.WoWInstance {
	invalidatedAt, invalidReason := invalidation(instance.InvalidatedAt, instance.InvalidReason)
	var g *chroniclesdk.Guild
	if instance.GuildID.Valid {
		g = &chroniclesdk.Guild{
			ID:        instance.GuildID.UUID,
			Name:      instance.GuildName.String,
			CreatedAt: instance.GuildCreatedAt.Time,
		}
	}
	ret := chroniclesdk.WoWInstance{
		ID:                      instance.ID,
		RealmID:                 instance.RealmID,
		LogGroupID:              instance.LogGroupID,
		UploadSource:            string(instance.UploadSource),
		Name:                    instance.Name,
		Slug:                    instance.HashedSlug.String,
		Guild:                   g,
		Capabilities:            instance.Capabilities,
		PositionCoordinateSpace: positionCoordinateSpace(instance.Format),
		Versions:                map[string]string(instance.Versions),
		RecorderName:            instance.RecorderName,
		RecorderGUID:            instance.RecorderGuid,
		DifficultyName:          instance.DifficultyName,
		MaxPlayers:              int(instance.MaxPlayers),
		DynamicDifficulty:       int(instance.DynamicDifficulty),
		MixedDifficulty:         instance.MixedDifficulty,
		InvalidatedAt:           invalidatedAt,
		InvalidReason:           invalidReason,
		VehicleControlIntervals: VehicleControlMetadata(instance.VehicleControlIntervals),
	}
	if instance.DuplicateGroupID.Valid {
		ret.DuplicateGroupID = &instance.DuplicateGroupID.UUID
	}
	if instance.ServerName.Valid {
		ret.ServerName = instance.ServerName.String
	}
	if instance.TenantName.Valid {
		ret.TenantName = instance.TenantName.String
	}
	if instance.TenantSlug.Valid {
		ret.TenantSlug = instance.TenantSlug.String
	}
	ret.TenantIncludeAll = instance.TenantIncludeInAll
	if instance.Format.Valid {
		ret.Format = string(instance.Format.LogFormat)
	}
	ret.Flavor = instance.Flavor
	return ret
}

func InstanceUnits(units []database.LogInstanceUnit) (
	map[chroniclesdk.GUIDString]chroniclesdk.InstanceUnit,
	map[uint32]string,
	map[chroniclesdk.GUIDString][]chroniclesdk.GUIDString,
) {
	type entryName struct {
		name     string
		count    int
		conflict bool
	}

	entryNames := make(map[uint32]entryName)
	for _, unit := range units {
		entry := uint32(unit.Entry)
		if entry == 0 || unit.Name == "" {
			continue
		}
		candidate, ok := entryNames[entry]
		if !ok {
			entryNames[entry] = entryName{name: unit.Name, count: 1}
			continue
		}
		candidate.count++
		candidate.conflict = candidate.conflict || candidate.name != unit.Name
		entryNames[entry] = candidate
	}

	var namesByEntry map[uint32]string
	for entry, candidate := range entryNames {
		if candidate.count < 2 || candidate.conflict {
			continue
		}
		if namesByEntry == nil {
			namesByEntry = make(map[uint32]string)
		}
		namesByEntry[entry] = candidate.name
	}

	instanceUnits := make(map[chroniclesdk.GUIDString]chroniclesdk.InstanceUnit, len(units))
	var summonsByOwner map[chroniclesdk.GUIDString][]chroniclesdk.GUIDString
	for _, unit := range units {
		entry := uint32(unit.Entry)
		name := unit.Name
		if sharedName, ok := namesByEntry[entry]; ok && sharedName == name {
			name = ""
		}
		instanceUnits[unit.UnitGuid] = chroniclesdk.InstanceUnit{
			Name:     name,
			Entry:    entry,
			Category: unit.Category,
		}
		if unit.OwnerGuid != nil {
			if summonsByOwner == nil {
				summonsByOwner = make(map[chroniclesdk.GUIDString][]chroniclesdk.GUIDString)
			}
			summonsByOwner[*unit.OwnerGuid] = append(summonsByOwner[*unit.OwnerGuid], unit.UnitGuid)
		}
	}
	for owner := range summonsByOwner {
		slices.Sort(summonsByOwner[owner])
	}

	return instanceUnits, namesByEntry, summonsByOwner
}

func WowDecoratedInstance(instance database.LogInstancesGuild,
	units []database.LogInstanceUnit,
	players []database.LogInstancePlayer,
	encounters []database.LogInstanceEncounter,
	fights []database.LogInstanceEncounterHostile,
	phases []database.LogInstanceEncounterPhase,
) chroniclesdk.WoWParsedInstance {
	instanceUnits, namesByEntry, summonsByOwner := InstanceUnits(units)
	ret := chroniclesdk.WoWParsedInstance{
		WoWInstance:    WoWInstance(instance),
		RealmName:      instance.RealmName,
		Encounters:     WoWEncountersWithHostiles(encounters, fights, phases, instance.DifficultyName),
		Units:          instanceUnits,
		NamesByEntry:   namesByEntry,
		SummonsByOwner: summonsByOwner,
		Players:        InstancePlayers(players),
	}
	return ret
}

func WowAttendanceInstance(instance database.LogInstancesGuild, players []database.LogInstancePlayer) chroniclesdk.WoWAttendanceInstance {
	return chroniclesdk.WoWAttendanceInstance{
		WoWInstance: WoWInstance(instance),
		RealmName:   instance.RealmName,
		Players:     InstancePlayers(players),
	}
}

func InstancePlayers(players []database.LogInstancePlayer) map[guid.GUID]chroniclesdk.InstancePlayer {
	return maps.MapFromSlice(players, func(u database.LogInstancePlayer) guid.GUID { return u.UnitGuid }, func(u database.LogInstancePlayer) chroniclesdk.InstancePlayer {
		var realmID *uuid.UUID
		if u.RealmID.Valid {
			id := u.RealmID.UUID
			realmID = &id
		}
		return chroniclesdk.InstancePlayer{
			RealmID: realmID,
			Name:    u.Name,
			Class:   HeroClass(u.Class),
			Race:    HeroRace(u.Race),
			Level:   u.Level,
		}
	})
}

func InstanceRankingRecords[T database.EncounterDpsRanking | database.EncounterDpsRankingsResolved](rows []T) []chroniclesdk.InstanceRankingRecord {
	result := make([]chroniclesdk.InstanceRankingRecord, 0, len(rows))
	for _, source := range rows {
		row := database.EncounterDpsRanking(source)
		var encounterID *uuid.UUID
		if row.EncounterID.Valid {
			id := row.EncounterID.UUID
			encounterID = &id
		}
		var alivePercentage *float64
		if row.AlivePercentage.Valid {
			value := row.AlivePercentage.Float64
			alivePercentage = &value
		}
		var playerDeaths *int32
		if row.PlayerDeaths.Valid {
			value := row.PlayerDeaths.Int32
			playerDeaths = &value
		}
		result = append(result, chroniclesdk.InstanceRankingRecord{
			Difficulty:       row.DifficultyName,
			EncounterVariant: row.EncounterVariant.String,
			ID:               row.ID,
			EncounterID:      encounterID,
			EncounterName:    row.EncounterName,
			PlayerGUID:       row.PlayerGuid,
			PlayerName:       row.PlayerName,
			PlayerClass:      row.PlayerClass,
			PlayerSpec:       row.PlayerSpec,
			PlayerSubSpec:    row.PlayerSubSpec,
			PlayerRole:       row.PlayerRole,
			PlayerLevel:      row.PlayerLevel,
			DamageDone:       row.DamageDone,
			HealingDone:      row.HealingDone,
			AbsorbedDone:     row.AbsorbedDone,
			AlivePercentage:  alivePercentage,
			PlayerDeaths:     playerDeaths,
			DurationSecs:     row.DurationSecs,
			DPS:              row.Dps,
			HPS:              row.Hps,
			LogHashedSlug:    row.LogHashedSlug,
			KilledAt:         row.KilledAt.Time,
		})
	}
	return result
}

// SpeedrunResult converts a database speedrun row to an SDK SpeedrunResult.
// The proof column is stored as JSONB and decoded into SDK proof types.
func SpeedrunResult(sr database.GetInstanceSpeedrunRow) *chroniclesdk.SpeedrunResult {
	result := &chroniclesdk.SpeedrunResult{
		Qualified:      sr.Qualified,
		StartTime:      sr.StartTime.Time,
		CompletionTime: sr.CompletionTime.Time,
		DurationMs:     sr.DurationMs,
	}
	if sr.RankedStartTime.Valid && sr.RankedCompletionTime.Valid && sr.RankedDurationMs.Valid {
		result.RankedStartTime = &sr.RankedStartTime.Time
		result.RankedCompletionTime = &sr.RankedCompletionTime.Time
		result.RankedDurationMs = &sr.RankedDurationMs.Int64
	}
	if sr.BossToBossStartTime.Valid && sr.BossToBossCompletionTime.Valid && sr.BossToBossDurationMs.Valid {
		result.BossToBossStartTime = &sr.BossToBossStartTime.Time
		result.BossToBossCompletionTime = &sr.BossToBossCompletionTime.Time
		result.BossToBossDurationMs = &sr.BossToBossDurationMs.Int64
	}

	// The proof JSONB column may be the new format (object with "proof" +
	// "level_range" keys) or the legacy format (bare array of proofs).
	// Try the new format first; fall back to the legacy array.
	var payload chroniclesdk.SpeedrunProofPayload
	if err := json.Unmarshal(sr.Proof, &payload); err == nil && payload.Proof != nil {
		result.Proof = payload.Proof
		result.LevelRange = payload.LevelRange
	} else {
		// Legacy: bare []SpeedrunProof array.
		var proof []chroniclesdk.SpeedrunProof
		_ = json.Unmarshal(sr.Proof, &proof)
		result.Proof = proof
	}

	return result
}

func InstanceOverviewMetrics(row database.InstanceOverviewMetric) chroniclesdk.InstanceOverviewMetrics {
	var requirementsComplete *bool
	if row.RequirementsComplete.Valid {
		requirementsComplete = &row.RequirementsComplete.Bool
	}
	abilities := make([]chroniclesdk.OverviewIncomingDamageAbility, 0, len(row.TopIncomingDamageAbilities))
	for _, ability := range row.TopIncomingDamageAbilities {
		abilities = append(abilities, chroniclesdk.OverviewIncomingDamageAbility{
			SpellID:         ability.SpellID,
			Name:            ability.Name,
			Damage:          ability.Damage,
			Hits:            ability.Hits,
			EnvironmentType: ability.EnvironmentType,
		})
	}
	return chroniclesdk.InstanceOverviewMetrics{
		RequirementsComplete:       requirementsComplete,
		PlayerDeaths:               row.PlayerDeaths,
		WipeCount:                  row.WipeCount,
		TopIncomingDamageAbilities: abilities,
		EncounterSpanDurationMs:    row.EncounterSpanDurationMs,
		TotalCombatDurationMs:      row.TotalCombatDurationMs,
		TotalBossDurationMs:        row.TotalBossDurationMs,
		MetricsVersion:             row.MetricsVersion,
	}
}

func EncounterKillTimes(rows []database.GetInstanceEncounterKillTimesRow) []chroniclesdk.EncounterKillTime {
	killTimes := make([]chroniclesdk.EncounterKillTime, 0, len(rows))
	for _, row := range rows {
		killTimes = append(killTimes, chroniclesdk.EncounterKillTime{
			EncounterName: row.EncounterName,
			DurationMs:    row.DurationMs,
		})
	}
	return killTimes
}

func SpeedrunCohortRun(row database.InstanceSpeedrunCohortRow) chroniclesdk.SpeedrunCohortRun {
	var payload chroniclesdk.SpeedrunProofPayload
	if err := json.Unmarshal(row.Proof, &payload); err != nil || payload.Proof == nil {
		_ = json.Unmarshal(row.Proof, &payload.Proof)
	}

	satisfied := 0
	for _, proof := range payload.Proof {
		if proof.Satisfied {
			satisfied++
		}
	}

	var encounterKillTimes []chroniclesdk.EncounterKillTime
	_ = json.Unmarshal([]byte(row.EncounterKillTimesJson), &encounterKillTimes)

	run := chroniclesdk.SpeedrunCohortRun{
		InstanceID:            row.InstanceID,
		Slug:                  row.HashedSlug.String,
		StartTime:             row.StartTime.Time,
		RequirementsComplete:  len(payload.Proof) > 0 && satisfied == len(payload.Proof),
		Qualified:             row.Qualified,
		RequirementsSatisfied: satisfied,
		RequirementsTotal:     len(payload.Proof),
		GuildName:             row.GuildName,
		EncounterKillTimes:    encounterKillTimes,
	}
	if row.GuildID.Valid {
		run.GuildID = &row.GuildID.UUID
	}
	if row.DurationMs.Valid && row.DurationMs.Int64 > 0 {
		duration := row.DurationMs.Int64
		run.DurationMs = &duration
	}
	if !row.CompletionTime.Time.IsZero() {
		completion := row.CompletionTime.Time
		run.CompletionTime = &completion
	}
	if row.MetricsVersion.Valid {
		var requirementsComplete *bool
		if row.RequirementsComplete.Valid {
			requirementsComplete = &row.RequirementsComplete.Bool
		}
		run.Overview = &chroniclesdk.SpeedrunCohortRunOverviewMetrics{
			RequirementsComplete:    requirementsComplete,
			PlayerDeaths:            row.PlayerDeaths.Int32,
			WipeCount:               row.WipeCount.Int32,
			EncounterSpanDurationMs: row.EncounterSpanDurationMs.Int64,
			TotalCombatDurationMs:   row.TotalCombatDurationMs.Int64,
			TotalBossDurationMs:     row.TotalBossDurationMs.Int64,
			MetricsVersion:          row.MetricsVersion.Int32,
		}
	}
	return run
}

// SpeedrunCohortOverviewMetrics aggregates bounded per-run Overview data for a cohort response.
func SpeedrunCohortOverviewMetrics(rows []database.InstanceSpeedrunCohortRow, runs []chroniclesdk.SpeedrunCohortRun) chroniclesdk.SpeedrunCohortOverviewMetrics {
	type abilityKey struct {
		spellID         int32
		hasSpellID      bool
		name            string
		environmentType string
	}

	abilities := make(map[abilityKey]chroniclesdk.SpeedrunCohortIncomingDamageAbility)
	completeRuns := 0
	for i, row := range rows {
		if i >= len(runs) || !runs[i].RequirementsComplete || runs[i].Overview == nil {
			continue
		}
		completeRuns++

		var runAbilities []chroniclesdk.OverviewIncomingDamageAbility
		_ = json.Unmarshal(row.TopIncomingDamageAbilities, &runAbilities)
		for _, ability := range runAbilities {
			key := abilityKey{
				name:            ability.Name,
				environmentType: ability.EnvironmentType,
			}
			if ability.SpellID != nil {
				key.spellID = *ability.SpellID
				key.hasSpellID = true
			}

			aggregate := abilities[key]
			aggregate.SpellID = ability.SpellID
			aggregate.Name = ability.Name
			aggregate.Damage += ability.Damage
			aggregate.Hits += ability.Hits
			aggregate.Runs++
			aggregate.EnvironmentType = ability.EnvironmentType
			abilities[key] = aggregate
		}
	}

	topAbilities := make([]chroniclesdk.SpeedrunCohortIncomingDamageAbility, 0, len(abilities))
	for _, ability := range abilities {
		topAbilities = append(topAbilities, ability)
	}
	sort.Slice(topAbilities, func(i, j int) bool {
		if topAbilities[i].Damage != topAbilities[j].Damage {
			return topAbilities[i].Damage > topAbilities[j].Damage
		}
		if topAbilities[i].Hits != topAbilities[j].Hits {
			return topAbilities[i].Hits > topAbilities[j].Hits
		}
		return topAbilities[i].Name < topAbilities[j].Name
	})
	if len(topAbilities) > 10 {
		topAbilities = topAbilities[:10]
	}

	return chroniclesdk.SpeedrunCohortOverviewMetrics{
		Runs:                       completeRuns,
		TopIncomingDamageAbilities: topAbilities,
	}
}

// SpeedrunLeaderboardEntry converts a database leaderboard row to an SDK entry.
func SpeedrunLeaderboardEntry(row database.SpeedrunLeaderboardRow) chroniclesdk.SpeedrunLeaderboardEntry {
	entry := chroniclesdk.SpeedrunLeaderboardEntry{
		InstanceID:     row.InstanceID,
		Slug:           row.HashedSlug.String,
		DifficultyName: row.DifficultyName,
		DurationMs:     row.DurationMs,
		GuildID:        row.GuildID.UUID,
		GuildName:      row.GuildName,
		RealmName:      row.RealmName,
		StartTime:      row.StartTime.Time,
		CompletionTime: row.CompletionTime.Time,
		PlayerCount:    row.PlayerCount,
		GuildLogoURL:   row.GuildLogoUrl,
		ParserVersion:  row.ParserVersion,
		AddonVersion:   row.AddonVersion,
	}
	if row.DuplicateGroupID.Valid {
		entry.DuplicateGroupID = &row.DuplicateGroupID.UUID
	}
	return entry
}

// SpeedrunGuildClearsEntry converts a database guild clears row to an SDK entry.
func SpeedrunGuildClearsEntry(row database.SpeedrunGuildClearsRow) chroniclesdk.SpeedrunGuildClearsEntry {
	return chroniclesdk.SpeedrunGuildClearsEntry{
		GuildID:      row.GuildID,
		GuildName:    row.GuildName,
		GuildLogoURL: row.GuildLogoUrl,
		Clears:       row.Clears,
	}
}

func init() {
	for _, class := range database.AllWowPlayableClassValues() {
		dbClassLookup[strings.ToLower(string(class))] = class
	}

	for _, race := range database.AllWowPlayableRaceValues() {
		dbRaceLookup[strings.ToLower(string(race))] = race
	}
}

var dbClassLookup = make(map[string]database.WowPlayableClass)
var dbRaceLookup = make(map[string]database.WowPlayableRace)

func HeroClass(class database.WowPlayableClass) types.HeroClasses {
	// Database uses DEATH_KNIGHT but HeroClasses enum uses DEATHKNIGHT.
	s := strings.ReplaceAll(string(class), "_", "")
	cl, err := types.ParseHeroClasses(s)
	if err != nil {
		return types.HeroClassesUNKNOWN
	}
	return cl
}

func HeroClassToDB(class types.HeroClasses) database.WowPlayableClass {
	// HeroClasses uses DEATHKNIGHT, DB uses DEATH_KNIGHT.
	if class == types.HeroClassesDEATHKNIGHT {
		return database.WowPlayableClassDEATHKNIGHT
	}
	f, ok := dbClassLookup[strings.ToLower(class.String())]
	if !ok {
		return database.WowPlayableClassUNKNOWN
	}
	return f
}

func HeroRace(race database.WowPlayableRace) types.HeroRaces {
	r, err := types.ParseHeroRaces(string(race))
	if err != nil {
		return types.HeroRacesUnknown
	}
	return r
}

func HeroRaceToDB(race types.HeroRaces) database.WowPlayableRace {
	f, ok := dbRaceLookup[strings.ToLower(race.String())]
	if !ok {
		return database.WowPlayableRaceUnknown
	}
	return f
}

func HeroFactionToDB(faction *types.HeroFaction) database.NullWowPlayerFaction {
	if faction == nil {
		return database.NullWowPlayerFaction{}
	}
	value := database.WowPlayerFaction(*faction)
	return database.NullWowPlayerFaction{
		WowPlayerFaction: value,
		Valid:            value.Valid(),
	}
}

func HeroGender(gender database.WowPlayableGender) types.HeroGender {
	switch gender {
	case database.WowPlayableGenderMale:
		return types.HeroGenderMale
	case database.WowPlayableGenderFemale:
		return types.HeroGenderFemale
	case database.WowPlayableGenderNotSet:
		return types.HeroGenderNotSet
	default:
		return types.HeroGenderUnknown
	}
}

func HeroGenderToDB(gender types.HeroGender) database.WowPlayableGender {
	switch gender {
	case types.HeroGenderNotSet:
		return database.WowPlayableGenderNotSet
	case types.HeroGenderMale:
		return database.WowPlayableGenderMale
	case types.HeroGenderFemale:
		return database.WowPlayableGenderFemale
	default:
		return database.WowPlayableGenderUnknown

	}
}

func PeriodMoment(moment *database.PeriodMoment) *chroniclesdk.PeriodMoment {
	if moment == nil {
		return nil
	}
	return &chroniclesdk.PeriodMoment{
		Timestamp:   moment.Timestamp,
		Reason:      moment.Reason,
		MessageType: moment.MessageType,
		Message:     moment.Message,
	}
}

func ActivityPeriod(period database.Period) chroniclesdk.ActivityPeriod {
	return chroniclesdk.ActivityPeriod{
		Start:      PeriodMoment(period.Start),
		End:        PeriodMoment(period.End),
		LastActive: PeriodMoment(period.LastActive),
		EndState:   chroniclesdk.EndState(period.EndState),
	}
}

func WoWHostile(hostile database.LogInstanceEncounterHostile) chroniclesdk.WoWEncounterHostile {
	return chroniclesdk.WoWEncounterHostile{
		ID:      hostile.ID,
		Boss:    hostile.Boss,
		Periods: slice.List(hostile.Periods, ActivityPeriod),
	}
}

func WoWEncounter(encounter database.LogInstanceEncounter, legacyDifficulty ...string) chroniclesdk.WoWEncounter {
	difficulty := encounter.Difficulty.String
	if !encounter.Difficulty.Valid && len(legacyDifficulty) > 0 {
		difficulty = legacyDifficulty[0]
	}
	invalidatedAt, invalidReason := invalidation(encounter.InvalidatedAt, encounter.InvalidReason)
	var window *chroniclesdk.WoWRankingWindow
	if encounter.RankingStartOffsetMs.Valid && encounter.RankingEndOffsetMs.Valid {
		start, end := encounter.RankingStartOffsetMs.Int64, encounter.RankingEndOffsetMs.Int64
		window = &chroniclesdk.WoWRankingWindow{
			Basis:         "selected-unit-activity",
			StartOffsetMs: start,
			EndOffsetMs:   end,
			DurationMs:    end - start,
		}
	}
	var tooltipData *chroniclesdk.EncounterVariantTooltipData
	if len(encounter.EncounterVariantTooltipData) > 0 {
		// Invalid or older metadata must not prevent the text fallback from rendering.
		if err := json.Unmarshal(encounter.EncounterVariantTooltipData, &tooltipData); err != nil {
			tooltipData = nil
		}
	}
	return chroniclesdk.WoWEncounter{
		EncounterVariant:            encounter.EncounterVariant.String,
		EncounterVariantTooltip:     encounter.EncounterVariantTooltip.String,
		EncounterVariantTooltipData: tooltipData,
		RankingWindow:               window,
		ID:                          encounter.ID,
		InstanceID:                  encounter.InstanceID,
		Boss:                        encounter.Boss,
		Name:                        encounter.Name,
		MapID:                       int(encounter.MapID),
		KillType:                    chroniclesdk.KillType(encounter.KillType),
		Remaining:                   encounter.Remaining,
		StartTime:                   encounter.StartTime.Time,
		EndTime:                     encounter.EndTime.Time,
		Difficulty:                  difficulty,
		InvalidatedAt:               invalidatedAt,
		InvalidReason:               invalidReason,
	}
}

func WoWEncounterPhase(phase database.LogInstanceEncounterPhase) chroniclesdk.WoWEncounterPhase {
	return chroniclesdk.WoWEncounterPhase{
		ID:            phase.ID,
		Key:           phase.Key,
		Name:          phase.Name,
		Order:         int(phase.PhaseOrder),
		StartOffsetMs: phase.StartOffsetMs,
		EndOffsetMs:   phase.EndOffsetMs,
		KillType:      chroniclesdk.KillType(phase.KillType),
	}
}

func WoWEncountersWithHostiles(encounter []database.LogInstanceEncounter, hostiles []database.LogInstanceEncounterHostile, phases []database.LogInstanceEncounterPhase, legacyDifficulty ...string) []chroniclesdk.WoWEncounterWithHostiles {
	output := make([]chroniclesdk.WoWEncounterWithHostiles, 0, len(encounter))
	for _, e := range encounter {
		enc := chroniclesdk.WoWEncounterWithHostiles{
			WoWEncounter: WoWEncounter(e, legacyDifficulty...),
			Hostiles: slice.List(slice.Filter(hostiles, func(h database.LogInstanceEncounterHostile) bool {
				return h.EncounterID == e.ID
			}), WoWHostile),
			Phases: slice.List(slice.Filter(phases, func(p database.LogInstanceEncounterPhase) bool {
				return p.EncounterID == e.ID
			}), WoWEncounterPhase),
		}
		if window := enc.RankingWindow; window != nil {
			for _, phase := range enc.Phases {
				if phase.StartOffsetMs == window.StartOffsetMs && phase.EndOffsetMs == window.EndOffsetMs {
					window.Basis = "phase"
					break
				}
			}
		}
		output = append(output, enc)
	}
	return output
}

func JobStatus(status rivertype.JobRow) chroniclesdk.JobStatus {
	return chroniclesdk.JobStatus{
		ID:          status.ID,
		Attempt:     status.Attempt,
		MaxAttempts: status.MaxAttempts,
		State:       status.State,
		ScheduledAt: status.ScheduledAt,
		AttemptedAt: status.AttemptedAt,
		CreatedAt:   status.CreatedAt,
		FinalizedAt: status.FinalizedAt,
		Errors:      status.Errors,
		Kind:        status.Kind,
		Output:      status.Output(),
	}
}

func InstanceLoot(loot []database.GetInstanceLootRow) []chroniclesdk.InstanceLoot {
	result := make([]chroniclesdk.InstanceLoot, 0, len(loot))
	for _, l := range loot {
		result = append(result, chroniclesdk.InstanceLoot{
			SourceGuid:   guid.GUID(l.SourceGuid),
			SourceTS:     l.SourceTs.Time,
			ReceivedGuid: guid.GUID(l.ReceivedGuid),
			ReceivedTS:   l.ReceivedTs.Time,
			ItemID:       l.ItemID,
			ItemName:     l.ItemName,
			LootSuffix:   l.LootSuffix,
			Quantity:     l.Quantity,
			Quality:      l.Quality,
			Icon:         l.Icon,
		})
	}
	return result
}

func Video(video database.LogInstanceYoutubeTimestamped) chroniclesdk.Video {
	return chroniclesdk.Video{
		URL:        video.VideoUrl,
		ExportedAt: video.ExportedAt.Time,
		Results:    slice.List(video.Payload, VideoTimestamp),
	}
}

func VideoToDB(video chroniclesdk.Video) database.Video {
	return database.Video{
		URL:        video.URL,
		ExportedAt: video.ExportedAt,
		Results:    slice.List(video.Results, VideoTimestampToDB),
	}
}

func VideoTimestampToDB(timestamp chroniclesdk.VideoTimestamp) database.VideoTimestamp {
	return database.VideoTimestamp{
		VideoTimeSeconds: timestamp.VideoTimeSeconds,
		RawOCR:           timestamp.RawOCR,
		ServerTime:       timestamp.ServerTime,
		UTCTime:          timestamp.UTCTime,
		Confidence:       timestamp.Confidence,
	}
}

func VideoTimestamp(timestamp database.VideoTimestamp) chroniclesdk.VideoTimestamp {
	return chroniclesdk.VideoTimestamp{
		VideoTimeSeconds: timestamp.VideoTimeSeconds,
		RawOCR:           timestamp.RawOCR,
		ServerTime:       timestamp.ServerTime,
		Confidence:       timestamp.Confidence,
		UTCTime:          timestamp.UTCTime,
	}
}

func DataGrant(g database.DataGrant) chroniclesdk.DataGrant {
	var expiresAt *time.Time
	if g.ExpiresAt.Valid {
		expiresAt = &g.ExpiresAt.Time
	}
	return chroniclesdk.DataGrant{
		ID:           g.ID.String(),
		Source:       g.Source,
		StorageBytes: g.StorageBytes,
		Description:  g.Description.String,
		CreatedAt:    g.CreatedAt.Time,
		ExpiresAt:    expiresAt,
	}
}

func DataGrants(gs []database.DataGrant) []chroniclesdk.DataGrant {
	return slice.List(gs, DataGrant)
}
func ArmoryPlayer(row database.GetGamePlayerByGUIDRow) chroniclesdk.ArmoryPlayer {
	var guildID, instanceID *uuid.UUID
	if row.GuildID.Valid {
		guildID = &row.GuildID.UUID
	}
	if row.UpdatedFromInstance.Valid {
		instanceID = &row.UpdatedFromInstance.UUID
	}

	var gear chroniclesdk.PlayerOutfit
	if row.Gear != nil {
		for i, g := range row.Gear {
			gear[i] = chroniclesdk.PlayerGear{
				ItemID:        g.ItemID,
				EnchantID:     g.EnchantID,
				GemEnchantIDs: g.GemEnchantIDs,
				ItemName:      g.ItemName,
				ItemQuality:   g.ItemQuality,
				ItemIcon:      g.ItemIcon,
				TransmogID:    g.TransmogID,
				ItemLevel:     g.ItemLevel,
			}
		}
	}

	var talents *chroniclesdk.PlayerTalents
	if row.Talents != nil {
		talents = &chroniclesdk.PlayerTalents{}
		for i, t := range row.Talents.Trees {
			talents.Trees[i] = chroniclesdk.PlayerTalentTab{
				TabName:     t.TabName,
				PointsSpent: t.PointsSpent,
				Ranks:       t.Ranks,
			}
		}
	}

	return chroniclesdk.ArmoryPlayer{
		ID:                  row.ID,
		RealmID:             row.RealmID,
		RealmName:           row.RealmName,
		Name:                row.Name,
		Class:               HeroClass(row.Class).String(),
		Race:                HeroRace(row.Race).String(),
		Gender:              HeroGender(row.Gender).String(),
		Level:               int32(row.Level),
		GuildID:             guildID,
		GuildName:           row.GuildName.String,
		Gear:                gear,
		Talents:             talents,
		UpdatedAt:           row.UpdatedAt.Time,
		UpdatedFromInstance: instanceID,
	}
}

func ArmoryGearSnapshot(row database.GetPlayerGearHistoryRow) chroniclesdk.ArmoryGearSnapshot {
	var gear chroniclesdk.PlayerOutfit
	for i, g := range row.Gear {
		gear[i] = chroniclesdk.PlayerGear{
			ItemID:        g.ItemID,
			EnchantID:     g.EnchantID,
			GemEnchantIDs: g.GemEnchantIDs,
			ItemName:      g.ItemName,
			ItemQuality:   g.ItemQuality,
			ItemIcon:      g.ItemIcon,
			TransmogID:    g.TransmogID,
			ItemLevel:     g.ItemLevel,
		}
	}

	var avgIlvl *float64
	if row.AvgIlvl.Valid {
		v := float64(row.AvgIlvl.Float32)
		avgIlvl = &v
	}

	return chroniclesdk.ArmoryGearSnapshot{
		InstanceID:   row.InstanceID,
		InstanceName: row.InstanceName,
		InstanceSlug: row.InstanceSlug.String,
		EquippedAt:   row.EquippedAt.Time,
		AvgIlvl:      avgIlvl,
		Gear:         gear,
	}
}

func ArmorySearchResult(row database.SearchGamePlayersRow) chroniclesdk.ArmorySearchResult {
	var guildID *uuid.UUID
	if row.GuildID.Valid {
		guildID = &row.GuildID.UUID
	}

	return chroniclesdk.ArmorySearchResult{
		ID:        row.ID,
		RealmName: row.RealmName,
		RealmID:   row.RealmID,
		Name:      row.Name,
		Class:     HeroClass(row.Class).String(),
		Race:      HeroRace(row.Race).String(),
		Gender:    HeroGender(row.Gender).String(),
		Level:     int32(row.Level),
		GuildID:   guildID,
		GuildName: row.GuildName,
		UpdatedAt: row.UpdatedAt.Time,
	}
}

func LinkedCharacter(row database.GetUserCharacterLinksRow) chroniclesdk.LinkedCharacter {
	return chroniclesdk.LinkedCharacter{
		LinkID:        row.LinkID,
		UserID:        row.UserID,
		CharacterGUID: row.CharacterGuid,
		RealmID:       row.RealmID,
		RealmName:     row.RealmName,
		Name:          row.Name,
		Class:         HeroClass(row.Class).String(),
		Race:          HeroRace(row.Race).String(),
		Gender:        HeroGender(row.Gender).String(),
		Level:         int32(row.Level),
		GuildName:     row.GuildName.String,
		IsPrimary:     row.IsPrimary,
		LinkSource:    row.LinkSource,
		LinkedAt:      row.LinkedAt.Time,
	}
}

func LinkedCharacters(rows []database.GetUserCharacterLinksRow) []chroniclesdk.LinkedCharacter {
	out := make([]chroniclesdk.LinkedCharacter, 0, len(rows))
	for _, row := range rows {
		out = append(out, LinkedCharacter(row))
	}
	return out
}

func UserTalentBuild(row database.UserTalentBuild) chroniclesdk.UserTalentBuild {
	return chroniclesdk.UserTalentBuild{
		ID:        row.ID,
		Name:      row.Name,
		ClassID:   row.ClassID,
		Build:     row.Build,
		Locked:    row.Locked,
		CreatedAt: row.CreatedAt.Time,
		UpdatedAt: row.UpdatedAt.Time,
	}
}

func UserTalentBuilds(rows []database.UserTalentBuild) []chroniclesdk.UserTalentBuild {
	out := make([]chroniclesdk.UserTalentBuild, 0, len(rows))
	for _, row := range rows {
		out = append(out, UserTalentBuild(row))
	}
	return out
}

// RaidComposition converts a stored raid composition, decoding its typed
// JSONB payload.
func RaidComposition(row database.RaidComposition) (chroniclesdk.RaidComposition, error) {
	var data chroniclesdk.RaidCompData
	if err := json.Unmarshal(row.Data, &data); err != nil {
		return chroniclesdk.RaidComposition{}, err
	}
	return chroniclesdk.RaidComposition{
		ID:         row.ID,
		UserID:     row.UserID,
		GuildID:    nullUUIDPtr(row.GuildID),
		Name:       row.Name,
		Data:       data,
		PublicView: row.PublicView,
		CreatedAt:  row.CreatedAt.Time,
		UpdatedAt:  row.UpdatedAt.Time,
	}, nil
}

func RaidCompositions(rows []database.RaidComposition) ([]chroniclesdk.RaidComposition, error) {
	out := make([]chroniclesdk.RaidComposition, 0, len(rows))
	for _, row := range rows {
		comp, err := RaidComposition(row)
		if err != nil {
			return nil, err
		}
		out = append(out, comp)
	}
	return out, nil
}

// LegacyDifficulty normalizes pre-encounter difficulty metadata.
func LegacyDifficulty(name string, dynamic int) string {
	if dynamic > 0 || strings.Contains(strings.ToLower(name), "heroic") {
		return "heroic"
	}
	return ""
}
