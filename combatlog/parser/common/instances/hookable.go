package instances

import (
	"context"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parseoptions"
	"github.com/Emyrk/chronicle/combatlog/parser/common/armory"
	"github.com/Emyrk/chronicle/combatlog/parser/common/auras"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/characters/period"
	"github.com/Emyrk/chronicle/combatlog/parser/common/consumeevidence"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounterevents"
	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/instancehook"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/overviewmetrics"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/playercounters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/common/loot"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parseerrors"
	"github.com/Emyrk/chronicle/combatlog/parser/common/participants"
	"github.com/Emyrk/chronicle/combatlog/parser/common/phases"
	"github.com/Emyrk/chronicle/combatlog/parser/common/raidgroups"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/common/vehicles"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/realm"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/combatlog/parser/vanilla/creatures"
	wotlkcreatures "github.com/Emyrk/chronicle/combatlog/parser/wotlk/creatures"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/internal/timings"
	"github.com/google/uuid"
)

const (
	timingsPreprocessors              = "preprocessors"
	timingsProcessCharacters          = "process_characters"
	timingsProcessFightDetection      = "process_fight_detection"
	timingsProcessOngoingFightProcess = "ongoing_fight_process_events"
	timingsFinalizeFight              = "finalize_fight"
	timingsHooks                      = "hooks"

	finalizeTickInterval       = 2 * time.Second
	finalizeTickHorizon        = 5 * time.Minute
	bossDeathEncounterEndGrace = 100 * time.Millisecond
)

type Hookable struct {
	name        string
	derivedName *MultiInstanceZone
	Category    InstanceCategory
	timings     *timings.Accumulator
	logger      *slog.Logger
	units       *unitdb.Units
	// observedUnits is instance-local membership; units is shared across the log.
	observedUnits map[guid.GUID]struct{}

	// Static
	MatchesZoneF func(z zone.Zone) bool
	CurrentZone  zone.Zone
	activeMapID  uint32
	*identifier.Identifier
	verbose              bool
	realm                *realm.Info       // mostly static
	versions             map[string]string // addon/dependency versions from HEADER
	recorderGUID         *guid.GUID        // recording player GUID from HEADER
	encounterVariant     func(*encounter.Encounter) string
	preprocessors        []instancehook.Preprocessor
	hooks                []instancehook.Hook // TODO: unroll?
	engagementTracker    *rankings.EngagementTracker
	overviewTracker      *overviewmetrics.Tracker
	playerCounterTracker *playercounters.Tracker
	speedrunTracker      *rankings.SpeedrunTracker
	survivabilityTracker *rankings.SurvivabilityTracker
	dpsTracker           *rankings.DPSTracker
	rankingRules         *rankings.Rankings

	// derivedSpeedrunTrackers holds per-sub-instance speedrun trackers when
	// DerivedRankings is configured. At finalization the tracker matching the
	// derived name is selected.
	derivedSpeedrunTrackers map[string]*rankings.SpeedrunTracker
	derivedRankingRules     map[string]*rankings.Rankings

	// Live tracking data
	variantAuraSpells     map[int32]struct{}
	variantBossAuraSpells map[uint32][]int32
	variantAuraEvidence   map[uuid.UUID][]variantAuraObservation
	Auras                 *auras.Tracking
	Characters            *characters.Characters
	currentFight          *ongoingFight
	events                *encounterevents.Events
	lastActivity          time.Time
	completedFights       []encounter.Fight
	explicitEncounter     *messages.EncounterBoundary
	// Concurrent boss markers belong to the same fight, but each end only
	// retires its own marker. Keep the first marker as the routing anchor.
	explicitEncounters         map[int32]*messages.EncounterBoundary
	deferredEncounterEnd       *messages.EncounterBoundary
	flushingDeferredEnd        bool
	useEncounterWindow         func(database.WoWFlavor, int32, messages.Message) bool
	ignoredEncounterBoundaries map[int32]struct{}
	ignoredEncounterEnds       map[int32]struct{}
	bossDeathEndsExplicitFight bool
	lastProcessedAt            time.Time
	finalizing                 bool
	finalized                  bool

	// finalized references
	g                *armory.Tracker
	p                *participants.Tracker
	lootTracking     *loot.LootTracker
	vehicleTracker   *vehicles.Tracker
	raidGroupTracker *raidgroups.Tracker
}

type InstanceParams struct {
	Name                  string
	Category              InstanceCategory
	MatchesZone           func(z zone.Zone) bool
	Idf                   *identifier.Identifier
	Rankings              *rankings.Rankings
	Preprocessors         []instancehook.Preprocessor
	VariantAuraSpells     []int32
	VariantBossAuraSpells map[uint32][]int32
	ExtraHooks            []instancehook.Hook
	EncounterVariant      func(*encounter.Encounter) string

	UseEncounterWindow         func(database.WoWFlavor, int32, messages.Message) bool
	IgnoredEncounterBoundaries map[int32]struct{}
}

func (f *CommonFactory) NewHookable(ctx context.Context, logger *slog.Logger, db *unitdb.Units, z zone.Zone, flavor database.WoWFlavor) *Hookable {
	if z.MapID == 0 && len(f.MapIDs) == 1 {
		z.MapID = f.MapIDs[0]
	}

	var r *rankings.Rankings
	if f.FlavoredRankings != nil {
		r = f.FlavoredRankings(flavor)
	}
	name := f.Name
	if f.NameFromZone != nil {
		name = f.NameFromZone(ctx, z, flavor)
	}
	var preprocessors []instancehook.Preprocessor
	if f.Preprocessors != nil {
		preprocessors = f.Preprocessors()
	}
	var variant func(*encounter.Encounter) string
	if f.EncounterVariant != nil {
		variant = func(enc *encounter.Encounter) string { return f.EncounterVariant(enc, flavor, preprocessors) }
	}
	return NewHookable(ctx, logger, db, z, InstanceParams{
		Name:                  name,
		EncounterVariant:      variant,
		VariantAuraSpells:     f.VariantAuraSpells,
		VariantBossAuraSpells: f.VariantBossAuraSpells,
		Category:              f.Category,
		MatchesZone:           f.MatchZone,
		Idf:                   f.Hostiles(flavor),
		Rankings:              r,
		Preprocessors:         preprocessors,

		UseEncounterWindow:         f.UseEncounterWindow,
		IgnoredEncounterBoundaries: f.IgnoredEncounterBoundaries,
	})
}

func NewHookable(ctx context.Context, logger *slog.Logger, db *unitdb.Units, z zone.Zone, ip InstanceParams) *Hookable {
	p := participants.New()
	g := armory.New(db)
	_, talentData := parsectx.DatasetTalents(ctx)
	g.SetTalentData(talentData)

	combatantStrategy := EmitAllActive

	// Read the resolved flavor + format from the parse context (stamped in
	// logparse from the persisted columns). An unset context yields an empty
	// flavor, which falls through to the default vanilla factories.
	flavor, _ := parsectx.Flavor(ctx)
	format, _ := parsectx.Format(ctx)
	bossDeathEndsExplicitFight := flavor.Has(database.FlavorWoWForever) &&
		(format == database.LogFormatV9Cleu || format == database.LogFormatV22Cleu)

	// Select character factories based on flavor + format.
	var cres []characters.CharacterFactory
	switch format {
	case database.LogFormatAzerothcoreMod:
		// Server-side mod: minimal factories, emit all players. The transport
		// format, not the realm flavor, determines whether CHRONICLE_UNIT_INFO
		// supplies authoritative unit metadata.
		cres = wotlkcreatures.AzerothServersideCoreCharacterFactories()
		combatantStrategy = EmitAllPlayers
	default:
		// Client-side addon all the way up to WoTLK
		cres = wotlkcreatures.NewCharacterFactories(flavor)
	}

	chrs := characters.NewCharacters(db, cres, ip.Idf)
	chrs.SetNoKnownParticipantsAliveProvider(p.NoKnownParticipantsAlive)
	chrs.RegisterHook(p)

	// ClassificationEmitter needs a forward reference to the hookable for the emit callback.
	// We set the emit function after creating the hookable.
	ce := &ClassificationEmitter{
		units:      db,
		characters: chrs,
		identifier: ip.Idf,
	}
	chrs.RegisterHook(ce)

	cie := &CombatantInfoEmitter{
		armory:     g,
		characters: chrs,
		units:      db,
		strategy:   combatantStrategy,
	}
	chrs.RegisterHook(cie)

	var unitTelemetryEmitter *UnitTelemetryEmitter
	if format == database.LogFormatV22Cleu {
		unitTelemetryEmitter = newUnitTelemetryEmitter(chrs)
		chrs.RegisterHook(unitTelemetryEmitter)
	}

	engagementTracker := rankings.NewEngagementTracker(db)
	overviewTracker := overviewmetrics.NewTracker(db)
	playerCounterTracker := playercounters.NewTracker(db, ip.Idf)

	var dpsTracker *rankings.DPSTracker
	var survivabilityTracker *rankings.SurvivabilityTracker
	var speedrunTracker *rankings.SpeedrunTracker
	if ip.Rankings != nil {
		dpsTracker = rankings.NewDPSTracker(db, ip.Idf, ip.Rankings.Damage)
		survivabilityTracker = rankings.NewSurvivabilityTracker()
		if ip.Rankings.Speedrun != nil {
			speedrunTracker = rankings.NewSpeedrunTracker(*ip.Rankings.Speedrun, db, engagementTracker)
			chrs.RegisterHook(speedrunTracker)
		}
	}

	lootTracking := loot.New(db)

	hooks := append(ip.ExtraHooks, []instancehook.Hook{
		p,
		g,
		ce,
		cie,
		lootTracking,
		engagementTracker,
		overviewTracker,
		playerCounterTracker,
	}...)
	if unitTelemetryEmitter != nil {
		hooks = append(hooks, unitTelemetryEmitter)
	}
	switch format {
	case database.LogFormat112aCcAddon, database.LogFormat112aSuperwowAddon, database.LogFormat243CcAddon, database.LogFormatCrusader253Cc:
		// 1.12 and 2.4.3 omit overheals; Crusader 2.5.3 reports unreliable
		// values that the parser discards. For these formats, this hook
		// derives msg.Overheal from tracked health deficits. It MUST run before any
		// hook that reads Overheal (e.g. the DPS tracker's effective-healing
		// accumulation): hooks execute in slice order, and mutating hooks
		// registered after a reader leave the reader seeing Overheal == 0,
		// silently turning effective healing into total healing.
		hooks = append(hooks, &Overhealing{
			deficits: make(map[guid.GUID]int32),
		})
	}

	if dpsTracker != nil {
		hooks = append(hooks, dpsTracker)
	}
	if survivabilityTracker != nil {
		hooks = append(hooks, survivabilityTracker)
	}
	if speedrunTracker != nil {
		hooks = append(hooks, speedrunTracker)
	}

	c := &Hookable{
		name:                       ip.Name,
		Category:                   ip.Category,
		logger:                     logger,
		units:                      db,
		preprocessors:              ip.Preprocessors,
		variantAuraSpells:          variantAuraSpellSet(ip.VariantAuraSpells),
		variantBossAuraSpells:      ip.VariantBossAuraSpells,
		variantAuraEvidence:        make(map[uuid.UUID][]variantAuraObservation),
		encounterVariant:           ip.EncounterVariant,
		CurrentZone:                z,
		activeMapID:                z.MapID,
		MatchesZoneF:               ip.MatchesZone,
		Characters:                 chrs,
		Identifier:                 ip.Idf,
		events:                     encounterevents.NewEvents(),
		g:                          g,
		p:                          p,
		lootTracking:               lootTracking,
		hooks:                      hooks,
		engagementTracker:          engagementTracker,
		overviewTracker:            overviewTracker,
		playerCounterTracker:       playerCounterTracker,
		speedrunTracker:            speedrunTracker,
		survivabilityTracker:       survivabilityTracker,
		dpsTracker:                 dpsTracker,
		rankingRules:               ip.Rankings,
		verbose:                    parseoptions.IsVerbose(ctx),
		timings:                    timings.New(),
		completedFights:            make([]encounter.Fight, 0),
		useEncounterWindow:         ip.UseEncounterWindow,
		ignoredEncounterBoundaries: maps.Clone(ip.IgnoredEncounterBoundaries),
		ignoredEncounterEnds:       make(map[int32]struct{}),
		bossDeathEndsExplicitFight: bossDeathEndsExplicitFight,
	}

	cie.emit = func(evt *messages.Combatant) {
		if c.currentFight != nil && c.currentFight.active() {
			err := c.currentFight.Events.Process(evt)
			if err != nil {
				logger.Error("processing combatant info event in ongoing fight", slog.String("error", err.Error()))
			}
		}
	}

	ce.emit = func(evt *messages.UnitClassificationEvent) {
		if c.currentFight != nil && c.currentFight.active() {
			err := c.currentFight.Events.Process(evt)
			if err != nil {
				logger.Error("processing classification event in ongoing fight", slog.String("error", err.Error()))
			}
		}
	}

	if unitTelemetryEmitter != nil {
		unitTelemetryEmitter.emit = func(evt messages.Message) {
			if c.currentFight != nil && c.currentFight.active() {
				err := c.currentFight.Events.Process(evt)
				if err != nil {
					logger.Error("processing synthetic unit telemetry in ongoing fight", slog.String("error", err.Error()))
				}
			}
		}
	}

	return c
}

func (h *Hookable) AddHook(hook instancehook.Hook) {
	h.hooks = append(h.hooks, hook)
}

func (h *Hookable) AttachVehicleTracker(tracker *vehicles.Tracker) {
	h.vehicleTracker = tracker
}

func (h *Hookable) AttachRaidGroupTracker(tracker *raidgroups.Tracker) {
	h.raidGroupTracker = tracker
}

func (h *Hookable) ObserveMetadataAt(at time.Time) {
	if at.After(h.lastProcessedAt) {
		h.lastProcessedAt = at
	}
}

// ProcessRaidGroupMetadata keeps instance timing current and records composition
// changes in the active encounter without running normal combat hooks.
func (h *Hookable) ProcessRaidGroupMetadata(msg *messages.RaidGroup) error {
	h.ObserveUnits(msg)
	h.ObserveMetadataAt(msg.Date())
	if h.currentFight == nil || !h.currentFight.active() {
		return nil
	}
	return h.currentFight.Events.Process(msg)
}

// AttachAuraProjection creates and registers an aura projection adapter that
// references the shared parse-wide tracker. The adapter projects active auras
// into encounter event streams on the first real message after FightStarted,
// manages synthetic expiry, and forwards death notifications.
func (h *Hookable) AttachAuraProjection(tracker *auras.Tracking) {
	tracker.AddObserver(h.g.ObserveAura)
	proj := auras.NewProjection(tracker)
	proj.SetEmit(func(evt *messages.Aura) {
		if h.currentFight != nil && h.currentFight.active() {
			err := h.currentFight.Events.Process(evt)
			if err != nil {
				h.logger.Error("processing synthetic aura event in ongoing fight", slog.String("error", err.Error()))
			}
		}
	})
	h.Characters.RegisterHook(proj)
	h.Auras = tracker
	h.observeVariantAuras(tracker)
	// Prepend so projection events are emitted before hooks that might read them.
	h.hooks = append([]instancehook.Hook{proj}, h.hooks...)
}

// AttachConsumeCollector creates and registers a consume evidence collector
// that reads from the shared parse-wide Tracker and emits evidence into this
// instance's fight event stream.
func (h *Hookable) AttachConsumeCollector(auraTracker *auras.Tracking, shared *consumeevidence.Tracker) {
	col := consumeevidence.NewCollector(auraTracker, shared)
	col.SetEmit(func(evt *messages.Consume) {
		if h.currentFight != nil && h.currentFight.active() {
			err := h.currentFight.Events.Process(evt)
			if err != nil {
				h.logger.Error("processing consume event in ongoing fight", slog.String("error", err.Error()))
			}
		}
	})
	h.hooks = append(h.hooks, col)
}

// initDerivedRankings creates a SpeedrunTracker for each sub-instance defined
// in derivedRankings and a shared DPSTracker. All trackers run as hooks during
// parsing; at finalization the tracker matching the derived name is selected.
func (h *Hookable) initDerivedRankings(flavor database.WoWFlavor, derivedRankings map[string]func(database.WoWFlavor) *rankings.Rankings) {
	h.derivedSpeedrunTrackers = make(map[string]*rankings.SpeedrunTracker, len(derivedRankings))
	h.derivedRankingRules = make(map[string]*rankings.Rankings, len(derivedRankings))

	// Ensure a shared DPS tracker exists (created once, shared across all derived sub-instances).
	if h.dpsTracker == nil {
		h.dpsTracker = rankings.NewDPSTracker(h.units, h.Identifier, rankings.DamageRuleNone)
		h.hooks = append(h.hooks, h.dpsTracker)
	}
	if h.survivabilityTracker == nil {
		h.survivabilityTracker = rankings.NewSurvivabilityTracker()
		h.hooks = append(h.hooks, h.survivabilityTracker)
	}

	for name, rankingsFn := range derivedRankings {
		r := rankingsFn(flavor)
		if r == nil {
			continue
		}
		h.derivedRankingRules[name] = r
		if r.Speedrun != nil {
			tracker := rankings.NewSpeedrunTracker(*r.Speedrun, h.units, h.engagementTracker)
			h.Characters.RegisterHook(tracker)
			h.hooks = append(h.hooks, tracker)
			h.derivedSpeedrunTrackers[name] = tracker
		}
	}
}

func (h *Hookable) Name() string {
	if h.derivedName != nil {
		name, ok := h.derivedName.Name(h.completedFights)
		if ok {
			return name
		}
	}
	return h.name
}
func (h *Hookable) SetRealm(r *realm.Info) {
	if r == nil {
		return
	}
	h.realm = r
}

func (h *Hookable) HasExplicitEncounter(encounterID int32) bool {
	if h.explicitEncounter != nil && h.explicitEncounter.EncounterID == encounterID {
		return true
	}
	if _, active := h.explicitEncounters[encounterID]; active {
		return true
	}
	_, ignored := h.ignoredEncounterEnds[encounterID]
	return ignored
}

func (h *Hookable) SetVersions(versions map[string]string, player *guid.GUID) {
	h.versions = versions
	h.recorderGUID = player
}

func (h *Hookable) SetVersionsIfUnset(versions map[string]string, player *guid.GUID) {
	if h.versions != nil {
		return
	}
	h.SetVersions(versions, player)
}

// MatchesZone
// TODO: Should we care about the instance ID here?
func (h *Hookable) MatchesZone(z zone.Zone) bool { return h.MatchesZoneF(z) }

// UpdateMapID records the active zone map for the next encounter. Existing
// encounters retain the map that was active when their fight began.
func (h *Hookable) UpdateMapID(mapID uint32) {
	if mapID != 0 {
		h.activeMapID = mapID
	}
}

// UpdateZoneDifficulty propagates late-arriving difficulty information to this
// instance's CurrentZone without triggering a new hookable instance.
func (h *Hookable) UpdateZoneDifficulty(z zone.Zone) {
	h.CurrentZone.DifficultyIndex = z.DifficultyIndex
	h.CurrentZone.DifficultyName = z.DifficultyName
	h.CurrentZone.MaxPlayers = z.MaxPlayers
	h.CurrentZone.DynamicDifficulty = z.DynamicDifficulty
	h.CurrentZone.SubZone = z.SubZone
	if h.CurrentZone.CopyID == 0 {
		h.CurrentZone.CopyID = z.CopyID
	}
	if h.currentFight != nil && h.currentFight.active() {
		// Companion zone metadata can arrive after the pull has begun. Apply it
		// to this fight too, without losing the initial snapshot for resolvers.
		difficulty := z.DifficultySnapshot()
		h.currentFight.ZoneDifficulty = &difficulty
	}
}

// ShouldStartNewRun reports whether a later entry into the same zone should
// start a new parsed instance. Incomplete runs use their configured gap, while
// killing every required boss lowers longer gaps to the boss-completion gap.
func (h *Hookable) ShouldStartNewRun(at time.Time) bool {
	completedAt, gap, completed := h.speedrunReentryBoundary()
	if !completed {
		var ok bool
		gap, ok = h.speedrunReentryGap()
		if !ok {
			return false
		}
	}
	lastActivity := h.lastActivity
	if lastActivity.Before(completedAt) {
		lastActivity = completedAt
	}
	return !lastActivity.IsZero() && at.Sub(lastActivity) >= gap
}

func (h *Hookable) speedrunTrackers() []*rankings.SpeedrunTracker {
	trackers := make([]*rankings.SpeedrunTracker, 0, 1+len(h.derivedSpeedrunTrackers))
	if h.speedrunTracker != nil {
		trackers = append(trackers, h.speedrunTracker)
	}
	for _, tracker := range h.derivedSpeedrunTrackers {
		trackers = append(trackers, tracker)
	}
	return trackers
}

func (h *Hookable) speedrunReentryGap() (time.Duration, bool) {
	var gap time.Duration
	for _, tracker := range h.speedrunTrackers() {
		trackerGap := tracker.ReentryGap()
		if gap == 0 || trackerGap < gap {
			gap = trackerGap
		}
	}
	return gap, gap > 0
}

func (h *Hookable) speedrunReentryBoundary() (time.Time, time.Duration, bool) {
	var completedAt time.Time
	var gap time.Duration
	for _, tracker := range h.speedrunTrackers() {
		at, trackerGap, complete := tracker.ReentryBoundary()
		if !complete || (!completedAt.IsZero() && !at.After(completedAt)) {
			continue
		}
		completedAt = at
		gap = trackerGap
	}
	return completedAt, gap, !completedAt.IsZero()
}

// ShouldSplitDerived reports whether m starts activity in a different derived
// sub-instance after this segment has already completed a fight.
func (h *Hookable) ShouldSplitDerived(m messages.Message) bool {
	if h.derivedName == nil || len(h.completedFights) == 0 {
		return false
	}

	currentName, ok := h.derivedName.Name(h.completedFights)
	if !ok {
		return false
	}

	switch msg := m.(type) {
	case *messages.EncounterBoundary:
		if !msg.Active || msg.Name == "" {
			return false
		}
		// Explicit starts precede boss damage. Resolve both individual boss
		// names (Whitemane) and grouped encounter names (Mograine & Whitemane)
		// before the boundary makes the old segment's fight active.
		incomingName := ""
		for entry, identity := range h.HostileEntries() {
			if !identity.Boss || (identity.Name != msg.Name && identity.EncounterName != msg.Name) {
				continue
			}
			name, found := h.derivedName.config[entry]
			if !found {
				continue
			}
			if incomingName != "" && incomingName != name {
				return false // An ambiguous name must not select an arbitrary wing.
			}
			incomingName = name
		}
		return incomingName != "" && incomingName != currentName
	case *messages.Damage:
		if h.FightActive() || !msg.RequiresActive() || msg.HitType.Has(types.HitTypeImmune) || msg.HitType.Has(types.HitTypeEvade) {
			return false
		}
		incomingName, ok := h.derivedName.NameForGUIDs(m.Affects())
		return ok && incomingName != currentName
	default:
		return false
	}
}

// FightActive reports whether this instance currently has an active encounter.
func (h *Hookable) FightActive() bool {
	return h.currentFight != nil && h.currentFight.active()
}

// activeBossExcept checks live activity, not just the fight's historical roster.
func (h *Hookable) activeBossExcept(except guid.GUID) bool {
	if h.currentFight == nil || !h.currentFight.active() {
		return false
	}
	for id := range h.currentFight.ActiveHostiles {
		if id == except || !h.IdentifyUnit(id).Boss {
			continue
		}
		if char, ok := h.Characters.Get(id); ok && char.IsActive() {
			return true
		}
	}
	return false
}

// retireExplicitEncounter leaves other bosses' markers active. Selection is
// deterministic even when several overlapping markers remain.
func (h *Hookable) retireExplicitEncounter(id int32) {
	delete(h.explicitEncounters, id)
	if h.explicitEncounter == nil || h.explicitEncounter.EncounterID != id {
		return
	}
	h.explicitEncounter = nil
	for _, boundary := range h.explicitEncounters {
		if h.explicitEncounter == nil || boundary.Date().Before(h.explicitEncounter.Date()) ||
			(boundary.Date().Equal(h.explicitEncounter.Date()) && boundary.EncounterID < h.explicitEncounter.EncounterID) {
			h.explicitEncounter = boundary
		}
	}
}

// A joining boss's START can precede its first damage event. Do not discard
// that marker merely because all bosses observed so far have died.
func (h *Hookable) hasPendingBossMarker() bool {
	observed := make(map[uint32]bool)
	for id := range h.currentFight.ActiveHostiles {
		if entry, ok := id.GetEntry(); ok && h.IdentifyUnit(id).Boss {
			observed[entry] = false
		}
	}
	unknownMarkers := 0
	for _, boundary := range h.explicitEncounters {
		known, participated := false, false
		for entry, identity := range h.HostileEntries() {
			if !identity.Boss || (identity.Name != boundary.Name && identity.EncounterName != boundary.Name) {
				continue
			}
			known = true
			if _, ok := observed[entry]; ok {
				observed[entry] = true
				participated = true
			}
		}
		if known && !participated {
			return true
		}
		if !known {
			unknownMarkers++
		}
	}
	// Localized/unknown marker names cannot be mapped to canonical entries.
	// Conservatively require an otherwise unclaimed observed boss per marker,
	// rather than discard a joining marker before its first combat event.
	for _, claimed := range observed {
		if !claimed {
			unknownMarkers--
		}
	}
	return unknownMarkers > 0
}

// bossTimeoutDue reads existing boss period deadlines, not a separate encounter
// timer. Only expired activity needs a preflight pass before the incoming event.
func (h *Hookable) bossTimeoutDue(now time.Time) bool {
	if h.explicitEncounter == nil || h.currentFight == nil || !h.currentFight.active() {
		return false
	}
	for id := range h.currentFight.ActiveHostiles {
		if !h.IdentifyUnit(id).Boss {
			continue
		}
		if char, ok := h.Characters.Get(id); ok {
			if char.ActivityTimeoutDue(now) {
				return true
			}
		}
	}
	return false
}

// expiredBossEncounterEnd reuses character-specific deadlines. A living boss or
// an unobserved joining boss still owns the explicit window. Timeout-as-death
// and reset-grace outcomes retain their existing character semantics.
func (h *Hookable) expiredBossEncounterEnd() messages.Message {
	if h.explicitEncounter == nil || h.currentFight == nil || !h.currentFight.active() {
		return nil
	}
	var end messages.Message
	for id := range h.currentFight.ActiveHostiles {
		if !h.IdentifyUnit(id).Boss {
			continue
		}
		char, ok := h.Characters.Get(id)
		if !ok {
			continue
		}
		if char.IsActive() {
			return nil
		}
		p, ok := char.CurrentPeriod()
		if !ok || p.End == nil {
			continue
		}
		_, candidateTimeout := p.End.Timestamp.(*messages.Timeout)
		_, selectedTimeout := end.(*messages.Timeout)
		if end == nil || p.End.Timestamp.Date().After(end.Date()) ||
			(p.End.Timestamp.Date().Equal(end.Date()) && selectedTimeout && !candidateTimeout) {
			end = p.End.Timestamp
		}
	}
	if _, timedOut := end.(*messages.Timeout); !timedOut || h.hasPendingBossMarker() {
		return nil
	}
	return end
}

func (h *Hookable) bossDeathEndsCurrentFight(m messages.Message) bool {
	slain, ok := m.(*messages.Slain)
	if !ok || !h.bossDeathEndsExplicitFight || h.currentFight == nil || !h.currentFight.active() || h.explicitEncounter == nil {
		return false
	}
	if _, participating := h.currentFight.ActiveHostiles[slain.Victim]; !participating {
		return false
	}
	identity := h.IdentifyUnit(slain.Victim)
	if !identity.Boss || identity.BossDeathDoesNotEndEncounter || h.activeBossExcept(slain.Victim) || h.hasPendingBossMarker() {
		return false
	}
	char, _ := h.Characters.Get(slain.Victim)
	rule, custom := char.(characters.DeathCompletion)
	return !custom || rule.ReadyForFinalDeath(h.currentFight.ActiveHostiles)
}

// WoW Forever can emit a successful ENCOUNTER_END a few milliseconds before
// the killing damage and UNIT_DIED records. Briefly hold that boundary so the
// boss death remains part of the encounter instead of starting a duplicate.
func (h *Hookable) shouldDeferEncounterEnd(boundary *messages.EncounterBoundary) bool {
	if h.flushingDeferredEnd || boundary.Active || len(h.explicitEncounters) > 1 || boundary.Success == nil || !*boundary.Success || !h.bossDeathEndsExplicitFight ||
		h.currentFight == nil || !h.currentFight.active() || h.explicitEncounter == nil ||
		h.explicitEncounter.EncounterID != boundary.EncounterID {
		return false
	}

	for id := range h.currentFight.ActiveHostiles {
		char, ok := h.Characters.Get(id)
		if !ok || !char.IsActive() {
			continue
		}
		identity := h.IdentifyUnit(id)
		if identity.Boss && !identity.BossDeathDoesNotEndEncounter {
			return true
		}
	}
	return false
}

func (h *Hookable) flushDeferredEncounterEndBefore(m messages.Message) error {
	boundary := h.deferredEncounterEnd
	if boundary == nil {
		return nil
	}

	nextBoundary, nextIsBoundary := m.(*messages.EncounterBoundary)
	delay := m.Date().Sub(boundary.Date())
	// A joining START inside the death-reordering grace must be adopted before
	// the deferred END can reset the original boss's still-live activity.
	joiningBoss := nextIsBoundary && nextBoundary.Active && h.activeBossExcept(0)
	if (!nextIsBoundary || joiningBoss) && delay >= 0 && delay <= bossDeathEncounterEndGrace {
		return nil
	}

	// A character waiting for a final death can outlive the normal reorder
	// window. Fall back to the marker on expiry, a new boundary, or EOF.
	if !nextIsBoundary && !h.finalizing && delay > bossDeathEncounterEndGrace && h.currentFight != nil {
		for id := range h.currentFight.ActiveHostiles {
			char, _ := h.Characters.Get(id)
			if rule, ok := char.(characters.DeathCompletion); ok && char.IsActive() && !char.ActivityTimeoutDue(m.Date()) && rule.ReadyForFinalDeath(h.currentFight.ActiveHostiles) {
				return nil
			}
		}
	}
	h.deferredEncounterEnd = nil
	h.flushingDeferredEnd = true
	defer func() { h.flushingDeferredEnd = false }()
	if err := h.process(boundary); err != nil {
		return fmt.Errorf("processing deferred encounter end: %w", err)
	}
	return nil
}

// ObserveUnits records passive metadata references without changing encounter activity.
func (h *Hookable) ObserveUnits(m messages.Message) {
	if h.observedUnits == nil {
		h.observedUnits = make(map[guid.GUID]struct{})
	}
	for _, id := range messages.ObservedGUIDs(m, messages.ObservationPolicy{WoWForever: h.units.Flavor().Has(database.FlavorWoWForever)}) {
		h.observedUnits[id] = struct{}{}
	}
}

func (h *Hookable) Process(m messages.Message) error {
	if h.finalizing || h.finalized {
		return fmt.Errorf("cannot process message after instance finalization started")
	}
	h.ObserveUnits(m)
	if at := m.Date(); at.After(h.lastActivity) && !h.units.MessageHasCategory(m, unitdb.CategoryCritter, h.Identifier) {
		h.lastActivity = at
	}
	return h.process(m)
}

func (h *Hookable) usesEncounterWindow(marker *messages.EncounterBoundary, m messages.Message) bool {
	return marker != nil && h.useEncounterWindow != nil && h.useEncounterWindow(h.units.Flavor(), marker.EncounterID, m)
}

func (h *Hookable) startsEncounterWindow(m messages.Message) bool {
	_, boundary := m.(*messages.EncounterBoundary)
	return !boundary && !h.FightActive() && h.usesEncounterWindow(h.explicitEncounter, m)
}

func (h *Hookable) process(m messages.Message) (finalError error) {
	if boundary, ok := m.(*messages.EncounterBoundary); ok {
		if _, ignored := h.ignoredEncounterBoundaries[boundary.EncounterID]; ignored {
			return nil
		}
	}
	// Resolve existing character deadlines before a START can bump activity or
	// an END can claim an already expired fight. This uses no separate timer.
	if _, tick := m.(*messages.Timeout); !tick && h.bossTimeoutDue(m.Date()) {
		if err := h.process(messages.TimedOut(m.Date())); err != nil {
			return err
		}
	}
	if err := h.flushDeferredEncounterEndBefore(m); err != nil {
		return err
	}
	if boundary, ok := m.(*messages.EncounterBoundary); ok && h.shouldDeferEncounterEnd(boundary) {
		deferred := *boundary
		h.deferredEncounterEnd = &deferred
		h.currentFight.AuthoritativeSuccess = boundary.Success
		return nil
	}

	if boundary, ok := m.(*messages.EncounterBoundary); ok {
		if boundary.Active {
			// Encounter IDs may be reused by later attempts.
			delete(h.ignoredEncounterEnds, boundary.EncounterID)
		} else if _, ignored := h.ignoredEncounterEnds[boundary.EncounterID]; ignored {
			delete(h.ignoredEncounterEnds, boundary.EncounterID)
			return nil
		}
	}

	if len(h.preprocessors) > 0 {
		err := timings.Do1(h.timings, timingsPreprocessors, func() error {
			for _, preprocessor := range h.preprocessors {
				if err := preprocessor.ProcessMessage(m); err != nil {
					return fmt.Errorf("preprocessor: %w", err)
				}
			}
			return nil
		})
		if err != nil {
			return err
		}
	}

	err := h.units.ProcessMessage(m)
	if err != nil {
		return fmt.Errorf("processing unit message: %w", err)
	}

	switch msg := m.(type) {
	case *messages.EncounterBoundary:
		if msg.Active {
			if h.currentFight != nil && h.currentFight.active() {
				lead := msg.Date().Sub(h.currentFight.Start.Timestamp.Date())
				// Delayed markers adopt opening activity. START also keeps existing
				// boss combat alive, including duplicate and joining markers.
				msg.PreserveActivity = (lead >= 0 && lead <= 5*time.Second) || h.activeBossExcept(0)
			}
			if !msg.PreserveActivity {
				// Retire superseded markers so a late END cannot close the new fight.
				for id := range h.explicitEncounters {
					if id == msg.EncounterID {
						continue // A reused ID belongs to the new attempt's END.
					}
					if h.ignoredEncounterEnds == nil {
						h.ignoredEncounterEnds = make(map[int32]struct{})
					}
					h.ignoredEncounterEnds[id] = struct{}{}
				}
				clear(h.explicitEncounters)
				h.explicitEncounter = nil
			}
			boundary := *msg
			if h.explicitEncounters == nil {
				h.explicitEncounters = make(map[int32]*messages.EncounterBoundary)
			}
			h.explicitEncounters[msg.EncounterID] = &boundary
			if h.explicitEncounter == nil {
				h.explicitEncounter = &boundary
				if h.currentFight != nil && (!h.currentFight.active() || msg.PreserveActivity) {
					h.currentFight.AuthoritativeStart = h.explicitEncounter
					h.currentFight.AuthoritativeName = h.explicitEncounter.Name
					// Keep the observed start: the marker may arrive seconds late.
				}
			}
		} else {
			h.retireExplicitEncounter(msg.EncounterID)
			msg.PreserveActivity = h.explicitEncounter != nil
			if !msg.PreserveActivity && h.currentFight != nil && h.currentFight.AuthoritativeName != "" {
				if !h.currentFight.active() && h.usesEncounterWindow(h.currentFight.AuthoritativeStart, m) {
					// An empty marker must not label the next trash pull as a boss.
					h.currentFight = nil
				} else {
					h.currentFight.AuthoritativeSuccess = msg.Success
				}
			}
		}
	case *messages.Versions:
		h.SetVersions(msg.Versions, msg.Player)
	case *messages.Realm:
		if h.realm != nil {
			if h.realm.RealmName != msg.RealmName {
				return parseerrors.AsFatalError(fmt.Errorf("realm name changed from %q to %q during instance", h.realm.RealmName, msg.RealmName))
			}
		}
		h.SetRealm(&msg.Info)
	default:
	}

	actChange, err := timings.Do2(h.timings, timingsProcessCharacters, func() (bool, error) {
		return h.Characters.Process(m)
	})
	if err != nil {
		return fmt.Errorf("process characters: %w", err)
	}
	if boundary, ok := m.(*messages.EncounterBoundary); ok && !boundary.Active {
		// An explicit end must re-evaluate fight state even if every hostile was
		// already inactive before the boundary arrived.
		actChange = true
	}

	// Only activity transitions (or explicit ENDs) can finish an encounter.
	// Reuse the same marker retirement and add cleanup for death and expiry.
	var bossEnd messages.Message
	if actChange {
		bossEnd = h.expiredBossEncounterEnd()
	}
	bossDeath := bossEnd == nil && h.bossDeathEndsCurrentFight(m)
	if bossDeath {
		bossEnd = m
		success := true
		h.currentFight.AuthoritativeSuccess = &success
	}
	if bossEnd != nil {
		encounterID := h.explicitEncounter.EncounterID
		if h.ignoredEncounterEnds == nil {
			h.ignoredEncounterEnds = make(map[int32]struct{})
		}
		for id := range h.explicitEncounters {
			// On death, a deferred successful END will still be consumed normally.
			if !bossDeath || h.deferredEncounterEnd == nil || h.deferredEncounterEnd.EncounterID != id {
				h.ignoredEncounterEnds[id] = struct{}{}
			}
		}
		clear(h.explicitEncounters)
		h.explicitEncounter = nil
		h.deferredEncounterEnd = nil
		// A timeout uses its recorded deadline, not the late event that noticed it.
		changed, err := h.Characters.Process(&messages.EncounterBoundary{
			MessageBase: messages.Base(bossEnd.Date(), messages.WithSynthetic()),
			EncounterID: encounterID,
		})
		if err != nil {
			return fmt.Errorf("end characters on boss completion: %w", err)
		}
		actChange = actChange || changed
	}

	h.lastProcessedAt = m.Date()

	if actChange || h.startsEncounterWindow(m) {
		callback, err := timings.Do2(h.timings, timingsProcessFightDetection, func() (func() error, error) {
			return h.FightDetectionHandler(m)
		})
		if err != nil {
			return fmt.Errorf("fight detection: %w", err)
		}

		// callback is used to finish the fight. This should happen after all hooks
		// have processed the message, but before the next message is processed.
		if callback != nil {
			defer func() {
				finalError = callback()
			}()
		}
	}

	if len(h.hooks) > 0 {
		err = timings.Do1(h.timings, timingsHooks, func() error {
			for _, hook := range h.hooks {
				var eid uuid.UUID
				if h.currentFight != nil {
					eid = h.currentFight.EncounterID
				}
				err = hook.ProcessMessage(h.currentFight.active(), eid, m)
				if err != nil {
					return fmt.Errorf("hook: %w", err)
				}
			}
			return nil
		})
	}

	// Armory can reject cached COMBATANT_INFO talents. Serialize resolved state
	// without mutating source messages, which another instance may also consume.
	if raw, ok := m.(*messages.Combatant); ok {
		if live, exists := h.units.GetPlayer(raw.Guid); exists {
			resolved := *raw
			resolved.Talents = live.Talents
			resolved.InferredSpecialization = live.InferredSpecialization
			resolved.TalentEpoch = live.TalentEpoch
			m = &resolved
		}
	}
	err = timings.Do1(h.timings, timingsProcessOngoingFightProcess, func() error {
		return h.currentFight.Process(m)
	})

	return nil
}

func (h *Hookable) splitFightOnCharacterStart(m messages.Message) error {
	if h.currentFight == nil || !h.currentFight.active() {
		return nil
	}

	for id, activity := range m.Activity() {
		if activity != messages.ActivityStart {
			continue
		}
		if _, alreadyInFight := h.currentFight.ActiveHostiles[id]; alreadyInFight {
			continue
		}
		char, ok := h.Characters.Get(id)
		if !ok {
			continue
		}
		if _, ok := char.(characters.FightStartSplitter); !ok {
			continue
		}

		activeHostiles := make([]guid.GUID, 0, len(h.currentFight.ActiveHostiles))
		for hostileID := range h.currentFight.ActiveHostiles {
			activeHostiles = append(activeHostiles, hostileID)
		}
		h.Characters.EndActive("new fight started", m, period.EndStateReset, activeHostiles...)

		for _, hook := range h.hooks {
			hook.FightEnded(h.currentFight.EncounterID, m)
		}
		h.currentFight.End = &period.Moment{
			Timestamp: m,
			Reason:    "new fight started",
		}
		return timings.Do1(h.timings, timingsFinalizeFight, func() error {
			return h.finalizeFight()
		})
	}
	return nil
}

// FightDetectionHandler manages the life of "currentFight".
// Updates live fight state based on character activity changes.
// Run on activity changes or when an instance opts into an explicit window.
func (h *Hookable) FightDetectionHandler(m messages.Message) (func() error, error) {
	if err := h.splitFightOnCharacterStart(m); err != nil {
		return nil, fmt.Errorf("splitting fight on character start: %w", err)
	}

	if h.currentFight == nil {
		// this is the only place a new fight should be instantiated.
		// The ongoingFight struct can handle itself. Make sure it exists.
		h.currentFight = &ongoingFight{
			EncounterID:    uuid.New(),
			MapID:          h.activeMapID,
			ActiveHostiles: make(map[guid.GUID]struct{}),
			Events:         encounterevents.New(h.verbose),
			PlayerDeaths:   nil,
			Start:          nil,
			End:            nil,
		}
		if h.explicitEncounter != nil {
			h.currentFight.AuthoritativeStart = h.explicitEncounter
			h.currentFight.AuthoritativeName = h.explicitEncounter.Name
		}
	}

	wasActive := h.currentFight.active()
	if h.startsEncounterWindow(m) {
		h.currentFight.Begin(&period.Moment{Timestamp: h.explicitEncounter, Reason: "encounter start"})
	}
	activeTotal := 0
	var latestEnd *period.Moment
	err := h.Characters.All.ForEach(func(char characters.Character) error {
		if info := h.IdentifyUnit(char.ID()); !info.CanBattle() {
			// Only consider hostile & neutral characters for fights
			return nil
		}

		pd, ok := char.CurrentPeriod()
		if !ok {
			return nil
		}

		if pd.IsActive() {
			// If the character is active, update the fight start time if needed.
			activeTotal++
			h.currentFight.ActiveHostiles[char.ID()] = struct{}{}
			if h.currentFight.AuthoritativeStart != nil {
				h.currentFight.Begin(&period.Moment{
					Timestamp: h.currentFight.AuthoritativeStart,
					Reason:    "encounter start",
				})
			} else {
				h.currentFight.Begin(pd.Start)
			}
		}

		if !pd.IsActive() {
			// If the character is no longer active, check if they were part of the fight
			if _, inFight := h.currentFight.ActiveHostiles[char.ID()]; !inFight {
				// If the character is not part of the fight, then skip
				return nil
			}

			// If the latestEnd is not yet set, we still are trying to find it.
			if latestEnd == nil || latestEnd.Timestamp.Date().Before(pd.End.Timestamp.Date()) {
				latestEnd = pd.End
			}
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("iterating characters for fight detection: %w", err)
	}

	if !wasActive && h.currentFight.active() {
		h.currentFight.Difficulty = h.CurrentZone.DifficultySnapshot()
		// Install the callback as soon as the fight starts. If the phased
		// character has not joined yet, keep transitions on the fight until its
		// provider is discovered later in the same or a subsequent message.
		fight := h.currentFight
		h.Characters.SetPhaseTransitionCallback(func(t phases.Transition) {
			if fight.Phases == nil {
				fight.StagedPhaseTransitions = append(fight.StagedPhaseTransitions, t)
				return
			}
			fight.Phases.transition(t)
		})
		fight.StagedPhaseTransitions = append(
			fight.StagedPhaseTransitions,
			h.Characters.DrainStagedTransitions()...,
		)
	}

	// A phase provider may become active after other enemies started the fight.
	// Initialize it retroactively at fight.Start, then apply transitions emitted
	// by the triggering message before later hooks process that message.
	if h.currentFight.active() && h.currentFight.Phases == nil {
		h.initPhaseTracker()
	}
	if h.currentFight.Phases != nil && len(h.currentFight.StagedPhaseTransitions) > 0 {
		for _, staged := range h.currentFight.StagedPhaseTransitions {
			h.currentFight.Phases.transition(staged)
		}
		h.currentFight.StagedPhaseTransitions = nil
	}

	if !wasActive && h.currentFight.active() {
		h.snapshotVariantAuras(m)
		if h.raidGroupTracker != nil {
			start := h.currentFight.Start.Timestamp.Date()
			if observation, ok := h.raidGroupTracker.LatestBetween(h.CurrentZone.Seen, start); ok {
				snapshot := &messages.RaidGroup{
					MessageBase: messages.Base(start, messages.WithSynthetic()),
					Groups:      [messages.RaidGroupCount][messages.RaidGroupSize]guid.GUID(observation.Composition),
				}
				if err := h.currentFight.Events.Process(snapshot); err != nil {
					return nil, fmt.Errorf("processing encounter-start raid group: %w", err)
				}
			}
		}
		for _, hook := range h.hooks {
			hook.FightStarted(h.currentFight.EncounterID, m)
		}
	}

	boundaryStart := false
	if boundary, ok := m.(*messages.EncounterBoundary); ok {
		boundaryStart = boundary.Active
		if h.usesEncounterWindow(h.currentFight.AuthoritativeStart, m) {
			// Waves can leave the roster empty between pulls. Only a closing
			// or superseding marker ends the window, even after the last death.
			if boundary.PreserveActivity {
				return nil, nil
			}
			latestEnd = &period.Moment{Timestamp: boundary, Reason: "encounter end"}
		}
	}
	if activeTotal == 0 && h.currentFight.active() && (!h.Characters.ExplicitEncounterActive() || boundaryStart) {
		return func() error {
			for _, hook := range h.hooks {
				hook.FightEnded(h.currentFight.EncounterID, m)
			}
			return timings.Do1(h.timings, timingsFinalizeFight, func() error {
				h.currentFight.End = latestEnd
				return h.finalizeFight()
			})
		}, nil
	}

	return nil, nil
}

func (h *Hookable) finalizeFight() error {
	h.units.RefreshPlayerRealms()
	// Close the live phase tracker at fight end. The final phase's kill type
	// is not yet known; fightEncounter assigns it after computing the outcome.
	h.currentFight.Phases.close(*h.currentFight.End, "")

	start := h.currentFight.Start.Timestamp.Date()
	end := h.currentFight.End.Timestamp.Date()
	for _, hook := range h.hooks {
		if finalizedHook, ok := hook.(instancehook.FightFinalizedHook); ok {
			finalizedHook.FightFinalized(h.currentFight.EncounterID, start, end)
		}
	}

	fight := encounter.Fight{
		Difficulty:           h.currentFight.Difficulty,
		Hostiles:             map[guid.GUID]encounter.CharacterFight{},
		MapID:                h.currentFight.MapID,
		Start:                start,
		End:                  end,
		EncounterID:          h.currentFight.EncounterID,
		PlayerDeaths:         h.currentFight.PlayerDeaths,
		Phases:               h.currentFight.Phases.materialized(),
		PhaseEncounterName:   h.currentFight.Phases.encounterName(),
		AuthoritativeName:    h.currentFight.AuthoritativeName,
		AuthoritativeSuccess: h.currentFight.AuthoritativeSuccess,
	}

	if h.currentFight.ZoneDifficulty != nil {
		fight.Difficulty = *h.currentFight.ZoneDifficulty
	}
	// Encounter-specific resolvers still receive the fight-start snapshot and
	// take precedence over an in-fight zone update when they override it.
	for _, hook := range h.hooks {
		if resolver, ok := hook.(instancehook.DifficultyResolver); ok {
			if difficulty, override := resolver.ResolveDifficulty(fight.EncounterID, h.currentFight.Difficulty); override {
				fight.Difficulty = difficulty
			}
		}
	}

	for id := range h.currentFight.ActiveHostiles {
		char, ok := h.Characters.Get(id)
		if !ok {
			return fmt.Errorf("could not find character for hostile %s", id)
		}

		during, err := period.PeriodsDuring(char.Periods(), fight.Start, fight.End)
		if err != nil {
			return fmt.Errorf("getting periods during fight for character %s: %w", id, err)
		}

		if len(during) == 0 {
			continue
		}
		fight.Hostiles[id] = encounter.CharacterFight{
			ID:       id,
			Activity: during,
		}
	}

	resolved, err := h.fightEncounter(fight)
	if err != nil {
		return fmt.Errorf("identifying encounter before damage serialization: %w", err)
	}
	rules := h.rankingRules
	if h.derivedName != nil {
		if derivedName, ok := h.derivedName.Name(append(h.completedFights, fight)); ok {
			if derivedRules, exists := h.derivedRankingRules[derivedName]; exists {
				rules = derivedRules
			}
		}
	}
	var damageRule rankings.DamageTargets
	if rules != nil {
		damageRule = rules.DamageByEncounter[resolved.Name]
	}
	durationRule := rules.DurationTargets(resolved.Name)
	// Assembly's phase-dependent ranking totals are not classified by the
	// generic target rule. Do not shorten its denominator without also updating
	// that specialized numerator.
	if resolved.Boss && (rules == nil || rules.Damage != rankings.DamageRuleAssemblyOfIron) {
		fight.RankingWindow = rankings.RankingWindow(fight, durationRule, func(id guid.GUID) bool {
			if info, ok := h.units.Info[id]; ok && info.Boss {
				return true
			}
			return h.IdentifyUnit(id).Boss
		})
	}
	if fight.RankingWindow != nil && h.survivabilityTracker != nil {
		// Recompute boss-ranking survivability using the same interval as DPS
		// and HPS. Transitions before the interval still establish whether a
		// player was already dead at its start.
		h.survivabilityTracker.FightFinalized(fight.EncounterID, fight.RankingWindow.Start, fight.RankingWindow.End)
	}
	if err := h.currentFight.Events.Damage.SerializeBuffered(func(msg *messages.Damage) {
		if h.dpsTracker != nil {
			h.dpsTracker.ClassifyDamage(fight.EncounterID, damageRule, msg, fight.RankingWindow)
		}
	}); err != nil {
		return fmt.Errorf("serializing classified damage: %w", err)
	}
	if h.dpsTracker != nil {
		h.dpsTracker.ClassifyHealing(fight.EncounterID, fight.RankingWindow)
		h.dpsTracker.FinishDamageClassification(fight.EncounterID)
	}

	err = h.currentFight.Events.Finalize(h.events, fight.EncounterID)
	if err != nil {
		return fmt.Errorf("finalizing encounter messages: %w", err)
	}

	// End the fight and clear the phase transition callback.
	h.Characters.SetPhaseTransitionCallback(nil)
	h.currentFight = nil
	h.completedFights = append(h.completedFights, fight)
	return nil
}

func (h *Hookable) Fights() []encounter.Fight {
	fights := make([]encounter.Fight, len(h.completedFights))
	copy(fights, h.completedFights)
	return fights
}

func (h *Hookable) Events() *encounterevents.Events {
	return h.events
}

// fightEncounter resolves the encounter name, type, boss status, and kill
// classification for a single completed fight.
func (h *Hookable) fightEncounter(fight encounter.Fight) (encounter.Encounter, error) {
	encName := &encounterName{
		byCharacterName: "",
		byBossName:      "",
		byEncounterName: "",
		bossDeadState:   make(map[uint32]bool),
		killed:          make(map[uint32]int),
	}

	chf := make([]encounter.CharacterFight, 0, len(fight.Hostiles))
	for hid, hostile := range fight.Hostiles {
		if hid != hostile.ID {
			return encounter.Encounter{}, fmt.Errorf("inconsistent hostile ID mapping: key=%v hostile=%v", hid, hostile.ID)
		}
		chf = append(chf, hostile)
	}

	// Deterministic ordering
	slices.SortFunc(chf, func(a, b encounter.CharacterFight) int {
		if len(a.Activity) == 0 && len(b.Activity) == 0 {
			return 0
		}
		if len(a.Activity) > 0 && len(b.Activity) == 0 {
			return 1
		}
		if len(a.Activity) == 0 && len(b.Activity) > 0 {
			return -1
		}
		return a.Activity[0].Compare(b.Activity[0])
	})

	for _, hostile := range chf {
		id := h.IdentifyUnit(hostile.ID)
		if !id.CanBattle() {
			continue
		}

		encName.Apply(hostile, id, fight)
	}

	rr := fight.EndStates()
	aBossRemains := encName.BossRemains()
	// Living Mojo can disappear when activating Drakkari Colossus without
	// a death event. Keep its activity history, but don't count its timeout
	// as a surviving add once the Colossus is slain.
	if fight.MapID == 604 && encName.killed[29307] > 0 && !aBossRemains {
		rr.Timeouts = slices.DeleteFunc(rr.Timeouts, func(id guid.GUID) bool {
			entry, _ := id.GetEntry()
			activity := fight.Hostiles[id].Activity
			return entry == 29830 && activity[len(activity)-1].EndState == period.EndStateTimeout
		})
	}

	// Determine kill type based on remaining enemies and boss status
	var killType encounter.KillType
	if len(rr.Timeouts) == 0 {
		killType = encounter.KillTypeClean
		if aBossRemains {
			// All present hostiles resolved, but a required boss
			// never appeared (e.g. King chess fight adds killed
			// without the King). This is not a clean kill.
			if len(fight.PlayerDeaths) == 0 {
				killType = encounter.KillTypeReset
			} else {
				killType = encounter.KillTypeWipe
			}
		} else if rr.Slain == 0 && rr.Reset > 0 {
			killType = encounter.KillTypeReset
			if encName.IsBossFight() && !aBossRemains {
				killType = encounter.KillTypePartial
			}
		}
	} else if encName.IsBossFight() && !aBossRemains {
		// No bosses remain, but it was a boss fight.
		// An add probably lived
		killType = encounter.KillTypePartial
	} else {
		if len(fight.PlayerDeaths) == 0 {
			killType = encounter.KillTypeReset
		} else {
			killType = encounter.KillTypeWipe
		}
	}

	// On Octo, Razorgore dying before the 20th Destroy Egg is a wipe,
	// even if no players died. The egg counter opens phase two at 20.
	if encName.killed[12435] > 0 && h.units.Flavor().Has(database.FlavorNightmareOfUrsol) &&
		!slices.ContainsFunc(fight.Phases, func(p encounter.Phase) bool { return p.Key == creatures.RazorgorePhaseKeyP2 }) {
		killType = encounter.KillTypeWipe
	}

	enc := encounter.Encounter{
		Name:      encName.Name(),
		Type:      encName.Type(),
		Combat:    fight,
		KillType:  killType,
		Remaining: rr.Timeouts,
		Boss:      encName.IsBossFight(),
	}
	if fight.AuthoritativeName != "" {
		// Modern combat logs localize encounter boundary names. Prefer the
		// canonical registry name when known boss entries identified the fight,
		// and keep the boundary name as a fallback for otherwise unknown bosses.
		if !enc.Boss || enc.Name == "" {
			enc.Name = fight.AuthoritativeName
			enc.Type = types.EncounterTypeBOSS
			enc.Boss = true
		}
		if fight.AuthoritativeSuccess != nil {
			if *fight.AuthoritativeSuccess {
				enc.KillType = encounter.KillTypeClean
				enc.Remaining = []guid.GUID{}
			} else {
				enc.KillType = encounter.KillTypeWipe
			}
		}
	}

	// Copy already-materialized phases. The final phase's kill type was left
	// empty at finalization; assign it now that the outcome is known.
	if fight.PhaseEncounterName == enc.Name {
		enc.Phases = fight.Phases
		if len(enc.Phases) > 0 {
			enc.Phases[len(enc.Phases)-1].KillType = killType
		}
	}

	return enc, nil
}

// initPhaseTracker searches participating hostiles for a PhaseProvider and
// initializes the live phase tracker on the current fight. Must be called
// after the fight becomes active (Start is set).
func (h *Hookable) initPhaseTracker() {
	if h.Characters == nil || h.currentFight == nil || h.currentFight.Start == nil {
		return
	}
	for hostileID := range h.currentFight.ActiveHostiles {
		char, ok := h.Characters.Get(hostileID)
		if !ok {
			continue
		}
		pp, ok := char.(phases.PhaseProvider)
		if !ok {
			continue
		}
		defs := pp.PhaseDefinitions()
		if defs != nil {
			h.currentFight.Phases = newPhaseTracker(defs, hostileID, *h.currentFight.Start)
			return
		}
	}
}

func (h *Hookable) drainOpenFight(ctx context.Context) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if h.currentFight == nil || !h.currentFight.active() {
		return nil
	}
	if h.lastProcessedAt.IsZero() {
		return fmt.Errorf("cannot drain active fight without a last processed timestamp")
	}

	start := h.lastProcessedAt
	terminal := start.Add(finalizeTickHorizon)
	for now := start.Add(finalizeTickInterval); !now.After(terminal); now = now.Add(finalizeTickInterval) {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := h.process(messages.TimedOut(now)); err != nil {
			return fmt.Errorf("processing finalization tick at %s: %w", now, err)
		}
		if h.currentFight == nil || !h.currentFight.active() {
			return nil
		}
	}

	activeHostiles := make([]string, 0, len(h.currentFight.ActiveHostiles))
	for id := range h.currentFight.ActiveHostiles {
		char, ok := h.Characters.Get(id)
		if ok && char.IsActive() {
			activeHostiles = append(activeHostiles, id.String())
		}
	}
	slices.Sort(activeHostiles)

	logger := h.logger
	if logger == nil {
		logger = slog.Default()
	}
	logger.Error("fight remained active after finalization ticks",
		slog.String("instance", h.Name()),
		slog.Time("start", start),
		slog.Time("terminal", terminal),
		slog.Any("active_hostiles", activeHostiles),
	)
	return nil
}

func (h *Hookable) Finalize(ctx context.Context) (*FinalizedInstance, error) {
	if h.finalizing || h.finalized {
		return nil, fmt.Errorf("instance finalization already started")
	}
	h.units.RefreshPlayerRealms()
	h.finalizing = true
	defer func() {
		h.finalizing = false
		h.finalized = true
	}()

	if err := h.drainOpenFight(ctx); err != nil {
		return nil, fmt.Errorf("draining open fight: %w", err)
	}

	encounters := make([]encounter.Encounter, 0, len(h.completedFights))
	for _, fight := range h.completedFights {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		enc, err := h.fightEncounter(fight)
		if err != nil {
			return nil, err
		}
		enc.RankingWindow = fight.RankingWindow
		enc.VariantAuras = h.variantAurasDuring(fight)
		for _, prior := range encounters {
			if prior.Combat.End.After(prior.Combat.Start) && prior.Combat.End.Before(enc.Combat.Start) {
				enc.HasEarlierEncounter = true
				break
			}
		}
		if h.encounterVariant != nil {
			enc.Variant = h.encounterVariant(&enc)
		}
		encounters = append(encounters, enc)
	}

	for _, hook := range h.hooks {
		err := hook.Finalize(ctx)
		if err != nil {
			return nil, fmt.Errorf("finalizing hook: %w", err)
		}
	}

	// Select the appropriate speedrun tracker and ranking rules.
	// When DerivedRankings is configured, pick the tracker matching the
	// resolved derived name; otherwise fall back to the single tracker.
	activeSpeedrunTracker := h.speedrunTracker
	activeRankingRules := h.rankingRules
	if len(h.derivedSpeedrunTrackers) > 0 {
		derivedName := h.Name()
		if tracker, ok := h.derivedSpeedrunTrackers[derivedName]; ok {
			activeSpeedrunTracker = tracker
		}
		if rules, ok := h.derivedRankingRules[derivedName]; ok {
			activeRankingRules = rules
		}
	}

	var rankingsResult *rankings.RankingsResult
	if h.dpsTracker != nil || h.survivabilityTracker != nil || activeSpeedrunTracker != nil {
		rankingsResult = &rankings.RankingsResult{}
		if h.dpsTracker != nil {
			rankingsResult.DPS = h.dpsTracker.Result()
		}
		if h.survivabilityTracker != nil {
			rankingsResult.Survivability = h.survivabilityTracker.Result()
		}
		if activeSpeedrunTracker != nil {
			rankingsResult.Speedrun = activeSpeedrunTracker.Result()
		}
	}

	var speedrunResult *rankings.SpeedrunResult
	if rankingsResult != nil {
		speedrunResult = rankingsResult.Speedrun
	}
	var deadliestAbilities []overviewmetrics.DeadliestAbility
	if h.overviewTracker != nil {
		deadliestAbilities = h.overviewTracker.Result()
	}
	overview := overviewmetrics.Summarize(encounters, deadliestAbilities, speedrunResult)

	var raidGroupSnapshots []raidgroups.InstanceSnapshot
	if h.raidGroupTracker != nil && len(encounters) > 0 {
		for _, enc := range encounters {
			if !enc.Boss || enc.KillType != encounter.KillTypeClean {
				continue
			}
			if observation, ok := h.raidGroupTracker.LatestBetween(h.CurrentZone.Seen, enc.Combat.End); ok {
				encounterID := enc.Combat.EncounterID
				raidGroupSnapshots = append(raidGroupSnapshots, raidgroups.InstanceSnapshot{
					EncounterID: &encounterID, ObservedAt: observation.At, Composition: observation.Composition,
				})
			}
		}
		if observation, ok := h.raidGroupTracker.LatestBetween(h.CurrentZone.Seen, h.lastProcessedAt); ok {
			raidGroupSnapshots = append(raidGroupSnapshots, raidgroups.InstanceSnapshot{
				ObservedAt: observation.At, Composition: observation.Composition,
			})
		}
	}

	var vehicleMetadata vehicles.Metadata
	if h.vehicleTracker != nil && len(encounters) > 0 {
		instanceStart := encounters[0].Combat.Start
		instanceEnd := encounters[0].Combat.End
		for _, enc := range encounters[1:] {
			if enc.Combat.Start.Before(instanceStart) {
				instanceStart = enc.Combat.Start
			}
			if enc.Combat.End.After(instanceEnd) {
				instanceEnd = enc.Combat.End
			}
		}
		vehicleMetadata = h.vehicleTracker.MetadataForRange(instanceStart, instanceEnd)
	}

	persistedUnits := make([]guid.GUID, 0, len(h.observedUnits))
	unitCategories := make(map[guid.GUID]unitdb.Category, len(h.observedUnits))
	for id := range h.observedUnits {
		persistedUnits = append(persistedUnits, id)
		unitCategories[id] = h.units.Category(id, h.Identifier)
	}
	slices.Sort(persistedUnits)

	return &FinalizedInstance{
		Realm:        h.realm,
		Versions:     h.versions,
		RecorderGUID: h.recorderGUID,
		Encounters:   encounters,
		// TODO: Break off guild and spellbook
		Guilds:             h.g,
		Loot:               h.lootTracking,
		Participants:       h.p,
		Rankings:           rankingsResult,
		Overview:           overview,
		PlayerCounters:     h.playerCounterTracker.Result(),
		RankingRules:       activeRankingRules,
		UnknownUnits:       h.resolveUnknownUnits(),
		PersistedUnits:     persistedUnits,
		UnitCategories:     unitCategories,
		VehicleMetadata:    vehicleMetadata,
		RaidGroupSnapshots: raidGroupSnapshots,

		//SpellBook:  c.SpellBook,
	}, nil
}

func (c *Hookable) DetailedTimes() map[string]time.Duration {
	return c.timings.Snapshot()
}

// resolveUnknownUnits reports unresolved instance members after enrichment. Ownership
// is a relationship, not evidence that an otherwise unknown summon is categorized.
func (h *Hookable) resolveUnknownUnits() map[uint32]UnknownUnit {
	result := make(map[uint32]UnknownUnit)
	ids := make([]guid.GUID, 0, len(h.observedUnits))
	for id := range h.observedUnits {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	for _, id := range ids {
		if h.units.Category(id, h.Identifier) != unitdb.CategoryUnknown {
			continue
		}
		// Keep unresolved GUIDs in the catalogue, but do not report a fictitious
		// template zero as an unknown unit to register.
		entry, valid := id.GetEntry()
		if !valid || entry == 0 {
			continue
		}
		unit := result[entry]
		if info, ok := h.units.Get(id); ok && info.Name != "" {
			unit.Name = info.Name
		}
		unit.Count++
		if len(unit.Samples) < 3 {
			unit.Samples = append(unit.Samples, id)
		}
		result[entry] = unit
	}
	if len(result) == 0 {
		return nil
	}
	return result
}

type encounterName struct {
	byCharacterName   string
	byBossName        string
	byEncounterName   string
	byEncounterFnName string
	encounterType     types.EncounterType

	bossDeadState map[uint32]bool

	killed map[uint32]int
}

func (e *encounterName) Apply(ch encounter.CharacterFight, id identifier.Identity, f encounter.Fight) {
	e.applyState(ch, id, f)
	e.applyName(id, f)
}

func (e *encounterName) BossRemains() bool {
	for k := range e.killed {
		_, exists := e.bossDeadState[k]
		if exists {
			e.bossDeadState[k] = true
		}
	}

	for _, v := range e.bossDeadState {
		if !v {
			return true
		}
	}
	return false
}

func (e *encounterName) Name() string {
	if e.byEncounterFnName != "" {
		return e.byEncounterFnName
	}
	if e.byEncounterName != "" {
		return e.byEncounterName
	}
	if e.byBossName != "" {
		return e.byBossName
	}
	return e.byCharacterName
}

func (e *encounterName) Type() types.EncounterType {
	return e.encounterType
}

func (e *encounterName) IsBossFight() bool {
	return e.encounterType == types.EncounterTypeBOSS
}

func (e *encounterName) applyState(ch encounter.CharacterFight, id identifier.Identity, f encounter.Fight) {
	entry, hasEntry := ch.ID.GetEntry()
	lastPeriod := ch.Activity[len(ch.Activity)-1]
	if id.Boss {
		e.encounterType = types.EncounterTypeBOSS
		e.bossDeadState[entry] = false
	}

	if hasEntry && lastPeriod.EndState == period.EndStateSlain {
		e.killed[entry]++
	}

	if id.EncounterNameFn != nil {
		res := id.EncounterNameFn(f)
		if res != nil {
			if res.EncounterName != "" || len(res.Bosses) > 0 {
				e.encounterType = types.EncounterTypeBOSS
			}
			for _, r := range res.Bosses {
				e.bossDeadState[r] = false
			}
		}
	}
}

func (e *encounterName) applyName(id identifier.Identity, f encounter.Fight) {
	if e.byCharacterName == "" {
		e.byCharacterName = id.Name
	}
	if id.Boss && e.byBossName == "" {
		e.byBossName = id.Name
	}

	if e.byEncounterName == "" && id.EncounterName != "" {
		e.byEncounterName = id.EncounterName
	}

	if e.byEncounterName == "" && id.EncounterNameFn != nil {
		res := id.EncounterNameFn(f)
		if res != nil {
			e.byEncounterFnName = res.EncounterName
		}
	}
}
