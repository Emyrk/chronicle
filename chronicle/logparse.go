package chronicle

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"reflect"
	"slices"
	"strings"
	"time"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/db2sdk"
	"github.com/Emyrk/chronicle/chronicle/riverqueue"
	"github.com/Emyrk/chronicle/chronicle/riverqueue/parseargs"
	"github.com/Emyrk/chronicle/chronicle/riverqueue/rankingargs"
	"github.com/Emyrk/chronicle/chroniclebot"
	"github.com/Emyrk/chronicle/combatlog/parseoptions"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/creatures"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/combatlog/parser/unitname"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/dbstatic"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/database/jsontransform"
	"github.com/Emyrk/chronicle/internal/guildrenames"
	"github.com/Emyrk/chronicle/internal/parsepolicy"
	"github.com/Emyrk/chronicle/internal/ptr"
	"github.com/Emyrk/chronicle/internal/services/serviceratings"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/slice"
	"github.com/Emyrk/chronicle/internal/timeparsepolicy"
	"github.com/Emyrk/chronicle/internal/version"
	"github.com/Emyrk/chronicle/internal/wowspec"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
)

const (
	KindLogParse                 = "log-parse"
	MinimumCombatTimeForRankings = 3
)

type OutputLogParse struct {
	InstanceFailures map[string]string
}

type ArgsLogParse struct {
	LogID           uuid.UUID `json:"log_group_id"`
	ParseGeneration int64     `json:"parse_generation"`
	// RealmID is optional
	RealmID      uuid.UUID `json:"realm_id,omitempty"`
	TenantID     uuid.UUID `json:"tenant_id,omitempty"`
	Verbose      bool      `json:"verbose,omitempty"`
	IdentityMode bool      `json:"identity_mode,omitempty"`
	Profile      bool      `json:"profile,omitempty"`

	Replacement           bool        `json:"replacement,omitempty"`
	PreviousRankingRunIDs []uuid.UUID `json:"previous_ranking_run_ids,omitempty"`
}

func (ArgsLogParse) InsertOpts() river.InsertOpts {
	return river.InsertOpts{
		Queue:       riverqueue.QueueLogParsing,
		Priority:    riverqueue.PriorityDefault,
		MaxAttempts: 2,
		UniqueOpts: river.UniqueOpts{
			ByArgs: true,
			ByState: []rivertype.JobState{
				rivertype.JobStateScheduled,
				rivertype.JobStatePending,
				rivertype.JobStateAvailable,
				rivertype.JobStateRunning,
				rivertype.JobStateRetryable,
			},
		},
	}
}

func (a ArgsLogParse) Kind() string { return KindLogParse }

type rankingRunRefreshPlan struct {
	replacement bool
	affectedIDs []uuid.UUID
}

func newRankingRunRefreshPlan(args ArgsLogParse) *rankingRunRefreshPlan {
	return &rankingRunRefreshPlan{
		replacement: args.Replacement,
		affectedIDs: append([]uuid.UUID(nil), args.PreviousRankingRunIDs...),
	}
}

// AfterRankingCommit records identities only after the instance and ranking
// transactions have finished. Regular parses refresh immediately, while
// replacement parses defer until every replacement instance has been written.
func (p *rankingRunRefreshPlan) AfterRankingCommit(ids ...uuid.UUID) []uuid.UUID {
	if !p.replacement {
		return rankingargs.NormalizeIDs(ids)
	}
	p.affectedIDs = append(p.affectedIDs, ids...)
	return nil
}

func (p *rankingRunRefreshPlan) Complete() []uuid.UUID {
	if !p.replacement {
		return nil
	}
	return rankingargs.NormalizeIDs(p.affectedIDs)
}

func replacementParseFailureRefreshIDs(ctx context.Context, job *river.Job[ArgsLogParse], plan *rankingRunRefreshPlan, workErr error) []uuid.UUID {
	if workErr == nil || !job.Args.Replacement {
		return nil
	}

	var cancelErr *river.JobCancelError
	permanent := job.Attempt >= job.MaxAttempts || errors.As(workErr, &cancelErr) || errors.Is(context.Cause(ctx), river.ErrJobCancelledRemotely)
	if !permanent {
		return nil
	}
	return plan.Complete()
}

type WorkerLogParse struct {
	parent *Chronicle
	bot    *chroniclebot.Bot

	river.WorkerDefaults[ArgsLogParse]
}

func (c *Chronicle) NewWorkerLogParse(bot *chroniclebot.Bot) river.Worker[ArgsLogParse] {
	return &WorkerLogParse{
		parent: c,
		bot:    bot,
	}
}

func resolveLogFlavor(current database.WoWFlavor, explicit bool, resolved ResolvedDataset) (database.WoWFlavor, bool) {
	selected := current
	if !explicit && len(resolved.Flavor) > 0 {
		selected = resolved.Flavor
	}
	merged := selected.Merge(resolved.AdditionalFlavor)
	return merged, !slices.Equal(current, merged)
}

func insertInstanceWithSlugFallback(
	ctx context.Context,
	insert func(context.Context, database.InsertInstanceParams) (database.LogInstance, error),
	params database.InsertInstanceParams,
	fallbackSlugs ...string,
) (database.LogInstance, error) {
	instance, err := insert(ctx, params)
	if !errors.Is(err, pgx.ErrNoRows) || !params.HashedSlug.Valid {
		return instance, err
	}

	lastSlug := params.HashedSlug.String
	for _, fallbackSlug := range fallbackSlugs {
		if fallbackSlug == "" || fallbackSlug == lastSlug {
			continue
		}
		params.HashedSlug = pgtype.Text{String: fallbackSlug, Valid: true}
		instance, err = insert(ctx, params)
		if !errors.Is(err, pgx.ErrNoRows) {
			return instance, err
		}
		lastSlug = fallbackSlug
	}

	params.HashedSlug = pgtype.Text{Valid: false}
	return insert(ctx, params)
}

func (w *WorkerLogParse) Work(ctx context.Context, job *river.Job[ArgsLogParse]) error {
	rankingRunRefresh := newRankingRunRefreshPlan(job.Args)
	err := w.work(ctx, job, rankingRunRefresh)
	failureIDs := replacementParseFailureRefreshIDs(ctx, job, rankingRunRefresh, err)
	if len(failureIDs) > 0 {
		if refreshErr := w.parent.EnqueueRankingRunRefresh(ctx, failureIDs...); refreshErr != nil {
			w.parent.logger.WarnContext(ctx, "failed to enqueue ranking run cleanup after replacement parse failure", slog.Any("error", refreshErr))
		}
	}
	return err
}

func restoreReplacementParseTenantContext(ctx context.Context, db database.StoreQueries, args *ArgsLogParse) (context.Context, error) {
	if args.TenantID != uuid.Nil {
		return servicetenant.WithTenantID(ctx, args.TenantID), nil
	}
	if !args.Replacement {
		return ctx, nil
	}
	if len(args.PreviousRankingRunIDs) > 0 {
		resolved, err := serviceratings.SourceContext(ctx, db, args.PreviousRankingRunIDs)
		if err != nil {
			return nil, fmt.Errorf("resolve replacement parse tenant from prior rankings: %w", err)
		}
		if tenant := servicetenant.TenantIDFromContext(resolved); tenant != uuid.Nil {
			args.TenantID = tenant
			return resolved, nil
		}
	}
	resolved, err := serviceratings.GroupSourceContext(ctx, db, args.LogID)
	if err != nil {
		return nil, fmt.Errorf("resolve replacement parse tenant from log group: %w", err)
	}
	args.TenantID = servicetenant.TenantIDFromContext(resolved)
	return resolved, nil
}

// Root can see opted-in realms, but leaderboard writes require the owning
// tenant on the connection before the first instance transaction starts.
func scopeRootParseToRealm(ctx context.Context, db database.StoreQueries, args *ArgsLogParse, realmID uuid.UUID) (context.Context, error) {
	if args.TenantID != uuid.Nil || realmID == uuid.Nil || realmID == dbstatic.RealmUnknown() {
		return ctx, nil
	}
	// Keep root visibility rules for both lookups. Never bypass RLS here.
	realm, err := db.GetWoWServerRealm(ctx, realmID)
	if err != nil {
		return nil, fmt.Errorf("resolve parse realm: %w", err)
	}
	server, err := db.GetWoWServer(ctx, realm.ServerID)
	if err != nil {
		return nil, fmt.Errorf("resolve parse server: %w", err)
	}
	if !server.TenantID.Valid || server.TenantID.UUID == uuid.Nil {
		return ctx, nil
	}
	args.TenantID = server.TenantID.UUID
	return servicetenant.WithTenantID(ctx, args.TenantID), nil
}

func (w *WorkerLogParse) work(ctx context.Context, job *river.Job[ArgsLogParse], rankingRunRefresh *rankingRunRefreshPlan) error {
	db := w.parent.Zed
	var err error
	ctx, err = restoreReplacementParseTenantContext(ctx, db, &job.Args)
	if err != nil {
		return err
	}
	if job.Args.Replacement {
		if err := w.parent.RemoveParseCPUProfile(ctx, job.Args.LogID); err != nil {
			return fmt.Errorf("clear superseded parse CPU profile: %w", err)
		}
	}
	parseGeneration := effectiveParseGeneration(job.Args.ParseGeneration)
	jobStart := time.Now()
	metrics := w.parent.metrics
	report := &chroniclesdk.LogParseReport{
		Instances: make([]chroniclesdk.InstanceReport, 0),
	}
	jobOut := chroniclesdk.WoWParsedLogJobOutput{
		InstanceFailures: make(map[string]string),
		Instances:        make([]chroniclesdk.WoWSimpleParsedInstance, 0),
	}

	// Track job completion for metrics (defer only handles Prometheus metrics)
	var jobResult string
	defer func() {
		metrics.jobDuration.Observe(time.Since(jobStart).Seconds())
		if jobResult != "" {
			metrics.jobsTotal.WithLabelValues(jobResult).Inc()
		}
	}()

	ctx = parseoptions.WithVerbose(ctx, job.Args.Verbose)

	// Fetch the log group to determine log type
	logGroup, err := db.GetWoWLogGroupByID(ctx, job.Args.LogID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			jobResult = "cancelled"
			return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "load_log_group", staleParseGeneration(parseGeneration, nil))
		}
		jobResult = "failure"
		return fmt.Errorf("fetch log group: %w", err)
	}
	if !isCurrentParseGeneration(job.Args.ParseGeneration, logGroup.WoWLogGroup.ParseGeneration) {
		jobResult = "cancelled"
		current := logGroup.WoWLogGroup.ParseGeneration
		return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "initial_generation_check", staleParseGeneration(parseGeneration, &current))
	}
	if err := w.parent.stageParseGeneration(ctx, job.Args.LogID, parseGeneration); err != nil {
		if errors.Is(err, errStaleParseGeneration) {
			jobResult = "cancelled"
			return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "stage_output", err)
		}
		jobResult = "failure"
		return fmt.Errorf("stage parse generation: %w", err)
	}

	// ── Resolve format & flavor ─────────────────────────────────────────
	//
	// Format resolution:
	//   1. wow_log_groups.format column (when Valid) is authoritative.
	//   2. Falls back to LogType.Format() for legacy rows predating the column.
	//
	// Flavor resolution:
	//   1. wow_log_groups.flavor column (when non-empty) is authoritative.
	//   2. Falls back to the realm-resolved dataset's default_flavor
	//      (seeded from the compiled-in server identity).
	//   3. When the fallback is used, the resolved flavor is persisted back
	//      to wow_log_groups.flavor so subsequent reparses use the correct
	//      value without re-resolving.
	lg := logGroup.WoWLogGroup
	invalidLog := lg.InvalidatedAt.Valid
	publicLog := !lg.Unlisted
	rankableLog := !invalidLog
	logFormat := lg.LogType.Format()
	if lg.Format.Valid {
		logFormat = lg.Format.LogFormat
	}
	var flavor database.WoWFlavor
	explicitFlavor := len(lg.Flavor) > 0
	if explicitFlavor {
		flavor = database.FlavorFromStrings(lg.Flavor)
	}

	files, err := db.GetWoWLogFilesByGroupID(ctx, job.Args.LogID)
	if err != nil {
		jobResult = "failure"
		return fmt.Errorf("fetch log files: %w", err)
	}

	artifacts, err := db.ListLogGroupArtifactsForParse(ctx, job.Args.LogID)
	if err != nil {
		jobResult = "failure"
		return fmt.Errorf("fetch log group artifacts: %w", err)
	}

	if logFormat == database.LogFormat112aSuperwowAddon {
		jobResult = "cancelled"
		return river.JobCancel(errors.New("SuperWoW log parsing is no longer supported"))
	}
	const expectedFiles = 1
	if len(files) != expectedFiles {
		jobResult = "cancelled"
		return river.JobCancel(fmt.Errorf("log group (type %s) expects %d files, has %d", logGroup.WoWLogGroup.LogType, expectedFiles, len(files)))
	}

	// ── Resolve dataset + flavor ────────────────────────────────────────
	// V22 must also check any supplied realm against the Octo mapping.
	preRealmID := job.Args.RealmID
	var preloadedFirst []byte
	var preRealmName string
	var preRealmAliases []string
	var octoRealmName string
	if preRealmID == uuid.Nil || logFormat == database.LogFormatV22Cleu {
		// Load and decompress the first file for the realm pre-scan.
		// The bytes are kept and passed to parseCombatLog to avoid a
		// second download from object storage.
		var scanErr error
		preloadedFirst, scanErr = w.loadFileBytes(ctx, files[0])
		if scanErr != nil {
			jobResult = "failure"
			return fmt.Errorf("load file for realm scan: %w", scanErr)
		}
	}
	if logFormat == database.LogFormatV22Cleu {
		mapped, err := octoUploadRealm(ctx, db, job.Args.TenantID, preloadedFirst)
		if err != nil {
			jobResult = "failure"
			var cancelled *river.JobCancelError
			if errors.As(err, &cancelled) {
				jobResult = "cancelled"
			}
			return err
		}
		if mapped != nil {
			if preRealmID != uuid.Nil && preRealmID != mapped.ID {
				jobResult = "cancelled"
				return river.JobCancel(errors.New("OctoWoW realm conflicts with the specified realm"))
			}
			preRealmID, preRealmName, preRealmAliases = mapped.ID, mapped.Name, mapped.Aliases
			octoRealmName = mapped.Name
		}
	}
	if preRealmID == uuid.Nil {
		scanFlavor := flavor
		if len(scanFlavor) == 0 && logFormat == database.LogFormatV22Cleu {
			// Apply Forever's numeric realm suffix normalization when the
			// upload has no persisted flavor yet.
			scanFlavor = database.WoWFlavor{database.FlavorWoWForever}
		}
		realmName := scanRealmName(logFormat, scanFlavor, preloadedFirst)
		preRealmName = realmName
		if realmName == "" {
			jobResult = "cancelled"
			msg := fmt.Sprintf("no realm info found in log (format %s)", logFormat)
			switch logFormat {
			case database.LogFormatV22Cleu:
				msg = "Cannot identify a unique server realm from this v22 log. OctoWoW and WoW Forever share a client and realm labels."
			case database.LogFormat243CcAddon:
				msg += "; the ChronicleCompanionTBC addon is required for 2.4.3 client-side logs (https://github.com/Emyrk/ChronicleCompanionTBC)"
			case database.LogFormat335aCcAddon:
				msg += "; the ChronicleCompanionWoTLK addon is required for 3.3.5a client-side logs (https://github.com/Emyrk/ChronicleCompanionWoTLK)"
			case database.LogFormatCrusader253Cc:
				msg += "; upload processing needs a realm header from a compatible ChronicleCompanion addon; native Crusader 2.5.3 logs do not identify the realm"
			case database.LogFormatHermesproxy1142Cc:
				msg += "; the ChronicleCompanionJimsProxy addon is required for HermesProxy 1.14.2 logs (https://github.com/Smopraq/ChronicleCompanionJimsProxy)"
			}
			return river.JobCancel(fmt.Errorf("%s", msg))
		}
		if r, lookupErr := db.GetWoWServerRealmByName(ctx, realmName); lookupErr == nil {
			preRealmID = r.ID
			realmName = r.Name
			preRealmName = r.Name
			preRealmAliases = r.Aliases
		} else {
			// Realm not yet in DB — use the well-known "Unknown" realm so
			// dataset/flavor resolution can still look up the default dataset.
			preRealmID = dbstatic.RealmUnknown()
		}

		// Early tenant validation.
		if preRealmID != uuid.Nil && job.Args.TenantID != uuid.Nil {
			preRealm := resolvedRealm{ID: preRealmID, Name: realmName}
			if keep, failureMsg := w.validateRealmTenant(ctx, db, preRealm, job.Args.TenantID, lg.Format.LogFormat, job.Args.LogID); !keep {
				jobResult = "cancelled"
				return river.JobCancel(fmt.Errorf("realm tenant mismatch: %s", failureMsg))
			}
		}
	}

	ctx, err = scopeRootParseToRealm(ctx, db, &job.Args, preRealmID)
	if err != nil {
		return err
	}
	resolved := w.parent.resolveForRealm(ctx, preRealmID)
	gameDB := w.parent.WoWDB.ForDataset(resolved.DatasetID)

	// If the log group didn't have an explicit flavor (from the upload request),
	// use the dataset default. Tenant additional flavors always augment the
	// selected flavor, including on reparses of logs with a persisted flavor.
	var flavorChanged bool
	flavor, flavorChanged = resolveLogFlavor(flavor, explicitFlavor, resolved)
	octoMapped := octoRealmName != ""
	if logFormat == database.LogFormatV22Cleu && (flavor.Has(database.FlavorOctoWoW) != octoMapped ||
		(octoMapped && flavor.Has(database.FlavorWoWForever))) {
		jobResult = "cancelled"
		return river.JobCancel(errors.New("OctoWoW V22 logs require the Octo tenant and OctoWoW flavor"))
	}
	if flavorChanged {
		err := db.InTx(ctx, func(tx *authz.AuthzTX) error {
			if err := lockExpectedParseGeneration(ctx, tx, job.Args.LogID, parseGeneration); err != nil {
				return err
			}
			return tx.UpdateWoWLogGroupFlavor(ctx, database.UpdateWoWLogGroupFlavorParams{
				ID:     lg.ID,
				Flavor: flavor.Strings(),
			})
		}, nil)
		if errors.Is(err, errStaleParseGeneration) {
			jobResult = "cancelled"
			return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "persist_flavor", err)
		}
		if err != nil {
			w.parent.logger.WarnContext(ctx, "persist resolved log flavor", slog.Any("error", err))
		}
	}

	talentTreeData, talentTreeErr := gameDB.TalentTrees(ctx, resolved.DatasetID)
	if talentTreeErr != nil {
		slog.WarnContext(ctx, "load talent trees for parsing and ranking sub-spec inference",
			slog.String("dataset_id", resolved.DatasetID.String()),
			slog.String("err", talentTreeErr.Error()),
		)
	}

	ctx = parsectx.With(ctx, parsectx.Context{
		Type:         lg.LogType,
		Format:       logFormat,
		Flavor:       flavor,
		DatasetID:    resolved.DatasetID,
		TalentTrees:  talentTreeData,
		V22RealmName: octoRealmName,
	})

	// ── Parse ────────────────────────────────────────────────────────────
	reg := w.parent.RegistryForFlavor(flavor)
	parsed, profileCaptured, err := w.parseCombatLogWithOptionalCPUProfile(ctx, job.Args.LogID, job.Args.Profile, func() (*parseResult, error) {
		return w.parseCombatLog(ctx, logFormat, files, artifacts, gameDB, reg, job.Args.IdentityMode, preloadedFirst, preRealmName, preRealmAliases, preRealmID, job.Args.TenantID)
	})
	if err != nil {
		jobResult = "failure"
		return err
	}
	// Keep corrupt recordings viewable, but invalidate before any ranking or
	// instance publication. Reuse the admin path so reparses also remove old
	// ranking memberships. Preserve an existing manual invalidation reason.
	if parsed.duplicatedEvents {
		rankableLog = false
		if !invalidLog {
			const reason = "Combat log contains systematically duplicated damage and cast events"
			if err := w.parent.InvalidateWoWLogGroup(ctx, job.Args.LogID, reason); err != nil {
				jobResult = "failure"
				return fmt.Errorf("invalidate duplicated combat log: %w", err)
			}
			lg.InvalidatedAt = pgtype.Timestamptz{Time: time.Now(), Valid: true}
			lg.InvalidReason = reason
		}
	}

	report.CPUProfileAvailable = profileCaptured

	// Scouting includes players outside every encounter and possibly outside
	// the uploader's realm. Never use the upload realm as an identity fallback.
	if parsed.scouting.Len() > 0 {
		realms := parsed.scoutingRealms
		if len(realms) > 0 {
			payload, err := scoutingPayload(parsed.scouting, realms, parsed.scoutingReference)
			if err != nil {
				return fmt.Errorf("encode scouting players: %w", err)
			}
			if err := db.InTx(ctx, func(tx *authz.AuthzTX) error {
				if err := lockExpectedParseGeneration(ctx, tx, job.Args.LogID, parseGeneration); err != nil {
					return err
				}
				_, err := tx.UpsertScoutedPlayers(ctx, payload)
				return err
			}, nil); err != nil {
				return fmt.Errorf("persist scouting players: %w", err)
			}
		}
	}

	logCapabilities := parsed.logCapabilities
	encountersState := parsed.encountersState

	report.Format = string(logFormat)
	report.Flavor = flavor.Strings()
	report.LoadFileDuration = chroniclesdk.DurationFrom(parsed.report.loadFileDuration)
	report.ParseDuration = chroniclesdk.DurationFrom(parsed.report.parseDuration)
	report.TotalLines = parsed.report.totalLines
	metrics.loadFileDuration.Observe(parsed.report.loadFileDuration.Seconds())
	metrics.parseDuration.Observe(parsed.report.parseDuration.Seconds())
	metrics.linesProcessed.Add(float64(parsed.report.totalLines))

	if len(parsed.report.consumerTimes) > 0 {
		report.ConsumerTimes = make(map[string]chroniclesdk.Duration, len(parsed.report.consumerTimes))
		for k, v := range parsed.report.consumerTimes {
			report.ConsumerTimes[k] = chroniclesdk.DurationFrom(v)
			metrics.consumerDuration.WithLabelValues(k).Observe(v.Seconds())
		}
	}
	report.MissedSpells = parsed.report.missedSpells

	if parsed.creaturesState != nil {
		report.Identity = buildIdentityReport(parsed.creaturesState)
	}

	// Track total finalize and DB insert durations
	var totalFinalizeDuration time.Duration
	var totalDBInsertDuration time.Duration

	participantCatalogs := make(participantRealmCatalogs)
	for i, inst := range encountersState.Instances {
		instanceID := uuid.New()
		builder := newInstanceBuilder(encountersState.Units, instanceID)

		// Time finalization
		finalizeStart := time.Now()
		finalized, err := inst.Finalize(ctx)
		instFinalizeDuration := time.Since(finalizeStart)
		totalFinalizeDuration += instFinalizeDuration

		if report.Identity != nil && finalized != nil && err == nil {
			report.Identity.Instances = append(report.Identity.Instances, buildIdentityInstance(inst.Name(), inst.CurrentZone.Name, finalized, encountersState.Units, inst.Identifier))
		}

		if finalized == nil || len(finalized.Encounters) == 0 {
			continue
		}

		instanceName := inst.Name()
		instParseDuration := encountersState.InstanceProcessDuration(inst)
		instReport := chroniclesdk.InstanceReport{
			Name:             instanceName,
			Zone:             inst.CurrentZone.Name,
			ParseDuration:    chroniclesdk.DurationFrom(instParseDuration),
			FinalizeDuration: chroniclesdk.DurationFrom(instFinalizeDuration),
		}
		metrics.instanceDuration.WithLabelValues(instanceName, "parse").Observe(instParseDuration.Seconds())
		metrics.instanceDuration.WithLabelValues(instanceName, "finalize").Observe(instFinalizeDuration.Seconds())

		if err != nil {
			jobOut.InstanceFailures[fmt.Sprintf("%s_%d", inst.Name(), i)] = err.Error()
			metrics.instanceFailures.Inc()
			report.Instances = append(report.Instances, instReport)
			continue
		}

		instReport.EncounterCount = len(finalized.Encounters)
		instReport.TalentCoverage = buildTalentCoverage(finalized)
		if len(finalized.UnknownUnits) > 0 {
			instReport.UnknownUnits = make(map[uint32]chroniclesdk.UnknownUnit, len(finalized.UnknownUnits))
			for entryID, u := range finalized.UnknownUnits {
				samples := make([]string, 0, len(u.Samples))
				for _, sample := range u.Samples {
					samples = append(samples, sample.String())
				}
				instReport.UnknownUnits[entryID] = chroniclesdk.UnknownUnit{
					Samples: samples,
					Name:    u.Name,
					Count:   u.Count,
				}
			}
		}

		reportedRealmName := ""
		if finalized.Realm != nil {
			reportedRealmName = finalized.Realm.RealmName
		}
		authoritativeRealm := job.Args.RealmID
		if octoMapped {
			authoritativeRealm = preRealmID
		}
		realm := resolveRealm(ctx, db, finalized, authoritativeRealm)
		realmID := realm.ID
		realmName := realm.Name
		if job.Args.RealmID != uuid.Nil && reportedRealmName != "" && reportedRealmName != realmName {
			w.parent.logger.WarnContext(ctx, "server-side log realm differs from upload-key realm",
				"log_group_id", job.Args.LogID,
				"realm_id", realmID,
				"configured_realm", realmName,
				"reported_realm", reportedRealmName,
			)
		}

		keep, failureMsg := w.validateRealmTenant(ctx, db, realm, job.Args.TenantID, lg.Format.LogFormat, job.Args.LogID)
		if !keep {
			jobOut.InstanceFailures[fmt.Sprintf("%s_%d", inst.Name(), i)] = failureMsg
			metrics.instanceFailures.Inc()
			report.Instances = append(report.Instances, instReport)
			continue
		}

		builder.realmCatalog, err = participantCatalogs.load(ctx, db, realmID, job.Args.TenantID, lg.Format.LogFormat)
		if err != nil {
			return err
		}

		// Compute the instance time range before persisting guilds so historical
		// guild rename rules can use the log's timestamp.
		var instanceStart, instanceEnd pgtype.Timestamptz
		for _, enc := range finalized.Encounters {
			encStart := database.Timestamptz(enc.Combat.Start)
			encEnd := database.Timestamptz(enc.Combat.End)
			if !instanceStart.Valid || encStart.Time.Before(instanceStart.Time) {
				instanceStart = encStart
			}
			if !instanceEnd.Valid || encEnd.Time.After(instanceEnd.Time) {
				instanceEnd = encEnd
			}
		}
		if instanceStart.Valid {
			finalized.Guilds.RenameGuilds(func(name string) string {
				return guildrenames.Resolve(realmName, instanceStart.Time, name)
			})
		}

		// Time DB insert
		dbInsertStart := time.Now()
		// Only 1 instance should be inserted at a time. This will break if we go
		// multi-worker, but for now it is a simple way for duplicate detection to not
		// have race conditions.
		w.parent.insertParsedInstanceMu.Lock()
		insertLockHeld := true
		defer func() {
			if insertLockHeld {
				w.parent.insertParsedInstanceMu.Unlock()
			}
		}()
		var dbinstance database.LogInstance
		err = db.InTx(ctx, func(tx *authz.AuthzTX) error {
			if err := lockExpectedParseGeneration(ctx, tx, job.Args.LogID, parseGeneration); err != nil {
				return err
			}
			// Unlisted logs still update current player gear and talents, but must not
			// expose the source instance or add it to public gear history.
			armoryInstanceID := armoryProvenanceInstanceID(instanceID, lg.Unlisted)
			guild, err := finalized.Guilds.Insert(ctx, encountersState.Units, armoryInstanceID, realmID, resolved.DatasetID, tx, armoryRealmResolver(lg.Format.LogFormat, encountersState.Units, builder.realmCatalog))
			if err != nil {
				return fmt.Errorf("insert guild: %w", err)
			}
			var guildID uuid.UUID
			if guild != nil {
				guildID = guild.ID
			}

			if err := finalized.Loot.Insert(ctx, instanceID, realmID, tx); err != nil {
				return fmt.Errorf("insert loot: %w", err)
			}

			recorderName := ""
			recorderGUID := ""
			if finalized.RecorderGUID != nil {
				recorderGUID = finalized.RecorderGUID.String()
				if u, ok := encountersState.Units.Get(*finalized.RecorderGUID); ok {
					recorderName = u.Name
				}
			}

			instanceCategory := pgtype.Text{}
			if inst.Category.Valid() {
				instanceCategory = pgtype.Text{String: string(inst.Category), Valid: true}
			}

			difficultySummary := summarizeEncounterDifficulties(finalized.Encounters)
			mixedDifficulty := difficultySummary.Mixed
			clearDifficulty := difficultySummary.Clear
			// Compatibility display flag follows the boss cohort, not the final zone.
			clearDynamicDifficulty := int32(0)
			if clearDifficulty == "heroic" {
				clearDynamicDifficulty = 1
			}

			insertInstanceParams := database.InsertInstanceParams{
				ID:         instanceID,
				RealmID:    realmID,
				LogGroupID: job.Args.LogID,
				Name:       inst.Name(),
				HashedSlug: pgtype.Text{
					String: database.InstanceSlug(job.Args.LogID, inst.Name()),
					Valid:  true,
				},
				GuildID: uuid.NullUUID{
					UUID:  guildID,
					Valid: guildID != uuid.Nil,
				},
				StartTime:               instanceStart,
				EndTime:                 instanceEnd,
				Capabilities:            logCapabilities,
				Versions:                database.VersionsMap(finalized.Versions),
				RecorderName:            recorderName,
				RecorderGuid:            recorderGUID,
				ParserVersion:           version.ExactParserVersion(),
				DifficultyName:          clearDifficulty,
				MaxPlayers:              int32(inst.CurrentZone.MaxPlayers),
				DynamicDifficulty:       clearDynamicDifficulty,
				MixedDifficulty:         mixedDifficulty,
				Category:                instanceCategory,
				VehicleControlIntervals: finalized.VehicleMetadata,
				InvalidatedAt:           lg.InvalidatedAt,
				InvalidReason:           lg.InvalidReason,
			}

			// Preserve the original stable slug when possible. If another instance
			// with the same name already owns it, distinguish common variants by
			// difficulty and raid size, then by parse ordinal, before falling back
			// to a slugless instance.
			variantSlug := database.InstanceVariantSlug(
				job.Args.LogID,
				inst.Name(),
				inst.CurrentZone.DifficultyName,
				int32(inst.CurrentZone.MaxPlayers),
			)
			ordinalSlug := database.InstanceOrdinalSlug(
				job.Args.LogID,
				inst.Name(),
				inst.CurrentZone.DifficultyName,
				int32(inst.CurrentZone.MaxPlayers),
				i,
			)
			dbinstance, err = insertInstanceWithSlugFallback(
				ctx,
				tx.InsertInstance,
				insertInstanceParams,
				variantSlug,
				ordinalSlug,
			)
			if err != nil {
				return fmt.Errorf("insert instance: %w", err)
			}
			for _, difficulty := range difficultySummary.All {
				if err := tx.InsertInstanceDifficulty(ctx, database.InsertInstanceDifficultyParams{
					InstanceID: dbinstance.ID, Difficulty: difficulty,
				}); err != nil {
					return fmt.Errorf("insert instance difficulty: %w", err)
				}
			}

			batch := database.InsertInstancePlayerCountersParams{InstanceID: dbinstance.ID}
			for player, counters := range finalized.PlayerCounters {
				for key, value := range counters {
					batch.PlayerIds = append(batch.PlayerIds, player.String())
					batch.StatKeys = append(batch.StatKeys, key)
					batch.Counts = append(batch.Counts, value)
				}
			}
			if len(batch.Counts) > 0 {
				if err := tx.InsertInstancePlayerCounters(ctx, batch); err != nil {
					return fmt.Errorf("insert instance player counters: %w", err)
				}
			}

			topIncomingDamageAbilities := make([]database.OverviewIncomingDamageAbility, 0, len(finalized.Overview.TopIncomingDamageAbilities))
			for _, ability := range finalized.Overview.TopIncomingDamageAbilities {
				topIncomingDamageAbilities = append(topIncomingDamageAbilities, database.OverviewIncomingDamageAbility{
					SpellID:         ability.SpellID,
					Name:            ability.Name,
					Damage:          ability.Damage,
					Hits:            ability.Hits,
					EnvironmentType: ability.EnvironmentType,
				})
			}
			requirementsComplete := pgtype.Bool{}
			if finalized.Overview.RequirementsComplete != nil {
				requirementsComplete = pgtype.Bool{Bool: *finalized.Overview.RequirementsComplete, Valid: true}
			}
			if err := tx.UpsertInstanceOverviewMetrics(ctx, database.UpsertInstanceOverviewMetricsParams{
				InstanceID:                 dbinstance.ID,
				RequirementsComplete:       requirementsComplete,
				PlayerDeaths:               finalized.Overview.PlayerDeaths,
				WipeCount:                  finalized.Overview.WipeCount,
				TopIncomingDamageAbilities: topIncomingDamageAbilities,
				EncounterSpanDurationMs:    finalized.Overview.EncounterSpanDuration.Milliseconds(),
				TotalCombatDurationMs:      finalized.Overview.TotalCombatDuration.Milliseconds(),
				TotalBossDurationMs:        finalized.Overview.TotalBossDuration.Milliseconds(),
				MetricsVersion:             finalized.Overview.MetricsVersion,
			}); err != nil {
				return fmt.Errorf("upsert instance overview metrics: %w", err)
			}

			// Reattach of shared_views and youtube rows is handled by
			// the reattach_by_slug trigger on log_instances INSERT.

			evts := inst.Events()
			err = evts.Insert(ctx, tx, dbinstance.ID)
			if err != nil {
				return fmt.Errorf("insert events: %w", err)
			}

			builder.categories = finalized.UnitCategories
			for id := range finalized.Participants.Active {
				builder.seen(id)
			}
			for _, id := range finalized.PersistedUnits {
				builder.seen(id)
			}
			builder.participateFinalized(finalized)

			// Store the encounters into the database
			sdkEncounters := make([]chroniclesdk.WoWEncounter, 0, len(finalized.Encounters))
			for _, enc := range finalized.Encounters {
				if ctx.Err() != nil {
					return ctx.Err()
				}

				var rankingStart, rankingEnd pgtype.Int8
				if enc.RankingWindow != nil {
					rankingStart = pgtype.Int8{Int64: enc.RankingWindow.Start.Sub(enc.Combat.Start).Milliseconds(), Valid: true}
					rankingEnd = pgtype.Int8{Int64: enc.RankingWindow.End.Sub(enc.Combat.Start).Milliseconds(), Valid: true}
				}
				var variantTooltipData []byte
				if enc.VariantTooltipData != nil {
					var err error
					variantTooltipData, err = json.Marshal(enc.VariantTooltipData)
					if err != nil {
						return fmt.Errorf("marshal encounter variant tooltip: %w", err)
					}
				}
				dbencounter, err := tx.InsertEncounter(ctx, database.InsertEncounterParams{
					ID:                          enc.Combat.EncounterID,
					InstanceID:                  dbinstance.ID,
					Name:                        enc.Name,
					MapID:                       int32(enc.Combat.MapID),
					KillType:                    database.KillType(enc.KillType),
					Remaining:                   enc.Remaining,
					Boss:                        enc.Boss,
					RankingStartOffsetMs:        rankingStart,
					RankingEndOffsetMs:          rankingEnd,
					Difficulty:                  pgtype.Text{String: enc.Combat.Difficulty, Valid: true},
					EncounterVariant:            pgtype.Text{String: enc.Variant, Valid: enc.Variant != ""},
					EncounterVariantTooltip:     pgtype.Text{String: enc.VariantTooltip, Valid: enc.VariantTooltip != ""},
					EncounterVariantTooltipData: variantTooltipData,
					StartTime:                   database.Timestamptz(enc.Combat.Start),
					EndTime:                     database.Timestamptz(enc.Combat.End),
				})
				if err != nil {
					return fmt.Errorf("insert encounter: %w", err)
				}

				for _, hostile := range enc.Combat.Hostiles {
					builder.seen(hostile.ID)
				}

				encounterFights := make([]database.InsertEncounterCharacterFightsParams, 0)
				for hostileID, hostileFight := range enc.Combat.Hostiles {
					identity := inst.IdentifyUnit(hostileID)
					encounterFights = append(encounterFights, database.InsertEncounterCharacterFightsParams{
						ID:          hostileID,
						Boss:        identity.Boss,
						EncounterID: dbencounter.ID,
						Periods: slice.List[period.Period, database.Period](hostileFight.Activity, func(p period.Period) database.Period {
							return database.Period{
								Start:      momentToDatabaseMoment(p.Start),
								End:        momentToDatabaseMoment(p.End),
								LastActive: momentToDatabaseMoment(p.LastActive),
								EndState:   database.EndState(p.EndState),
							}
						}),
					})
				}

				res := tx.InsertEncounterCharacterFights(ctx, encounterFights)
				if err := res.Close(); err != nil {
					return fmt.Errorf("insert encounter character fights: %w", err)
				}

				// Persist encounter phases.
				for _, phase := range enc.Phases {
					err := tx.InsertEncounterPhase(ctx, database.InsertEncounterPhaseParams{
						ID:            phase.ID,
						EncounterID:   dbencounter.ID,
						Key:           phase.Key,
						Name:          phase.Name,
						PhaseOrder:    int32(phase.Order),
						StartOffsetMs: phase.StartOffsetMs,
						EndOffsetMs:   phase.EndOffsetMs,
						KillType:      database.KillType(phase.KillType),
					})
					if err != nil {
						return fmt.Errorf("insert encounter phase %q: %w", phase.Key, err)
					}
				}

				sdkEncounters = append(sdkEncounters, db2sdk.WoWEncounter(dbencounter))
			}

			for _, snapshot := range finalized.RaidGroupSnapshots {
				snapshotType := database.RaidGroupSnapshotTypeFinal
				encounterID := uuid.NullUUID{}
				if snapshot.EncounterID != nil {
					snapshotType = database.RaidGroupSnapshotTypeCleanKill
					encounterID = uuid.NullUUID{UUID: *snapshot.EncounterID, Valid: true}
				}
				if err := tx.InsertInstanceRaidGroupSnapshot(ctx, database.InsertInstanceRaidGroupSnapshotParams{
					InstanceID: dbinstance.ID, EncounterID: encounterID, SnapshotType: snapshotType,
					ObservedAt: database.Timestamptz(snapshot.ObservedAt), Composition: snapshot.Composition,
				}); err != nil {
					return fmt.Errorf("insert raid group snapshot: %w", err)
				}
			}

			err = builder.insert(ctx, tx)
			if err != nil {
				return err
			}

			// Persist speedrun result if available.
			// Skip speedrun submission entirely for trash-only instances
			// (zero boss kills). Partial boss kills still get recorded so
			// the speedrun panel can show progress.
			hasBossKill := false
			for _, enc := range finalized.Encounters {
				if enc.Boss && (enc.KillType == encounter.KillTypeClean || enc.KillType == encounter.KillTypePartial) {
					hasBossKill = true
					break
				}
			}
			if rankableLog && finalized.Rankings != nil && finalized.Rankings.Speedrun != nil && hasBossKill {
				sr := finalized.Rankings.Speedrun
				proofJSON, err := json.Marshal(rankings.SpeedrunProofPayload{
					Proof:      sr.Proof,
					LevelRange: sr.LevelRange,
				})
				if err != nil {
					return fmt.Errorf("marshal speedrun proof: %w", err)
				}
				addonVersion := ""
				if finalized.Versions != nil {
					addonVersion = finalized.Versions["addon"]
				}

				// Data source rule: require server-side capability or addon version
				// for a speedrun to be eligible.
				qualified := sr.Qualified && !mixedDifficulty
				if !slices.Contains(logCapabilities, "server-side") && addonVersion == "" {
					qualified = false
				}

				rankedStartTime := pgtype.Timestamptz{}
				rankedCompletionTime := pgtype.Timestamptz{}
				rankedDurationMs := pgtype.Int8{}
				if !mixedDifficulty && !sr.RankedStartTime.IsZero() && !sr.RankedCompletionTime.IsZero() {
					rankedStartTime = database.Timestamptz(sr.RankedStartTime)
					rankedCompletionTime = database.Timestamptz(sr.RankedCompletionTime)
					rankedDurationMs = pgtype.Int8{Int64: sr.RankedDuration.Milliseconds(), Valid: true}
				}
				bossToBossStartTime := pgtype.Timestamptz{}
				bossToBossCompletionTime := pgtype.Timestamptz{}
				bossToBossDurationMs := pgtype.Int8{}
				if !mixedDifficulty && !sr.BossToBossStartTime.IsZero() && !sr.BossToBossCompletionTime.IsZero() {
					bossToBossStartTime = database.Timestamptz(sr.BossToBossStartTime)
					bossToBossCompletionTime = database.Timestamptz(sr.BossToBossCompletionTime)
					bossToBossDurationMs = pgtype.Int8{Int64: sr.BossToBossDuration.Milliseconds(), Valid: true}
				}

				err = tx.InsertInstanceSpeedrun(ctx, database.InsertInstanceSpeedrunParams{
					InstanceID:   dbinstance.ID,
					InstanceName: inst.Name(),
					RealmID:      dbinstance.RealmID,
					GuildID: uuid.NullUUID{
						UUID:  guildID,
						Valid: guildID != uuid.Nil,
					},
					Qualified:                qualified,
					StartTime:                database.Timestamptz(sr.StartTime),
					CompletionTime:           database.Timestamptz(sr.CompletionTime),
					DurationMs:               sr.Duration.Milliseconds(),
					RankedStartTime:          rankedStartTime,
					RankedCompletionTime:     rankedCompletionTime,
					RankedDurationMs:         rankedDurationMs,
					BossToBossStartTime:      bossToBossStartTime,
					BossToBossCompletionTime: bossToBossCompletionTime,
					BossToBossDurationMs:     bossToBossDurationMs,
					Proof:                    proofJSON,
					AddonVersion:             addonVersion,
				})
				if err != nil {
					return fmt.Errorf("insert speedrun: %w", err)
				}
			}

			inst := db2sdk.WoWInstanceWithGuild(dbinstance, guild)
			inst.Difficulties = difficultySummary.All
			inst.UploadSource = string(lg.UploadSource)
			inst.RealmName = realmName
			jobOut.Instances = append(jobOut.Instances, chroniclesdk.WoWSimpleParsedInstance{
				WoWInstance: inst,
				Encounters:  sdkEncounters,
			})

			if publicLog {
				return w.parent.EnqueueRankingRunRefreshTx(ctx, tx, dbinstance.ID)
			}
			return nil
		}, &pgx.TxOptions{
			DeferrableMode: pgx.Deferrable,
		})
		instDBDuration := time.Since(dbInsertStart)
		totalDBInsertDuration += instDBDuration
		instReport.DBInsertDuration = chroniclesdk.DurationFrom(instDBDuration)
		metrics.instanceDuration.WithLabelValues(instanceName, "db_insert").Observe(instDBDuration.Seconds())
		report.Instances = append(report.Instances, instReport)

		if err != nil {
			w.parent.insertParsedInstanceMu.Unlock()
			insertLockHeld = false
			jobResult = "cancelled"
			if errors.Is(err, errStaleParseGeneration) {
				return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "write_instance", err)
			}
			return river.JobCancel(fmt.Errorf("insert finalized encounters: %w", err))
		}

		// Duplicate detection is best-effort, but it must use its own transaction.
		// A failed statement aborts a PostgreSQL transaction even when the Go error
		// is logged, which would otherwise roll back the successfully parsed instance.
		sourceCtx, resolveErr := serviceratings.SourceContext(ctx, db, []uuid.UUID{dbinstance.ID})
		if resolveErr != nil {
			return resolveErr
		}
		ctx = sourceCtx
		var rankingRunAffectedIDs []uuid.UUID
		if publicLog {
			rankingRunAffectedIDs = []uuid.UUID{dbinstance.ID}
		}
		if publicLog && instanceStart.Valid {
			dupErr := db.InTx(ctx, func(tx *authz.AuthzTX) error {
				if err := lockExpectedParseGeneration(ctx, tx, job.Args.LogID, parseGeneration); err != nil {
					return err
				}
				var err error
				rankingRunAffectedIDs, err = detectAndLinkDuplicate(ctx, tx, dbinstance.ID, dbinstance.RealmID, dbinstance.Name, dbinstance.MaxPlayers, instanceStart, builder.participants)
				if err != nil {
					return err
				}
				return w.parent.EnqueueRankingRunRefreshTx(ctx, tx, rankingRunAffectedIDs...)
			}, nil)
			if errors.Is(dupErr, errStaleParseGeneration) {
				w.parent.insertParsedInstanceMu.Unlock()
				insertLockHeld = false
				jobResult = "cancelled"
				return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "link_duplicates", dupErr)
			}
			if dupErr != nil {
				slog.WarnContext(ctx, "duplicate detection failed", slog.String("err", dupErr.Error()))
			}
		}
		w.parent.insertParsedInstanceMu.Unlock()
		insertLockHeld = false

		// Rankings are supplementary. Persist them atomically in a separate
		// transaction so a ranking error cannot roll back the parsed instance.
		playerRankings := rankableLog && finalized.Rankings != nil && finalized.Rankings.DPS != nil && finalized.RankingRules != nil
		if playerRankings {
			rankErr := db.InTx(ctx, func(tx *authz.AuthzTX) error {
				// Acquire the refresh lock before the parse-generation row lock,
				// matching deletion and reparse, to avoid a lock-order cycle.
				if publicLog {
					if err := tx.AcquireRankingRunRefreshLock(ctx); err != nil {
						return err
					}
				}
				if err := lockExpectedParseGeneration(ctx, tx, job.Args.LogID, parseGeneration); err != nil {
					return err
				}
				runs, err := serviceratings.PrepareDirectRunsTx(ctx, tx, []uuid.UUID{dbinstance.ID})
				if err != nil {
					return err
				}
				if playerRankings {
					if err := insertDPSRankings(ctx, tx, finalized, dbinstance, inst.Name(), realmName, resolved.DatasetID, flavor, talentTreeData); err != nil {
						return err
					}
				}
				if err := tx.TouchLogInstanceRankingSource(ctx, dbinstance.ID); err != nil {
					return err
				}
				if err := serviceratings.PublishDirectRunsTx(ctx, tx, runs); err != nil {
					return err
				}
				return w.parent.EnqueueRankingRunRefreshTx(ctx, tx, dbinstance.ID)
			}, nil)
			if errors.Is(rankErr, errStaleParseGeneration) {
				jobResult = "cancelled"
				return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "write_rankings", rankErr)
			}
			if rankErr != nil {
				slog.WarnContext(ctx, "insert dps rankings failed",
					slog.String("instance_id", dbinstance.ID.String()),
					slog.String("err", rankErr.Error()),
				)
			}
		}

		// Every source transaction above already persists its canonical job.
		// Keep replacement completion/failure tracking for jobs queued before
		// this integration and for the final whole-log reconciliation snapshot.
		if publicLog {
			rankingRunRefresh.AfterRankingCommit(rankingRunAffectedIDs...)
		}

		metrics.encountersParsed.Add(float64(len(finalized.Encounters)))
	}

	// Keep compact current-known cohorts synchronized after every successful
	// parse so live windows immediately include late historical uploads.
	membershipErr := db.InTx(ctx, func(tx *authz.AuthzTX) error {
		if err := lockExpectedParseGeneration(ctx, tx, job.Args.LogID, parseGeneration); err != nil {
			return err
		}
		if result, err := tx.RefreshParseScoreMembershipsForLogGroup(ctx, database.RefreshParseScoreMembershipsForLogGroupParams{
			LogGroupID: job.Args.LogID, PolicyVersion: parsepolicy.PolicyVersion, QueryVersion: parsepolicy.QueryVersion,
		}); err != nil {
			return fmt.Errorf("refresh DPS/HPS parse memberships after parse: %w", err)
		} else {
			w.parent.logger.InfoContext(ctx, "refreshed DPS/HPS parse memberships after parse",
				slog.Int64("upserted", result.UpsertedCount), slog.Int64("deleted", result.DeletedCount))
		}
		if result, err := tx.RefreshTimeParseClearTimeMembershipsForLogGroup(ctx, database.RefreshTimeParseClearTimeMembershipsForLogGroupParams{
			LogGroupID: job.Args.LogID, PolicyVersion: timeparsepolicy.PolicyVersion, QueryVersion: timeparsepolicy.QueryVersion,
		}); err != nil {
			return fmt.Errorf("refresh clear-time memberships after parse: %w", err)
		} else {
			w.parent.logger.InfoContext(ctx, "refreshed clear-time memberships after parse",
				slog.Int64("upserted", result.UpsertedCount), slog.Int64("deleted", result.DeletedCount))
		}
		if result, err := tx.RefreshTimeParseBossKillMembershipsForLogGroup(ctx, database.RefreshTimeParseBossKillMembershipsForLogGroupParams{
			LogGroupID: job.Args.LogID, PolicyVersion: timeparsepolicy.PolicyVersion, QueryVersion: timeparsepolicy.QueryVersion,
		}); err != nil {
			return fmt.Errorf("refresh boss-kill memberships after parse: %w", err)
		} else {
			w.parent.logger.InfoContext(ctx, "refreshed boss-kill memberships after parse",
				slog.Int64("upserted", result.UpsertedCount), slog.Int64("deleted", result.DeletedCount))
		}
		return nil
	}, nil)
	if errors.Is(membershipErr, errStaleParseGeneration) {
		jobResult = "cancelled"
		return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "refresh_memberships", membershipErr)
	}
	if membershipErr != nil {
		return fmt.Errorf("fence parse membership refresh: %w", membershipErr)
	}

	if err := w.parent.finalizeParseGeneration(ctx, job.Args.LogID, parseGeneration); err != nil {
		if errors.Is(err, errStaleParseGeneration) {
			jobResult = "cancelled"
			return w.parent.abortStaleParseGeneration(ctx, job.Args.LogID, job.Args.ParseGeneration, "finalize_output", err)
		}
		jobResult = "failure"
		return fmt.Errorf("finalize parse generation: %w", err)
	}

	if refreshIDs := rankingRunRefresh.Complete(); len(refreshIDs) > 0 {
		if err := w.parent.EnqueueRankingRunRefresh(ctx, refreshIDs...); err != nil {
			w.parent.logger.WarnContext(ctx, "failed to enqueue ranking run refresh after replacement parse", slog.Any("error", err))
		}
	}

	// Enqueue parse score computation for each successfully parsed instance.
	// Fire-and-forget: scoring failure doesn't fail the parse, but log errors.
	if rankableLog && publicLog && w.parent.queue != nil {
		for _, inst := range jobOut.Instances {
			_, enqErr := w.parent.queue.Insert(ctx, parseargs.ArgsComputeParseScores{
				InstanceID: inst.ID,
				TenantID:   job.Args.TenantID,
			}, nil)
			if enqErr != nil {
				w.parent.logger.Error("failed to enqueue parse score computation",
					slog.String("instance_id", inst.ID.String()),
					slog.Any("error", enqErr),
				)
			}
			_, timeEnqErr := w.parent.queue.Insert(ctx, parseargs.ArgsComputeTimeParseScores{
				InstanceID: inst.ID,
				TenantID:   job.Args.TenantID,
				Force:      true,
			}, nil)
			if timeEnqErr != nil {
				w.parent.logger.Error("failed to enqueue time parse score computation",
					slog.String("instance_id", inst.ID.String()),
					slog.Any("error", timeEnqErr),
				)
			}
		}
	}

	// Finalize parse-wide state (aura tracker, etc.) after all instances.
	encountersState.Finalize()

	// Record aggregate timing
	report.FinalizeDuration = chroniclesdk.DurationFrom(totalFinalizeDuration)
	report.DBInsertDuration = chroniclesdk.DurationFrom(totalDBInsertDuration)
	metrics.finalizeDuration.Observe(totalFinalizeDuration.Seconds())
	metrics.dbInsertDuration.Observe(totalDBInsertDuration.Seconds())
	metrics.instancesParsed.Add(float64(len(encountersState.Instances)))

	slices.SortFunc(jobOut.Instances, func(a, b chroniclesdk.WoWSimpleParsedInstance) int {
		if len(a.Encounters) == 0 && len(b.Encounters) == 0 {
			return strings.Compare(a.Name, b.Name)
		}
		if len(a.Encounters) == 0 {
			return 1
		}
		if len(b.Encounters) == 0 {
			return -1
		}
		return int(a.Encounters[0].StartTime.Unix() - b.Encounters[0].StartTime.Unix())
	})

	// Set total duration right before recording output (not in defer)
	report.TotalDuration = chroniclesdk.DurationFrom(time.Since(jobStart))

	if report.Identity != nil {
		report.Identity.PossibleHostilesGoCode = report.Identity.GeneratePossibleHostilesGoCode()
	}
	jobOut.Report = report
	jobOut.Complete = ptr.Ref(time.Now())
	jobResult = "success"
	if err := river.RecordOutput(ctx, jobOut); err != nil {
		w.parent.logger.WarnContext(ctx, "failed to record parse report; skipping unknown unit notification", slog.Any("error", err))
	} else {
		w.notifyUnknownUnits(ctx, job.Args.TenantID, job.Args.LogID, job.ID, report.Instances)
	}

	if w.parent.queue == nil || !publicLog {
		return nil
	}
	persistedInstances, err := db.GetInstancesByLogGroupID(ctx, job.Args.LogID)
	if err != nil {
		w.parent.logger.WarnContext(ctx, "failed to list instances for Discord announcements", slog.Any("error", err))
	} else {
		for ordinal := range persistedInstances {
			if _, err := w.parent.queue.Insert(ctx, chroniclebot.ArgsAnnounceRaidLog{
				LogGroupID: job.Args.LogID, InstanceOrdinal: int32(ordinal),
			}, nil); err != nil {
				w.parent.logger.WarnContext(ctx, "failed to enqueue Discord announcement",
					slog.Int("instance_ordinal", ordinal), slog.Any("error", err))
			}
		}
	}
	// Only a log's first parse notifies its uploader; reparses and appends are
	// replacements.
	if !job.Args.Replacement {
		if _, err := w.parent.queue.Insert(ctx, chroniclebot.ArgsNotifyUploadProcessed{LogGroupID: job.Args.LogID}, nil); err != nil {
			w.parent.logger.WarnContext(ctx, "failed to enqueue upload processed notification", slog.Any("error", err))
		}
	}

	return nil
}

func armoryProvenanceInstanceID(instanceID uuid.UUID, unlisted bool) uuid.UUID {
	if unlisted {
		return uuid.Nil
	}
	return instanceID
}

func (w *WorkerLogParse) NextRetry(job *river.Job[ArgsLogParse]) time.Time {
	next := (&river.DefaultClientRetryPolicy{}).NextRetry(job.JobRow)
	return next.Add(time.Second * 60) // Make it a little slower to retry.
}

type logParseInstanceBuilder struct {
	realmCatalog *participantRealmCatalog
	db           *unitdb.Units
	instanceID   uuid.UUID

	categories map[guid.GUID]unitdb.Category
	accounted  map[guid.GUID]struct{}
	units      []database.InsertInstanceUnitsParams
	players    []database.InsertInstancePlayersParams

	participantAccounted map[guid.GUID]struct{}
	participants         []database.InsertInstancePlayersParams
	inserted             bool
}

func newInstanceBuilder(db *unitdb.Units, instanceID uuid.UUID) *logParseInstanceBuilder {
	return &logParseInstanceBuilder{
		db:                   db,
		instanceID:           instanceID,
		accounted:            make(map[guid.GUID]struct{}),
		participantAccounted: make(map[guid.GUID]struct{}),

		units: make([]database.InsertInstanceUnitsParams, 0),
		// players can include extra players seen but not active.
		// participants did damage or healing, or controlled a vehicle in the zone.
		players:      make([]database.InsertInstancePlayersParams, 0),
		participants: make([]database.InsertInstancePlayersParams, 0),
	}
}

func (w *logParseInstanceBuilder) insert(ctx context.Context, tx database.Store) error {
	if w.inserted {
		return fmt.Errorf("already inserted")
	}
	defer func() {
		w.inserted = true
	}()

	unitsRes := tx.InsertInstanceUnits(ctx, w.units)
	if err := unitsRes.Close(); err != nil {
		return fmt.Errorf("insert instance units: %w", err)
	}

	playerRes := tx.InsertInstancePlayers(ctx, w.participants)
	if err := playerRes.Close(); err != nil {
		return fmt.Errorf("insert instance players: %w", err)
	}
	return nil
}

func (w *logParseInstanceBuilder) participateFinalized(finalized *instances.FinalizedInstance) {
	for id := range finalized.Guilds.Participant {
		w.participate(id)
	}
	// Vehicle-only players need a roster entry even without direct damage or
	// healing. Finalized intervals are already scoped to this instance. Reuse
	// known Combatants through participate, without changing ranking attribution.
	for _, interval := range finalized.VehicleMetadata.Intervals {
		if interval.ControllerGUID != 0 && interval.ControllerGUID.IsPlayer() {
			w.participate(interval.ControllerGUID)
		}
	}
}

func (w *logParseInstanceBuilder) participate(ids ...guid.GUID) {
	for _, id := range ids {
		if id == 0x0000000000000000 {
			continue
		}
		if _, ok := w.participantAccounted[id]; ok {
			continue
		}
		unitData, _ := w.db.Get(id)
		playerData, ok := w.db.GetPlayer(id)
		if ok {
			level := unitData.Level
			if playerData.Level != nil && *playerData.Level > 0 {
				level = *playerData.Level
			}

			w.participantAccounted[id] = struct{}{}
			w.participants = append(w.participants, database.InsertInstancePlayersParams{
				InstanceID: w.instanceID,
				UnitGuid:   id,
				Name:       playerData.Name,
				RealmID:    w.realmCatalog.resolve(playerData.RawRealm),
				Level:      level,
				Class:      db2sdk.HeroClassToDB(playerData.HeroClass),
				Race:       validRaceOrUnknown(playerData.Race),
				Faction:    db2sdk.HeroFactionToDB(playerData.Faction),
			})
			continue
		}
	}
}

// validRaceOrUnknown converts a parsed race to a database enum value,
// falling back to "Unknown" if the race string is empty or invalid.
func validRaceOrUnknown(race types.HeroRaces) database.WowPlayableRace {
	r := database.WowPlayableRace(race)
	if !r.Valid() {
		return database.WowPlayableRaceUnknown
	}
	return r
}

func (w *logParseInstanceBuilder) seen(ids ...guid.GUID) {
	for _, id := range ids {
		if id == 0x0000000000000000 {
			// TODO: Where does this bug come from?
			continue
		}
		if _, ok := w.accounted[id]; ok {
			continue
		}
		w.accounted[id] = struct{}{}
		if id.IsPlayer() {
			playerData, ok := w.db.GetPlayer(id)
			if ok {
				w.players = append(w.players, database.InsertInstancePlayersParams{
					InstanceID: w.instanceID,
					UnitGuid:   id,
					Name:       playerData.Name,
					Level:      -1,
					Class:      db2sdk.HeroClassToDB(playerData.HeroClass),
					Race:       validRaceOrUnknown(playerData.Race),
					Faction:    db2sdk.HeroFactionToDB(playerData.Faction),
				})
				continue
			}

			unitInfo, ok := w.db.Get(id)
			if ok {
				w.players = append(w.players, database.InsertInstancePlayersParams{
					InstanceID: w.instanceID,
					UnitGuid:   id,
					Name:       unitInfo.Name,
					Level:      -1,
					Class:      database.WowPlayableClassUNKNOWN,
					Race:       database.WowPlayableRaceUnknown,
				})
				continue
			}

			w.players = append(w.players, database.InsertInstancePlayersParams{
				InstanceID: w.instanceID,
				UnitGuid:   id,
				Name:       "Unknown Player",
				Level:      -1,
				Class:      database.WowPlayableClassUNKNOWN,
				Race:       database.WowPlayableRaceUnknown,
			})

			continue
		}

		category := w.categories[id]
		if category == "" {
			category = w.db.Category(id)
		}
		entry, _ := id.GetEntry()
		unitInfo, ok := w.db.Get(id)
		if ok {
			w.units = append(w.units, database.InsertInstanceUnitsParams{
				InstanceID: w.instanceID,
				UnitGuid:   id,
				Name:       unitInfo.Name,
				Entry:      int32(entry),
				OwnerGuid:  unitInfo.Owner,
				Category:   string(category),
			})
			continue
		}

		w.units = append(w.units, database.InsertInstanceUnitsParams{
			InstanceID: w.instanceID,
			UnitGuid:   id,
			Name:       unitname.ByGUID(id),
			Category:   string(category),
			Entry:      int32(entry),
		})
	}
}

func buildIdentityReport(cs *creatures.Creatures) *chroniclesdk.IdentityReport {
	rpt := &chroniclesdk.IdentityReport{
		ZoneSpells: make(map[string][]chroniclesdk.IdentitySpell),
		UnitSpells: make(map[uint32][]string),
	}

	for zone, spells := range cs.ZoneSpells {
		for spellID, count := range spells {
			rpt.ZoneSpells[zone] = append(rpt.ZoneSpells[zone], chroniclesdk.IdentitySpell{
				SpellID: int32(spellID),
				Count:   count,
			})
		}
	}

	for entryID, spells := range cs.UnitSpells {
		names := make([]string, 0, len(spells))
		for name := range spells {
			names = append(names, name)
		}
		rpt.UnitSpells[entryID] = names
	}

	return rpt
}

func newArgsLogParse(ctx context.Context, logID uuid.UUID, parseGeneration int64, verbose bool, identityMode bool, profile bool, realmID uuid.UUID) ArgsLogParse {
	return ArgsLogParse{
		LogID:           logID,
		ParseGeneration: parseGeneration,
		RealmID:         realmID,
		TenantID:        servicetenant.TenantIDFromContext(ctx),
		Verbose:         verbose,
		IdentityMode:    identityMode,
		Profile:         profile,
	}
}

func newReplacementArgsLogParse(ctx context.Context, logID uuid.UUID, parseGeneration int64, verbose bool, identityMode bool, profile bool, realmID uuid.UUID, previousRankingRunIDs []uuid.UUID) ArgsLogParse {
	args := newArgsLogParse(ctx, logID, parseGeneration, verbose, identityMode, profile, realmID)
	args.Replacement = true
	args.PreviousRankingRunIDs = rankingargs.NormalizeIDs(previousRankingRunIDs)
	return args
}

func (c *Chronicle) EnqueueParseLog(ctx context.Context, log database.WoWLogGroup, verbose bool, identityMode bool, realmID uuid.UUID) (*rivertype.JobInsertResult, error) {
	res, err := c.queue.Insert(ctx, newArgsLogParse(ctx, log.ID, log.ParseGeneration, verbose, identityMode, false, realmID), &river.InsertOpts{
		Tags: []string{
			fmt.Sprintf("owner_%s", log.Owner.String()),
		},
	})

	return res, err
}

func momentToDatabaseMoment(t *period.Moment) *database.PeriodMoment {
	if t == nil {
		return nil
	}
	mt := reflect.TypeOf(t.Timestamp)
	// Use jsontransform to simplify nested types (e.g., Spell -> {id, name})
	msgData, _ := jsontransform.MarshalForStorage(t.Timestamp)

	return &database.PeriodMoment{
		Timestamp:   t.Timestamp.Date(),
		Reason:      t.String(),
		MessageType: mt.String(),
		Message:     msgData,
	}
}

// detectAndLinkDuplicate finds existing instances that look like the same raid
// (same realm, zone name, overlapping start time, >50% player overlap) and
// links them via duplicate_group_id.
func detectAndLinkDuplicate(
	ctx context.Context,
	tx database.Store,
	instanceID uuid.UUID,
	realmID uuid.UUID,
	name string,
	maxPlayers int32,
	startTime pgtype.Timestamptz,
	players []database.InsertInstancePlayersParams,
) ([]uuid.UUID, error) {
	windowStart := database.Timestamptz(startTime.Time.Add(-30 * time.Minute))
	windowEnd := database.Timestamptz(startTime.Time.Add(30 * time.Minute))

	candidates, err := tx.FindDuplicateInstanceCandidates(ctx, database.FindDuplicateInstanceCandidatesParams{
		RealmID:     realmID,
		Name:        name,
		MaxPlayers:  maxPlayers,
		WindowStart: windowStart,
		WindowEnd:   windowEnd,
		ExcludeID:   instanceID,
	})
	if err != nil {
		return nil, fmt.Errorf("find duplicate candidates: %w", err)
	}

	// Build a set of our player GUIDs for fast lookup.
	ourPlayers := make(map[guid.GUID]struct{}, len(players))
	for _, p := range players {
		ourPlayers[p.UnitGuid] = struct{}{}
	}

	// Collect all candidates with sufficient player overlap.
	var matched []database.FindDuplicateInstanceCandidatesRow
	for _, candidate := range candidates {
		candidateGUIDs, err := tx.InstancePlayerGUIDsByInstanceID(ctx, candidate.ID)
		if err != nil {
			continue
		}

		// Count overlapping players.
		overlap := 0
		for _, g := range candidateGUIDs {
			if _, ok := ourPlayers[g]; ok {
				overlap++
			}
		}

		// Require >50% overlap relative to the larger roster.
		maxSize := len(ourPlayers)
		if len(candidateGUIDs) > maxSize {
			maxSize = len(candidateGUIDs)
		}
		if maxSize == 0 || float64(overlap)/float64(maxSize) <= 0.5 {
			continue
		}

		matched = append(matched, candidate)
	}

	if len(matched) == 0 {
		return []uuid.UUID{instanceID}, nil
	}

	// Pick a canonical group ID: prefer the first existing group, otherwise
	// use the first matched candidate's own ID as the anchor.
	groupID := uuid.NullUUID{}
	for _, m := range matched {
		if m.DuplicateGroupID.Valid {
			groupID = m.DuplicateGroupID
			break
		}
	}
	if !groupID.Valid {
		groupID = uuid.NullUUID{UUID: matched[0].ID, Valid: true}
	}

	// Collect all IDs (matched candidates + our own instance). The query
	// also reassigns any instance whose duplicate_group_id matches one of
	// these IDs, merging previously-separate groups in one statement.
	ids := make([]uuid.UUID, 0, len(matched)+1)
	affectedIDs := make([]uuid.UUID, 0, len(matched)*2+2)
	for _, m := range matched {
		ids = append(ids, m.ID)
		affectedIDs = append(affectedIDs, m.ID)
		if m.DuplicateGroupID.Valid {
			affectedIDs = append(affectedIDs, m.DuplicateGroupID.UUID)
		}
	}
	ids = append(ids, instanceID)
	affectedIDs = append(affectedIDs, instanceID, groupID.UUID)

	if err := serviceratings.EnqueueSourceRepairTx(ctx, tx, affectedIDs); err != nil {
		return nil, err
	}
	if err := tx.SetDuplicateGroupIDs(ctx, database.SetDuplicateGroupIDsParams{
		DuplicateGroupID: groupID,
		Ids:              ids,
	}); err != nil {
		return nil, fmt.Errorf("set duplicate group: %w", err)
	}

	return affectedIDs, nil
}

// shouldRecordDPSRankings reports whether the instance satisfies its raid-wide
// level requirement. A single violation disqualifies every boss and trash rank.
func shouldRecordDPSRankings(finalized *instances.FinalizedInstance) bool {
	if finalized.Rankings == nil || finalized.Rankings.Speedrun == nil || finalized.Rankings.Speedrun.LevelRange == nil {
		return true
	}
	return finalized.Rankings.Speedrun.LevelRange.Satisfied
}

// insertDPSRankings persists per-player DPS rankings for each clean-kill encounter.
// Roles are computed statistically from damage done/taken/healing per encounter.
func insertDPSRankings(
	ctx context.Context,
	tx *authz.AuthzTX,
	finalized *instances.FinalizedInstance,
	dbinstance database.LogInstance,
	instanceName string,
	realmName string,
	datasetID uuid.UUID,
	flavor database.WoWFlavor,
	talentTreeData *talents.TalentTreeData,
) error {
	if !shouldRecordDPSRankings(finalized) {
		return nil
	}

	for _, enc := range finalized.Encounters {
		dpsResult, ok := finalized.Rankings.DPS[enc.Combat.EncounterID]
		if !ok {
			continue
		}
		if !enc.Boss {
			continue // non-boss encounters go to trash aggregation
		}
		if enc.KillType != encounter.KillTypeClean && enc.KillType != encounter.KillTypePartial {
			continue
		}
		encounterDurationSecs := enc.Combat.End.Sub(enc.Combat.Start).Seconds()
		rankingDurationSecs := encounterDurationSecs
		if enc.RankingWindow != nil {
			rankingDurationSecs = enc.RankingWindow.End.Sub(enc.RankingWindow.Start).Seconds()
		}

		survivabilityResult := finalized.Rankings.Survivability[enc.Combat.EncounterID]

		// Sum pet/totem damage and healing into their owner's totals.
		// The DPS tracker records metrics under the raw caster GUID (pet or player).
		// We need to attribute pet contributions to the owning player.
		ownerDamage := make(map[guid.GUID]int64)   // owner GUID → ranked damage from pets
		ownerUnranked := make(map[guid.GUID]int64) // owner GUID → unranked damage from pets
		ownerHealing := make(map[guid.GUID]int64)  // owner GUID → additional healing from pets/totems
		ownerAbsorb := make(map[guid.GUID]int64)   // owner GUID → additional absorbs from pets/totems
		for _, stats := range dpsResult.Units {
			if stats.OwnerGUID != nil && !stats.IsPlayer {
				ownerDamage[*stats.OwnerGUID] += stats.RankedDamageDone
				ownerUnranked[*stats.OwnerGUID] += stats.UnrankedDamageDone
				ownerHealing[*stats.OwnerGUID] += stats.HealingDone
				ownerAbsorb[*stats.OwnerGUID] += stats.HealingAbsorbed
			}
		}

		// Compute statistical roles for this encounter (using player+pet damage).
		playerMetrics := make(map[guid.GUID]wowspec.PlayerMetrics)
		for unitGUID, stats := range dpsResult.Units {
			if !stats.IsPlayer {
				continue
			}
			var class, spec string
			var playerLevel int32
			if player, ok := finalized.Guilds.Players[unitGUID]; ok {
				class = string(db2sdk.HeroClassToDB(player.HeroClass))
				if player.Level != nil {
					playerLevel = *player.Level
				}
			}
			if stats.InferredSpecialization != nil {
				spec = stats.InferredSpecialization.Spec
			} else if stats.Talents != nil && class != "" {
				spec = wowspec.InferSpecAtLevel(class, stats.Talents.Summary, playerLevel)
			}
			playerMetrics[unitGUID] = wowspec.PlayerMetrics{
				DamageDone:  stats.RankedDamageDone + ownerDamage[unitGUID],
				DamageTaken: stats.DamageTaken,
				HealingDone: stats.HealingDone + ownerHealing[unitGUID] + stats.HealingAbsorbed + ownerAbsorb[unitGUID],
				Class:       class,
				Spec:        spec,
			}
		}
		roles := wowspec.InferRoles(playerMetrics)

		for unitGUID, stats := range dpsResult.Units {
			if !stats.IsPlayer {
				continue
			}
			player, ok := finalized.Guilds.Players[unitGUID]
			if !ok {
				continue
			}

			className := string(db2sdk.HeroClassToDB(player.HeroClass))
			// Use the per-encounter talent snapshot from the DPS tracker,
			// not the armory tracker's final state, so mid-raid respecs
			// and respec invalidation are correctly captured.
			spec, subSpec, talentLayout, talentSummary := extractTalentInfoFromSnapshot(className, stats.Talents, stats.InferredSpecialization, stats.ObservedForm, player.Level, flavor, talentTreeData)

			var talentBuildID uuid.NullUUID
			if talentLayout != "" {
				tbID, err := tx.UpsertTalentBuild(ctx, database.UpsertTalentBuildParams{
					DatasetID:     datasetID,
					PlayerClass:   className,
					TalentSummary: talentSummary,
					TalentLayout:  talentLayout,
					Spec:          spec,
					SubSpec:       pgtype.Text{String: subSpec, Valid: subSpec != ""},
				})
				if err != nil {
					if database.IsRLSViolation(err) {
						return fmt.Errorf("server realm %q is not included in the root domain tenant: upsert talent build: %w", realmName, err)
					}
					return fmt.Errorf("upsert talent build for %s: %w", player.Name, err)
				}
				talentBuildID = uuid.NullUUID{UUID: tbID, Valid: true}
			}

			var playerLevel int16
			if player.Level != nil {
				playerLevel = int16(*player.Level)
			}

			totalDamage := stats.RankedDamageDone + ownerDamage[unitGUID]
			totalUnranked := stats.UnrankedDamageDone + ownerUnranked[unitGUID]
			dps := float64(totalDamage) / rankingDurationSecs
			totalHealing := stats.HealingDone + ownerHealing[unitGUID]
			totalAbsorbed := stats.HealingAbsorbed + ownerAbsorb[unitGUID]
			hps := float64(totalHealing+totalAbsorbed) / rankingDurationSecs
			playerSurvivability := rankings.PlayerSurvivability{AliveDurationSecs: rankingDurationSecs, AlivePercentage: 100}
			if survivabilityResult != nil {
				if tracked, ok := survivabilityResult.Players[unitGUID]; ok {
					playerSurvivability = tracked
				}
			}

			playerGuildName := findPlayerGuild(finalized.Guilds.Guilds, unitGUID)

			err := tx.InsertEncounterDpsRanking(ctx, database.InsertEncounterDpsRankingParams{
				EncounterID: uuid.NullUUID{
					UUID:  enc.Combat.EncounterID,
					Valid: true,
				},
				InstanceID:         dbinstance.ID,
				EncounterName:      enc.Name,
				InstanceName:       instanceName,
				PlayerGuid:         unitGUID.String(),
				PlayerName:         player.Name,
				PlayerClass:        className,
				PlayerSpec:         spec,
				PlayerSubSpec:      subSpec,
				PlayerRole:         roles[unitGUID],
				PlayerLevel:        playerLevel,
				TalentBuildID:      talentBuildID,
				DifficultyName:     enc.Combat.Difficulty,
				EncounterVariant:   pgtype.Text{String: enc.Variant, Valid: enc.Variant != ""},
				MaxPlayers:         int16(dbinstance.MaxPlayers),
				RealmID:            dbinstance.RealmID,
				RealmName:          realmName,
				GuildID:            uuid.NullUUID{}, // guild_name is sufficient; avoid FK constraint issues
				GuildName:          playerGuildName,
				DamageDone:         totalDamage,
				UnrankedDamageDone: totalUnranked,
				DurationSecs:       rankingDurationSecs,
				Dps:                dps,
				HealingDone:        totalHealing,
				AbsorbedDone:       totalAbsorbed,
				Hps:                hps,
				AlivePercentage:    pgtype.Float8{Float64: playerSurvivability.AlivePercentage, Valid: true},
				PlayerDeaths:       pgtype.Int4{Int32: playerSurvivability.Deaths, Valid: true},
				LogHashedSlug:      dbinstance.HashedSlug.String,
				KilledAt:           database.Timestamptz(enc.Combat.End),
			})
			if err != nil {
				if database.IsRLSViolation(err) {
					return fmt.Errorf("server realm %q is not included in the root domain tenant: insert dps ranking for %s on %s: %w", realmName, player.Name, enc.Name, err)
				}
				return fmt.Errorf("insert dps ranking for %s on %s: %w", player.Name, enc.Name, err)
			}
		}
	}

	// Aggregate trash only when the whole log has one difficulty. A Normal
	// trash pull must not be credited to a Heroic boss cohort, even though it
	// does not invalidate the Heroic clear itself.
	if !dbinstance.MixedDifficulty && len(summarizeEncounterDifficulties(finalized.Encounters).All) <= 1 {
		if err := insertTrashRankings(ctx, tx, finalized, dbinstance, instanceName, realmName, datasetID, flavor, talentTreeData); err != nil {
			return err
		}
	}
	return nil
}

// trashPlayerKey groups trash damage by player GUID + spec.
// A player who respecs mid-raid gets separate trash rows per spec.
type trashPlayerKey struct {
	GUID    guid.GUID
	Spec    string
	SubSpec string
}

// trashPlayerAccum accumulates trash stats for one (player, spec) pair.
type trashPlayerAccum struct {
	DamageDone        int64
	DamageTaken       int64
	HealingDone       int64
	AbsorbedDone      int64
	Deaths            int32
	AliveDurationSecs float64
	DurationSecs      float64
	Talents           *combatant.Talents
	TalentLayout      string
	TalentSummary     []int16
	LastKilledAt      time.Time
}

func insertTrashRankings(
	ctx context.Context,
	tx *authz.AuthzTX,
	finalized *instances.FinalizedInstance,
	dbinstance database.LogInstance,
	instanceName string,
	realmName string,
	datasetID uuid.UUID,
	flavor database.WoWFlavor,
	talentTreeData *talents.TalentTreeData,
) error {
	accum := make(map[trashPlayerKey]*trashPlayerAccum)

	for _, enc := range finalized.Encounters {
		if enc.Boss {
			continue // only trash
		}
		if enc.KillType != encounter.KillTypeClean {
			continue
		}
		dpsResult, ok := finalized.Rankings.DPS[enc.Combat.EncounterID]
		if !ok {
			continue
		}
		durationSecs := enc.Combat.End.Sub(enc.Combat.Start).Seconds()
		if durationSecs < MinimumCombatTimeForRankings {
			continue
		}

		survivabilityResult := finalized.Rankings.Survivability[enc.Combat.EncounterID]

		// Sum pet damage and healing into owner for this encounter.
		ownerDamage := make(map[guid.GUID]int64)
		ownerHealing := make(map[guid.GUID]int64)
		ownerAbsorb := make(map[guid.GUID]int64)
		for _, stats := range dpsResult.Units {
			if stats.OwnerGUID != nil && !stats.IsPlayer {
				ownerDamage[*stats.OwnerGUID] += stats.DamageDone
				ownerHealing[*stats.OwnerGUID] += stats.HealingDone
				ownerAbsorb[*stats.OwnerGUID] += stats.HealingAbsorbed
			}
		}

		for unitGUID, stats := range dpsResult.Units {
			if !stats.IsPlayer {
				continue
			}
			player := finalized.Guilds.Players[unitGUID]
			className := string(db2sdk.HeroClassToDB(player.HeroClass))
			spec, subSpec, talentLayout, talentSummary := extractTalentInfoFromSnapshot(className, stats.Talents, stats.InferredSpecialization, stats.ObservedForm, player.Level, flavor, talentTreeData)

			key := trashPlayerKey{GUID: unitGUID, Spec: spec, SubSpec: subSpec}
			a, ok := accum[key]
			if !ok {
				a = &trashPlayerAccum{
					Talents:       stats.Talents,
					TalentLayout:  talentLayout,
					TalentSummary: talentSummary,
				}
				accum[key] = a
			}
			a.DamageDone += stats.DamageDone + ownerDamage[unitGUID]
			a.DamageTaken += stats.DamageTaken
			a.HealingDone += stats.HealingDone + ownerHealing[unitGUID]
			a.AbsorbedDone += stats.HealingAbsorbed + ownerAbsorb[unitGUID]
			playerSurvivability := rankings.PlayerSurvivability{AliveDurationSecs: durationSecs, AlivePercentage: 100}
			if survivabilityResult != nil {
				if tracked, ok := survivabilityResult.Players[unitGUID]; ok {
					playerSurvivability = tracked
				}
			}
			a.AliveDurationSecs += playerSurvivability.AliveDurationSecs
			a.Deaths += playerSurvivability.Deaths
			a.DurationSecs += durationSecs
			if enc.Combat.End.After(a.LastKilledAt) {
				a.LastKilledAt = enc.Combat.End
			}
		}
	}

	if len(accum) == 0 {
		return nil
	}

	// Compute roles from the aggregated metrics.
	playerMetrics := make(map[trashPlayerKey]wowspec.PlayerMetrics, len(accum))
	for key, a := range accum {
		var class string
		if player, ok := finalized.Guilds.Players[key.GUID]; ok {
			class = string(db2sdk.HeroClassToDB(player.HeroClass))
		}
		playerMetrics[key] = wowspec.PlayerMetrics{
			DamageDone:  a.DamageDone,
			DamageTaken: a.DamageTaken,
			HealingDone: a.HealingDone,
			Class:       class,
			Spec:        key.Spec,
		}
	}
	roles := wowspec.InferRoles(playerMetrics)

	for key, a := range accum {
		player, ok := finalized.Guilds.Players[key.GUID]
		if !ok {
			continue
		}
		if a.DurationSecs < MinimumCombatTimeForRankings {
			continue
		}

		className := string(db2sdk.HeroClassToDB(player.HeroClass))

		var talentBuildID uuid.NullUUID
		if a.TalentLayout != "" {
			tbID, err := tx.UpsertTalentBuild(ctx, database.UpsertTalentBuildParams{
				DatasetID:     datasetID,
				PlayerClass:   className,
				TalentSummary: a.TalentSummary,
				TalentLayout:  a.TalentLayout,
				Spec:          key.Spec,
				SubSpec:       pgtype.Text{String: key.SubSpec, Valid: key.SubSpec != ""},
			})
			if err != nil {
				if database.IsRLSViolation(err) {
					return fmt.Errorf("server realm %q is not included in the root domain tenant: upsert trash talent build: %w", realmName, err)
				}
				return fmt.Errorf("upsert trash talent build for %s: %w", player.Name, err)
			}
			talentBuildID = uuid.NullUUID{UUID: tbID, Valid: true}
		}

		var playerLevel int16
		if player.Level != nil {
			playerLevel = int16(*player.Level)
		}

		dps := float64(a.DamageDone) / a.DurationSecs
		hps := float64(a.HealingDone+a.AbsorbedDone) / a.DurationSecs
		alivePercentage := a.AliveDurationSecs / a.DurationSecs * 100

		playerGuildName := findPlayerGuild(finalized.Guilds.Guilds, key.GUID)

		err := tx.InsertEncounterDpsRanking(ctx, database.InsertEncounterDpsRankingParams{
			EncounterID:     uuid.NullUUID{}, // NULL for trash
			InstanceID:      dbinstance.ID,
			EncounterName:   "Trash",
			InstanceName:    instanceName,
			PlayerGuid:      key.GUID.String(),
			PlayerName:      player.Name,
			PlayerClass:     className,
			PlayerSpec:      key.Spec,
			PlayerSubSpec:   key.SubSpec,
			PlayerRole:      roles[key],
			PlayerLevel:     playerLevel,
			TalentBuildID:   talentBuildID,
			DifficultyName:  dbinstance.DifficultyName,
			MaxPlayers:      int16(dbinstance.MaxPlayers),
			RealmID:         dbinstance.RealmID,
			RealmName:       realmName,
			GuildID:         uuid.NullUUID{}, // guild_name is sufficient; avoid FK constraint issues
			GuildName:       playerGuildName,
			DamageDone:      a.DamageDone,
			DurationSecs:    a.DurationSecs,
			Dps:             dps,
			HealingDone:     a.HealingDone,
			AbsorbedDone:    a.AbsorbedDone,
			Hps:             hps,
			AlivePercentage: pgtype.Float8{Float64: alivePercentage, Valid: true},
			PlayerDeaths:    pgtype.Int4{Int32: a.Deaths, Valid: true},
			LogHashedSlug:   dbinstance.HashedSlug.String,
			KilledAt:        database.Timestamptz(a.LastKilledAt),
		})
		if err != nil {
			if database.IsRLSViolation(err) {
				return fmt.Errorf("server realm %q is not included in the root domain tenant: insert trash ranking for %s: %w", realmName, player.Name, err)
			}
			return fmt.Errorf("insert trash ranking for %s (%s): %w", player.Name, key.Spec, err)
		}
	}
	return nil
}

// extractTalentInfoFromSnapshot returns the inferred spec, sub-spec, talent layout,
// and talent summary from a per-encounter talent snapshot.
func extractTalentInfoFromSnapshot(className string, playerTalents *combatant.Talents, inferred *combatant.InferredSpecialization, observedForm string, playerLevel *int32, flavor database.WoWFlavor, treeData *talents.TalentTreeData) (spec string, subSpec string, layout string, summary []int16) {
	if inferred != nil {
		return inferred.Spec, "", "", nil
	}
	if playerTalents == nil {
		return "Unknown", "", "", nil
	}
	var level int32
	if playerLevel != nil {
		level = *playerLevel
	}
	spec = wowspec.InferSpecAtLevel(className, playerTalents.Summary, level)
	subSpec = inferTalentSubSpec(className, spec, playerTalents, flavor, treeData)
	if flavor.Has(database.FlavorNightmareOfUrsol) && className == "DRUID" && spec == "Feral" && (observedForm == "Cat" || observedForm == "Bear") {
		subSpec = observedForm
	}
	summary = make([]int16, 3)
	for i, v := range playerTalents.Summary {
		summary[i] = int16(v)
	}
	for i, tree := range playerTalents.Trees {
		if i > 0 {
			layout += "}"
		}
		for _, rank := range tree {
			layout += fmt.Sprintf("%d", rank)
		}
	}
	return spec, subSpec, layout, summary
}

func inferTalentSubSpec(className, spec string, playerTalents *combatant.Talents, flavor database.WoWFlavor, treeData *talents.TalentTreeData) string {
	if !flavor.Has(database.FlavorNightmareOfUrsol) {
		return ""
	}

	type talentMarker struct {
		treeIndex int
		tabNames  []string
		name      string
	}
	type subSpecRule struct {
		classID       int32
		markerTalents []talentMarker
		matched       string
		fallback      string
	}

	var rule subSpecRule
	switch {
	case className == "DRUID" && spec == "Feral":
		rule = subSpecRule{
			classID: 11,
			markerTalents: []talentMarker{
				{treeIndex: 1, tabNames: []string{"Feral", "Feral Combat"}, name: "Thick Hide"},
				{treeIndex: 1, tabNames: []string{"Feral", "Feral Combat"}, name: "Feral Charge"},
				{treeIndex: 1, tabNames: []string{"Feral", "Feral Combat"}, name: "Feral Instinct"},
			},
			matched:  "Bear",
			fallback: "Cat",
		}
	case className == "SHAMAN" && spec == "Enhancement":
		rule = subSpecRule{
			classID: 7,
			markerTalents: []talentMarker{
				{treeIndex: 1, tabNames: []string{"Enhancement"}, name: "Totemic Alignment"},
				{treeIndex: 1, tabNames: []string{"Enhancement"}, name: "Ancestral Guardian"},
				{treeIndex: 1, tabNames: []string{"Enhancement"}, name: "Spirit Armor"},
			},
			matched:  "Tank",
			fallback: "DPS",
		}
	case className == "WARRIOR" && spec == "Fury":
		rule = subSpecRule{
			classID: 1,
			markerTalents: []talentMarker{
				{treeIndex: 2, tabNames: []string{"Protection"}, name: "Defiance"},
				{treeIndex: 1, tabNames: []string{"Fury"}, name: "Bloodthirst"},
			},
			matched: "Fury Prot",
		}
	default:
		return ""
	}

	// Nightmare of Ursol sub-specs form exactly two cohorts. Require every
	// marker talent; builds missing any marker retain the fallback cohort.
	// Talent names are resolved from the dataset so positional layouts remain
	// dataset-specific.
	markers := make(map[string]bool, len(rule.markerTalents))
	if treeData != nil {
		if classData, ok := treeData.Classes[rule.classID]; ok {
			for _, marker := range rule.markerTalents {
				for _, tab := range classData.Tabs {
					if !slices.ContainsFunc(marker.tabNames, func(name string) bool { return strings.EqualFold(name, tab.Name) }) {
						continue
					}
					for _, talent := range tab.Talents {
						if talent.TabIndex < 0 || int(talent.TabIndex) >= len(playerTalents.Trees[marker.treeIndex]) || playerTalents.Trees[marker.treeIndex][talent.TabIndex] == 0 {
							continue
						}
						if strings.EqualFold(talent.Name, marker.name) {
							markers[marker.name] = true
						}
					}
				}
			}
		}
	}
	for _, marker := range rule.markerTalents {
		if !markers[marker.name] {
			return rule.fallback
		}
	}
	return rule.matched
}

// findPlayerGuild returns the guild name for a player, or "" if not in a guild.
func findPlayerGuild(guilds map[string]map[guid.GUID]struct{}, playerGUID guid.GUID) string {
	for gName, members := range guilds {
		if _, ok := members[playerGUID]; ok {
			return gName
		}
	}
	return ""
}
