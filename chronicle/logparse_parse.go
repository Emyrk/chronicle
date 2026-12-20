package chronicle

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"time"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/combatlog/consumers"
	"github.com/Emyrk/chronicle/combatlog/parser/azerothcore"
	azencounters "github.com/Emyrk/chronicle/combatlog/parser/azerothcore/encounters"
	blizzardmodern "github.com/Emyrk/chronicle/combatlog/parser/blizzard/modern"
	"github.com/Emyrk/chronicle/combatlog/parser/common/creatures"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/registry"
	"github.com/Emyrk/chronicle/combatlog/parser/forever/scouting"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/messagesource"
	"github.com/Emyrk/chronicle/combatlog/parser/reorder"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realm"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/parserv2"
	"github.com/Emyrk/chronicle/combatlog/parser/wotlk"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/internal/gamedataoverrides"
	"github.com/google/uuid"
)

type overrideGameDB struct {
	gamedb.GameDB
	spells gamedb.SpellFetcher
	flavor database.WoWFlavor
}

func (f overrideGameDB) Spell(ctx context.Context, id chrondbc.SpellID) (*chrondbc.Spell, error) {
	spell, err := f.spells.Spell(ctx, id)
	if err != nil {
		return nil, err
	}
	clone := *spell
	gamedataoverrides.ApplySpell(f.flavor, &clone)
	return &clone, nil
}

func (f overrideGameDB) SpellsByName(ctx context.Context, name string) ([]*chrondbc.Spell, error) {
	spells, err := f.spells.SpellsByName(ctx, name)
	if err != nil {
		return nil, err
	}
	clones := make([]*chrondbc.Spell, 0, len(spells))
	for _, spell := range spells {
		clone := *spell
		clones = append(clones, &clone)
	}
	gamedataoverrides.ApplySpells(f.flavor, clones)
	return clones, nil
}

// parseResult holds everything produced by the parse phase that the
// finalization phase needs.
type parseResult struct {
	scoutingReference time.Time
	scoutingRealms    map[guid.GUID]uuid.UUID
	scouting          *scouting.Scouting
	encountersState   *encounters.State
	creaturesState    *creatures.Creatures
	consumers         *consumers.Consumers
	logCapabilities   []string
	duplicatedEvents  bool
	report            parseTimingReport
}

// parseTimingReport captures timing + metrics from the parse phase.
type parseTimingReport struct {
	loadFileDuration time.Duration
	parseDuration    time.Duration
	totalLines       int64
	consumerTimes    map[string]time.Duration
	missedSpells     map[int32]chroniclesdk.MissedSpell
}

// parseCombatLog loads log files, creates a format-specific parser, and
// consumes all events. It returns the encounter/creature state and timing
// metrics. The caller is responsible for finalization and DB insertion.
//
// preloadedFirst is optional pre-loaded data for files[0] (from the realm
// pre-scan). When non-nil, the first file is read from this buffer instead
// of re-downloading from object storage.
func (w *WorkerLogParse) parseCombatLog(
	ctx context.Context,
	logFormat database.LogFormat,
	files []database.LogFile,
	artifacts []database.LogGroupArtifact,
	gameDB gamedb.GameDB,
	reg *registry.Registry,
	identityMode bool,
	preloadedFirst []byte,
	preRealmName string,
	uploadRealmID, tenantID uuid.UUID,
) (*parseResult, error) {
	logLogger := w.parent.logger
	if !w.parent.EmitParsingLogs() {
		logLogger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}

	logCapabilities := initialLogCapabilities(logFormat)
	var scoutPlayers *scouting.Scouting
	var scoutRealms map[guid.GUID]uuid.UUID
	var identity *foreverIdentity
	var scoutCatalog *participantRealmCatalog
	var scoutAdvancer *scoutingAdvancer
	if logFormat == database.LogFormatV22Cleu {
		var err error
		scoutPlayers, err = w.loadForeverScouting(ctx, artifacts)
		if err != nil {
			return nil, err
		}
	}

	// Server-side logs still use the flavor registry for known instances so
	// rankings and speedrun rules are attached. The AzerothCore resolver adds
	// server-reported unit metadata and falls back to a generic instance for
	// zones Chronicle does not know yet.
	var encountersState *encounters.State
	if logFormat == database.LogFormatAzerothcoreMod {
		encountersState = azencounters.New(ctx, logLogger, reg, reg.Flavor())
	} else {
		encountersState = encounters.New(ctx, logLogger, reg)
	}

	durationModifiers, err := gameDB.DurationModifiers(ctx)
	if err != nil {
		return nil, fmt.Errorf("load aura duration modifiers: %w", err)
	}
	encountersState.Auras.SetDurationModifiers(durationModifiers)
	flavor, _ := parsectx.Flavor(ctx)
	overriddenGameDB := overrideGameDB{GameDB: gameDB, spells: gameDB, flavor: flavor}
	encountersState.SetSpellFetcher(overriddenGameDB)

	type consumableCatalogFetcher interface {
		Consumables(context.Context) (*chrondbc.ConsumableCatalog, error)
	}
	if fetcher, ok := gameDB.(consumableCatalogFetcher); ok {
		consumableCatalog, err := fetcher.Consumables(ctx)
		if err != nil {
			return nil, fmt.Errorf("load consumable catalog: %w", err)
		}
		encountersState.ConsumeTracker.SetCatalog(consumableCatalog)
	}

	// Seed the realm from the pre-scan so instances created before the
	// parser hits a REALM_INFO message already have realm context.
	if preRealmName != "" {
		encountersState.CurrentRealm = &realm.Info{RealmName: preRealmName}
	}

	var creaturesState *creatures.Creatures
	var c *consumers.Consumers
	if identityMode {
		creaturesState = creatures.New(logLogger, flavor)
		c = consumers.New(logLogger, encountersState, creaturesState)
	} else {
		c = consumers.New(logLogger, encountersState)
	}

	// loadFirstFile returns a reader for files[0], using preloaded data if
	// available to avoid re-downloading from object storage.
	loadFirstFile := func() (io.Reader, error) {
		if preloadedFirst != nil {
			return bytes.NewReader(preloadedFirst), nil
		}
		return w.loadFile(ctx, files[0])
	}

	parseStart := time.Now()
	var loadFileDuration time.Duration
	var totalLines int64

	var consumeErr error
	var duplicatedEvents bool
	switch logFormat {
	case database.LogFormat112aCcAddon:
		loadStart := time.Now()
		rdr, err := loadFirstFile()
		if err != nil {
			return nil, fmt.Errorf("load log file: %w", err)
		}
		loadFileDuration = time.Since(loadStart)

		p, err := parserv2.New(ctx, logLogger, rdr, overriddenGameDB, gameDB)
		if err != nil {
			return nil, fmt.Errorf("create v2 parser: %w", err)
		}
		c.Advancer = p
		consumeErr = c.ConsumeAll(ctx, p)
		if consumeErr != nil && !errors.Is(consumeErr, io.EOF) {
			return nil, fmt.Errorf("consume v2 log: %w", consumeErr)
		}
		duplicatedEvents = p.HasDuplicatedEvents()

		if p.SawRaidGroup() {
			logCapabilities = append(logCapabilities, "raidgroup")
		}

		logCapabilities = append(logCapabilities, observedUnitTelemetryCapabilities(
			p.SawUnitResources(),
			p.SawUnitPosition(),
		)...)

	case database.LogFormat243CcAddon, database.LogFormat335aCcAddon:
		logCapabilities = append(logCapabilities, "interrupt")
		loadStart := time.Now()
		data := preloadedFirst
		if data == nil {
			rdr, err := w.loadFile(ctx, files[0])
			if err != nil {
				return nil, fmt.Errorf("load log file: %w", err)
			}
			data, err = io.ReadAll(rdr)
			if err != nil {
				return nil, fmt.Errorf("read CLEU log file: %w", err)
			}
		}
		loadFileDuration = time.Since(loadStart)

		var p *wotlk.Parser
		var err error
		if logFormat == database.LogFormat243CcAddon {
			p, err = wotlk.NewTBC(ctx, logLogger, bytes.NewReader(data), overriddenGameDB, gameDB, reg)
		} else {
			p, err = wotlk.New(ctx, logLogger, bytes.NewReader(data), overriddenGameDB, gameDB, reg)
		}
		if err != nil {
			return nil, fmt.Errorf("create CLEU parser: %w", err)
		}
		p.SetRealmClockInfo(scanCompanionHeaderClock(data))
		c.Advancer = p
		var parseSource messagesource.MessageSource = p
		var sidekickSource *sidekickArtifactSource
		if logFormat == database.LogFormat335aCcAddon {
			sidekickArtifacts := make([]database.LogGroupArtifact, 0, len(artifacts))
			for _, artifact := range artifacts {
				if artifact.Kind == ArtifactKindSidekickStorage {
					sidekickArtifacts = append(sidekickArtifacts, artifact)
				}
			}
			if len(sidekickArtifacts) > 0 {
				sidekickSource = newSidekickArtifactSource(w.parent.Storage, w.parent.logger, sidekickArtifacts)
				parseSource = messagesource.NewInserter(parseSource, sidekickSource)
			}
		}
		consumeErr = c.ConsumeAll(ctx, parseSource)
		if consumeErr != nil && !errors.Is(consumeErr, io.EOF) {
			return nil, fmt.Errorf("consume CLEU log: %w", consumeErr)
		}
		totalLines = p.Metrics().TotalLinesParsed
		if p.SawRaidGroup() {
			logCapabilities = append(logCapabilities, "raidgroup")
		}
		var sawSidekickResources, sawSidekickPosition bool
		if sidekickSource != nil {
			sawSidekickResources = sidekickSource.SawUnitResources()
			sawSidekickPosition = sidekickSource.SawUnitPosition()
		}
		logCapabilities = append(logCapabilities, observedUnitTelemetryCapabilities(
			sawSidekickResources,
			sawSidekickPosition,
		)...)

	case database.LogFormatV9Cleu, database.LogFormatV22Cleu, database.LogFormatHermesproxy1142Cc, database.LogFormatCrusader253Cc:
		logCapabilities = append(logCapabilities, "interrupt")
		loadStart := time.Now()
		data := preloadedFirst
		if data == nil {
			rdr, err := w.loadFile(ctx, files[0])
			if err != nil {
				return nil, fmt.Errorf("load modern Blizzard CLEU log file: %w", err)
			}
			data, err = io.ReadAll(rdr)
			if err != nil {
				return nil, fmt.Errorf("read modern Blizzard CLEU log file: %w", err)
			}
		}
		loadFileDuration = time.Since(loadStart)

		if logFormat == database.LogFormatV22Cleu && scoutPlayers.Len() > 0 {
			var err error
			scoutCatalog, err = loadForeverIdentityCatalog(ctx, w.parent.Zed, tenantID)
			if err != nil {
				return nil, err
			}
			_, scoutRealms, identity = reconcileForeverScouting(scoutPlayers, &combatIdentity{}, scoutCatalog)
		}

		var p *blizzardmodern.Parser
		var err error
		switch logFormat {
		case database.LogFormatHermesproxy1142Cc:
			p, err = blizzardmodern.NewHermesProxy(ctx, logLogger, bytes.NewReader(data), overriddenGameDB, gameDB, reg)
			if err == nil {
				p.SetRealmClockInfo(scanCompanionHeaderClock(data))
			}
		case database.LogFormatCrusader253Cc:
			p, err = blizzardmodern.NewCrusader253(ctx, logLogger, bytes.NewReader(data), overriddenGameDB, gameDB, reg)
			if err == nil {
				p.SetRealmClockInfo(scanCompanionHeaderClock(data))
			}
		default:
			p, err = blizzardmodern.New(ctx, logLogger, bytes.NewReader(data), overriddenGameDB, gameDB, reg, logFormat)
		}
		if err != nil {
			return nil, fmt.Errorf("create modern Blizzard CLEU parser: %w", err)
		}
		c.Advancer = p
		var parseAdvancer consumers.Advancer = p
		if logFormat == database.LogFormatV22Cleu {
			encountersState.Units.SetPlayerRealmLookup(p)
			if identity != nil {
				identity.combat.(*combatIdentity).live = p
				encountersState.Units.SetPlayerRealmLookup(identity)
			}
			parseAdvancer = reorder.New(p, blizzardmodern.ReorderWindow)
			if scoutPlayers.Len() > 0 {
				scoutAdvancer = &scoutingAdvancer{source: parseAdvancer, players: scoutPlayers, realms: scoutRealms, identity: identity, catalog: scoutCatalog}
				parseAdvancer = scoutAdvancer
			}
		}
		consumeErr = c.ConsumeAll(ctx, parseAdvancer)
		if consumeErr != nil && !errors.Is(consumeErr, io.EOF) {
			return nil, fmt.Errorf("consume modern Blizzard CLEU log: %w", consumeErr)
		}
		totalLines = p.Metrics().TotalLinesParsed
		if p.SawRaidGroup() {
			logCapabilities = append(logCapabilities, "raidgroup")
		}

	case database.LogFormatAzerothcoreMod:
		logCapabilities = append(logCapabilities, "interrupt", "server-side")
		loadStart := time.Now()
		rdr, err := loadFirstFile()
		if err != nil {
			return nil, fmt.Errorf("load log file: %w", err)
		}
		loadFileDuration = time.Since(loadStart)

		p, err := azerothcore.New(ctx, logLogger, rdr, overriddenGameDB, gameDB)
		if err != nil {
			return nil, fmt.Errorf("create azerothcore parser: %w", err)
		}
		c.Advancer = p
		consumeErr = c.ConsumeAll(ctx, p)
		if consumeErr != nil && !errors.Is(consumeErr, io.EOF) {
			return nil, fmt.Errorf("consume azerothcore log: %w", consumeErr)
		}
		totalLines = p.Metrics().TotalLinesParsed

	default:
		return nil, fmt.Errorf("unknown log format %q", logFormat)
	}

	parseDuration := time.Since(parseStart)

	// Collect consumer timing + missed spells.
	timing := parseTimingReport{
		loadFileDuration: loadFileDuration,
		parseDuration:    parseDuration,
		totalLines:       totalLines,
	}

	consumerTimes := c.Times()
	if len(consumerTimes) > 0 {
		timing.consumerTimes = consumerTimes
	}

	type missedSpellEntry struct {
		Count int
		Name  string
	}
	type missedSpeller interface {
		MissedSpells() map[chrondbc.SpellID]missedSpellEntry
	}
	if ms, ok := c.Advancer.(missedSpeller); ok {
		missed := ms.MissedSpells()
		if len(missed) > 0 {
			timing.missedSpells = make(map[int32]chroniclesdk.MissedSpell, len(missed))
			for id, entry := range missed {
				timing.missedSpells[int32(id)] = chroniclesdk.MissedSpell{
					Count: entry.Count,
					Name:  entry.Name,
				}
			}
		}
	}

	if consumeErr != nil {
		return nil, consumeErr
	}

	if identity != nil {
		// Reconcile the original independent sources against COMPLETE raw evidence
		// before either direct scouting or encounter armory transactions can run.
		scoutPlayers, scoutRealms = finalizeForeverScouting(scoutPlayers, identity, scoutCatalog)
	}
	encountersState.Units.RefreshPlayerRealms()
	finalizeScoutingRealms(encountersState.Units, scoutRealms)

	var scoutingReference time.Time
	if scoutAdvancer != nil {
		scoutingReference = scoutAdvancer.end
	}
	return &parseResult{
		scoutingReference: scoutingReference,
		scoutingRealms:    scoutRealms,
		scouting:          scoutPlayers,
		encountersState:   encountersState,
		creaturesState:    creaturesState,
		consumers:         c,
		logCapabilities:   logCapabilities,
		duplicatedEvents:  duplicatedEvents,
		report:            timing,
	}, nil
}

func initialLogCapabilities(logFormat database.LogFormat) []string {
	capabilities := []string{"overheal", "absorb"}
	if logFormat == database.LogFormatV22Cleu {
		capabilities = append(capabilities, "unit-resources", "unit-position")
	}
	return capabilities
}

func observedUnitTelemetryCapabilities(resources, position bool) []string {
	var capabilities []string
	if resources {
		capabilities = append(capabilities, "unit-resources")
	}
	if position {
		capabilities = append(capabilities, "unit-position")
	}
	return capabilities
}

// loadFileBytes downloads and decompresses a log file, returning the raw bytes.
// Used by scanRealmName where we need bytes (not io.Reader) and don't want to
// consume the reader that loadFile returns.
func (w *WorkerLogParse) loadFileBytes(ctx context.Context, file database.LogFile) ([]byte, error) {
	rdr, err := w.loadFile(ctx, file)
	if err != nil {
		return nil, err
	}
	buf := &bytes.Buffer{}
	if _, err := io.Copy(buf, rdr); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// loadFile downloads and decompresses the base object plus all finalized
// append parts. Client-sequenced parts are ordered first by source sequence;
// legacy headerless parts follow in arrival order.
func (w *WorkerLogParse) loadFile(ctx context.Context, file database.LogFile) (io.Reader, error) {
	parts, err := listReadyLogFileParts(ctx, w.parent.Zed, w.parent.Storage, file.ID)
	if err != nil {
		return nil, err
	}
	return loadRawLogFileWithParts(ctx, w.parent.Storage, file, parts, true)
}
