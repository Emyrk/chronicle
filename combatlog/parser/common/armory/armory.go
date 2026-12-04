package armory

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/Emyrk/chronicle/api/db2sdk"
	"github.com/Emyrk/chronicle/combatlog/parser/common/auras"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/instancehook"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/Emyrk/chronicle/internal/ptr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

var _ instancehook.Hook = (*Tracker)(nil)

type pendingTalent struct {
	epoch   uint64
	name    string
	talents *combatant.Talents
}

// respecAuraSpellID is the Turtle WoW goblin respec debuff.
// When this aura is applied to a player, their talent data is invalidated until
// a fresh talent update arrives.
const respecAuraSpellID = 57734

type Tracker struct {
	instancehook.BaseHook

	talentData     *talents.TalentTreeData
	capstones      map[string]map[int32]capstone
	units          *unitdb.Units
	Guilds         map[string]map[guid.GUID]struct{}
	Participant    map[guid.GUID]struct{}
	Players        map[guid.GUID]combatant.Combatant
	ByName         map[string]guid.GUID
	PendingTalents map[guid.GUID]pendingTalent
	// InvalidatedTalents tracks players awaiting fresh talent data after a
	// respec or contradictory capstone. Talents stays nil; optional cast
	// evidence can identify a spec without inventing a build.
	InvalidatedTalents map[guid.GUID]struct{}
	// observedRespecAura prevents a persistent UNIT_INFO aura snapshot from
	// repeatedly invalidating talents after a fresh talent update repairs them.
	observedRespecAura map[guid.GUID]struct{}
	// invalidatedTalentBuild retains the pre-respec build so repeated stale
	// COMBATANT_INFO messages cannot repair invalidation with the same talents.
	invalidatedTalentBuild map[guid.GUID]*combatant.Talents

	PlayerLevel      map[guid.GUID]int32
	metadataObserved map[guid.GUID]metadataObservations
}

func New(units *unitdb.Units) *Tracker {
	rejected := make(map[guid.GUID]*combatant.Talents)
	observedRespec := make(map[guid.GUID]struct{})
	if units != nil {
		if units.RejectedTalentBuilds == nil {
			units.RejectedTalentBuilds = rejected
		}
		rejected = units.RejectedTalentBuilds
		if units.ObservedRespecAuras == nil {
			units.ObservedRespecAuras = observedRespec
		}
		observedRespec = units.ObservedRespecAuras
	}
	return &Tracker{
		units:                  units,
		Guilds:                 make(map[string]map[guid.GUID]struct{}),
		Participant:            make(map[guid.GUID]struct{}),
		Players:                make(map[guid.GUID]combatant.Combatant),
		ByName:                 make(map[string]guid.GUID),
		PendingTalents:         make(map[guid.GUID]pendingTalent),
		InvalidatedTalents:     make(map[guid.GUID]struct{}),
		observedRespecAura:     observedRespec,
		invalidatedTalentBuild: rejected,
		PlayerLevel:            make(map[guid.GUID]int32),
	}
}

func (g *Tracker) insertGuilds(ctx context.Context, realmID uuid.UUID, tx database.Store) (map[string]uuid.UUID, *database.Guild, error) {
	guildIDs := make(map[string]uuid.UUID)
	mostGuildPlayers := 0
	var guildWithMostPlayers *database.Guild

	// Acquire row locks in a stable order across parser workers and processes.
	// Random map iteration can otherwise deadlock two transactions that share
	// multiple guilds or players but upsert them in opposite orders.
	for _, name := range sortedGuildNames(g.Guilds) {
		players := g.Guilds[name]
		insertedGuild, err := tx.UpsertGuild(ctx, database.UpsertGuildParams{
			RealmID:   realmID,
			Name:      name,
			CreatedAt: database.Timestamptz(time.Now()),
		})
		if err != nil {
			return nil, nil, fmt.Errorf("upsert guild: %w", err)
		}

		// This should never not be the case, but just in case.
		if insertedGuild.RealmID == realmID {
			guildIDs[name] = insertedGuild.ID
		}

		if len(players) > mostGuildPlayers {
			mostGuildPlayers = len(players)
			guildWithMostPlayers = &insertedGuild
		}
	}

	if mostGuildPlayers <= len(g.Participant)/2 {
		guildWithMostPlayers = nil
	}
	return guildIDs, guildWithMostPlayers, nil
}

func (g *Tracker) Insert(ctx context.Context, udb *unitdb.Units, instanceID uuid.UUID, realmID uuid.UUID, datasetID uuid.UUID, tx database.Store, resolve PlayerRealmResolver) (*database.Guild, error) {
	// Build a persistence-only view. Never mutate the tracker used by combat,
	// participant and ranking consumers when rejecting ambiguous armory data.
	playerRealms := make(map[guid.GUID]uuid.UUID, len(g.Players))
	if resolve != nil {
		g, playerRealms = g.eligiblePlayers(udb, resolve)
	} else {
		for id := range g.Players {
			playerRealms[id] = realmID
		}
	}
	var guildIDs map[guildKey]uuid.UUID
	var guildWithMostPlayers *database.Guild
	var err error
	if resolve == nil {
		var legacyIDs map[string]uuid.UUID
		legacyIDs, guildWithMostPlayers, err = g.insertGuilds(ctx, realmID, tx)
		guildIDs = make(map[guildKey]uuid.UUID, len(legacyIDs))
		for name, id := range legacyIDs {
			guildIDs[guildKey{realmID, name}] = id
		}
	} else {
		guildIDs, guildWithMostPlayers, err = g.insertPlayerRealmGuilds(ctx, realmID, playerRealms, tx)
	}
	if err != nil {
		return nil, err
	}
	playerGUIDs := sortedPlayerGUIDs(g.Players)

	// Collect unique item IDs and names for batch metadata fetch.
	// Names are used as fallback for transmog IDs that don't exist in the item table.
	itemIDSet := make(map[int32]struct{})
	itemIDList := make([]int32, 0)
	itemNameList := make([]string, 0)
	for _, playerGUID := range playerGUIDs {
		player := g.Players[playerGUID]
		for _, item := range player.GearSetups {
			if item.ItemID > 0 {
				if _, exists := itemIDSet[int32(item.ItemID)]; !exists {
					itemIDList = append(itemIDList, int32(item.ItemID))
					itemNameList = append(itemNameList, item.Name)
				}
				itemIDSet[int32(item.ItemID)] = struct{}{}
			}
		}
	}

	itemMeta := make(map[int32]database.GetItemTemplateMetadataBatchRow)
	itemMetaByName := make(map[string]database.GetItemTemplateMetadataBatchRow)
	if len(itemIDSet) > 0 {
		rows, err := tx.GetItemTemplateMetadataBatch(ctx, database.GetItemTemplateMetadataBatchParams{
			DatasetID: datasetID,
			ItemIds:   itemIDList,
			ItemNames: itemNameList,
		})
		if err != nil {
			return nil, fmt.Errorf("get item metadata: %w", err)
		}
		for _, row := range rows {
			itemMeta[row.Entry] = row
			itemMetaByName[row.Name] = row
		}
	}

	inserts := make([]database.UpsertPlayersParams, 0, len(g.Players))
	gearHistory := make([]database.UpsertPlayerGearHistoryParams, 0, len(g.Players))
	for _, playerGUID := range playerGUIDs {
		player := g.Players[playerGUID]
		guildID := uuid.Nil
		if player.Guild != nil {
			guildID = guildIDs[guildKey{playerRealms[playerGUID], player.Guild.Name}]
		}

		var dbGear database.PlayerOutfit
		hasGear := false
		for i, item := range player.GearSetups {
			hasGear = hasGear || item.ItemID != 0
			dbGear[i] = database.PlayerGear{
				ItemID:        int32(item.ItemID),
				GemEnchantIDs: optionalGemEnchantIDs(item.GemEnchantIDs),
			}
			if item.EnchantID != nil {
				dbGear[i].EnchantID = ptr.Ref(int32(*item.EnchantID))
			}
			if item.TransmogID != nil {
				dbGear[i].TransmogID = ptr.Ref(int32(*item.TransmogID))
			}
			if meta, ok := itemMeta[int32(item.ItemID)]; ok {
				dbGear[i].ItemName = meta.Name
				dbGear[i].ItemQuality = meta.Quality
				dbGear[i].ItemIcon = meta.Icon
				dbGear[i].ItemID = meta.Entry
				dbGear[i].ItemLevel = ptr.Ref(meta.ItemLevel)
			} else if meta, ok := itemMetaByName[item.Name]; ok && meta.Name != "" {
				dbGear[i].ItemName = meta.Name
				dbGear[i].ItemQuality = meta.Quality
				dbGear[i].ItemIcon = meta.Icon
				dbGear[i].ItemID = meta.Entry
				dbGear[i].ItemLevel = ptr.Ref(meta.ItemLevel)
			}
		}

		level := persistedPlayerLevel(player, udb)

		var dbTalents *database.PlayerTalents

		var gearPtr *database.PlayerOutfit
		if hasGear {
			gearPtr = &dbGear
		}

		if hasGear && instanceID != uuid.Nil {
			gearHistory = append(gearHistory, database.UpsertPlayerGearHistoryParams{
				PlayerID:   player.Guid,
				RealmID:    playerRealms[playerGUID],
				InstanceID: instanceID,
				Gear:       dbGear,
				AvgIlvl:    averageItemLevel(dbGear),
				EquippedAt: database.Timestamptz(player.Seen),
			})
		}

		if player.Talents != nil {
			dbTalents = &database.PlayerTalents{}
			for i := 0; i < 3 && i < len(player.Talents.Trees); i++ {
				ranks := make([]byte, len(player.Talents.Trees[i]))
				for j, r := range player.Talents.Trees[i] {
					ranks[j] = '0' + r
				}
				dbTalents.Trees[i] = database.PlayerTalentTab{
					TabName:     player.Talents.TabNames[i],
					PointsSpent: int(player.Talents.Summary[i]),
					Ranks:       string(ranks),
				}
			}
		}

		observed := g.playerObservations(player)
		inserts = append(inserts, database.UpsertPlayersParams{
			NameObservedAt:    observed.Name,
			ClassObservedAt:   observed.Class,
			RaceObservedAt:    observed.Race,
			GenderObservedAt:  observed.Gender,
			FactionObservedAt: observed.Faction,
			LevelObservedAt:   observed.Level,
			GuildObservedAt:   observed.Guild,
			GuildKnown:        player.Guild != nil,
			ID:                player.Guid,
			RealmID:           playerRealms[playerGUID],
			Name:              player.Name,
			GuildID: uuid.NullUUID{
				UUID:  guildID,
				Valid: guildID != uuid.Nil,
			},
			Class:   db2sdk.HeroClassToDB(player.HeroClass),
			Gender:  db2sdk.HeroGenderToDB(player.Gender),
			Race:    db2sdk.HeroRaceToDB(player.Race),
			Faction: db2sdk.HeroFactionToDB(player.Faction),
			Gear:    gearPtr,
			Level:   level,
			Talents: dbTalents,
			UpdatedFromInstance: uuid.NullUUID{
				UUID:  instanceID,
				Valid: instanceID != uuid.Nil,
			},
			UpdatedAt: database.Timestamptz(player.Seen),
		})
	}

	if len(inserts) > 0 {
		res := tx.UpsertPlayers(ctx, inserts)
		if err := res.Close(); err != nil {
			return nil, fmt.Errorf("closing upsert players batch: %w", err)
		}
	}

	// Gear history rows FK into game_players, so they must be inserted after
	// the players batch commits its upserts.
	if len(gearHistory) > 0 {
		hres := tx.UpsertPlayerGearHistory(ctx, gearHistory)
		if err := hres.Close(); err != nil {
			return nil, fmt.Errorf("closing upsert gear history batch: %w", err)
		}
	}

	return guildWithMostPlayers, nil
}

func persistedPlayerLevel(player combatant.Combatant, udb *unitdb.Units) int16 {
	if player.Level != nil && *player.Level > 0 {
		return int16(*player.Level)
	}
	if info, ok := udb.Get(player.Guid); ok && info.LevelObservedAt == nil {
		return int16(info.Level)
	}
	return 0
}

// RenameGuilds canonicalizes guild names before they are persisted. If multiple
// parsed names resolve to the same guild, their member sets are merged.
func (g *Tracker) RenameGuilds(resolve func(string) string) {
	renamedGuilds := make(map[string]map[guid.GUID]struct{}, len(g.Guilds))
	for name, members := range g.Guilds {
		resolvedName := resolve(name)
		resolvedMembers, ok := renamedGuilds[resolvedName]
		if !ok {
			resolvedMembers = make(map[guid.GUID]struct{}, len(members))
			renamedGuilds[resolvedName] = resolvedMembers
		}
		for playerGUID := range members {
			resolvedMembers[playerGUID] = struct{}{}
		}
	}
	g.Guilds = renamedGuilds

	for playerGUID, player := range g.Players {
		if player.Guild == nil {
			continue
		}
		resolvedName := resolve(player.Guild.Name)
		if resolvedName == player.Guild.Name {
			continue
		}
		guild := *player.Guild
		guild.Name = resolvedName
		player.Guild = &guild
		g.Players[playerGUID] = player
	}
}

func sortedGuildNames(guilds map[string]map[guid.GUID]struct{}) []string {
	names := make([]string, 0, len(guilds))
	for name := range guilds {
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}

func sortedPlayerGUIDs(players map[guid.GUID]combatant.Combatant) []guid.GUID {
	guids := make([]guid.GUID, 0, len(players))
	for playerGUID := range players {
		guids = append(guids, playerGUID)
	}
	slices.Sort(guids)
	return guids
}

func optionalGemEnchantIDs(gems [4]int) []int32 {
	if gems == [4]int{} {
		return nil
	}

	ids := make([]int32, len(gems))
	for i, gemID := range gems {
		ids[i] = int32(gemID)
	}
	return ids
}

// Slot indices in a PlayerOutfit that never count toward average item level.
const (
	slotShirt  = 3
	slotTabard = 18
)

// averageItemLevel averages item_level across equipped slots, skipping shirt
// and tabard. Invalid (NULL) when no equipped item has a known item level.
func averageItemLevel(outfit database.PlayerOutfit) pgtype.Float4 {
	var sum, count int32
	for i, item := range outfit {
		if i == slotShirt || i == slotTabard {
			continue
		}
		if item.ItemID == 0 || item.ItemLevel == nil {
			continue
		}
		sum += *item.ItemLevel
		count++
	}
	if count == 0 {
		return pgtype.Float4{}
	}
	return pgtype.Float4{Float32: float32(sum) / float32(count), Valid: true}
}

func (g *Tracker) Finalize(ctx context.Context) error {
	return nil
}

// ObserveAura clears respec invalidation when the parse-wide aura tracker has
// authoritative evidence that Scrambled Brain ended, including forced expiry.
func (g *Tracker) ObserveAura(notification auras.Notification) {
	if notification.SpellID != respecAuraSpellID {
		return
	}
	switch notification.Type {
	case auras.NotifyRemoved, auras.NotifyExpired, auras.NotifyRemovedOnDeath:
		g.finishRespecAura(notification.Unit)
	}
}

func (g *Tracker) ProcessMessage(active bool, encounterID uuid.UUID, msg messages.Message) error {
	switch ty := msg.(type) {
	case *messages.SpellGo:
		g.observeCapstone(ty)
	case *messages.Cast: //nolint:staticcheck // Deliberate support for the legacy CAST transport.
		// The legacy CAST transport also carries numeric spell identity. Only the
		// completed "casts" action is authoritative, not starts, failures or channels.
		if ty.Action == types.CastActionsCasts && ty.Spell.ID > 0 {
			g.observeCapstone(&messages.SpellGo{Caster: ty.Caster.Gid, SpellID: chrondbc.SpellID(ty.Spell.ID)})
		}
	case *messages.Damage:
		if !active {
			return nil
		}
		if ty.Caster != nil && (*ty.Caster).IsPlayer() {
			g.Participant[*ty.Caster] = struct{}{}
		}
	case *messages.Heal:
		if !active {
			return nil
		}
		if ty.Caster.IsPlayer() {
			g.Participant[ty.Caster] = struct{}{}
		}
	case *messages.Unit:
		g.Unit(ty)
		if ty.Guid.IsPlayer() {
			_, observed := g.observedRespecAura[ty.Guid]
			if hasUnitAura(ty, respecAuraSpellID) {
				if !observed {
					g.observedRespecAura[ty.Guid] = struct{}{}
					g.respec(ty.Guid)
				}
			} else if observed && len(ty.Buffs) > 0 {
				// Non-empty UNIT_INFO buff lists are authoritative snapshots. Empty
				// lists may mean the addon could not read buffs, so do not treat them
				// as proof that the respec aura expired.
				g.finishRespecAura(ty.Guid)
			}
		}
	case *messages.Combatant:
		g.Guild(ty)
		g.Player(ty)
		if talents := g.Players[ty.Guid].Talents; talents != nil {
			if invalidated, ok := g.invalidatedTalentBuild[ty.Guid]; ok && talentsEqual(talents, invalidated) {
				// UNIT_INFO emits COMBATANT_INFO even when its cached talent data is
				// unchanged. Keep the old build invalidated until a different build or
				// a direct COMBATANT_TALENTS update arrives.
				g.invalidateTalents(ty.Guid)
			} else {
				g.repairTalents(ty.Guid)
			}
		}
	case *messages.CombatantTalents:
		g.CombatantTalents(ty)
		// Direct talent data is authoritative, even if the player selected the
		// same build again.
		g.repairTalents(ty.Guid)
	case *messages.Aura:
		// The goblin respec is only logged as a debuff application. Invalidate
		// the affected player's talents until the next talent update.
		if ty.SpellData != nil && int(ty.SpellData.ID) == respecAuraSpellID && ty.Target.IsPlayer() {
			switch ty.State {
			case types.AuraStateAdded:
				if _, observed := g.observedRespecAura[ty.Target]; !observed {
					g.observedRespecAura[ty.Target] = struct{}{}
					g.respec(ty.Target)
				}
			case types.AuraStateRemoved:
				g.finishRespecAura(ty.Target)
			}
		}
	case *messages.Transmog:
		g.Transmog(ty)
	}

	return nil
}

func hasUnitAura(unit *messages.Unit, spellID int) bool {
	for _, aura := range unit.Buffs {
		if aura.ID == spellID {
			return true
		}
	}
	return false
}

func (g *Tracker) invalidateTalents(player guid.GUID) {
	if _, invalidated := g.invalidatedTalentBuild[player]; !invalidated {
		// Outdoor talent evidence can be newer than this instance's local copy.
		if p, ok := g.units.Players[player]; ok {
			g.invalidatedTalentBuild[player] = cloneTalents(p.Talents)
		} else if p, ok := g.Players[player]; ok {
			g.invalidatedTalentBuild[player] = cloneTalents(p.Talents)
		} else {
			g.invalidatedTalentBuild[player] = nil
		}
	}

	g.InvalidatedTalents[player] = struct{}{}
	if p, ok := g.Players[player]; ok {
		p.Talents = nil
		g.Players[player] = p
	}
	g.units.InvalidatePlayerTalents(player)
}

// finishRespecAura allows the next COMBATANT_INFO snapshot to repair an
// invalidated build, even when the player selected the same talent layout.
// Keep the talents nil until that snapshot arrives so stale data is not ranked.
func (g *Tracker) finishRespecAura(player guid.GUID) {
	delete(g.observedRespecAura, player)
	// Aura expiry cannot make a build contradicted by a later capstone fresh.
	if live, ok := g.units.GetPlayer(player); ok && live.InferredSpecialization != nil {
		return
	}
	delete(g.invalidatedTalentBuild, player)
}

func (g *Tracker) repairTalents(player guid.GUID) {
	g.setInference(player, nil, false)
	delete(g.InvalidatedTalents, player)
	delete(g.invalidatedTalentBuild, player)
}

func cloneTalents(talents *combatant.Talents) *combatant.Talents {
	if talents == nil {
		return nil
	}
	clone := *talents
	for i := range clone.Trees {
		clone.Trees[i] = slices.Clone(talents.Trees[i])
	}
	return &clone
}

func talentsEqual(a, b *combatant.Talents) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	if a.Summary != b.Summary {
		return false
	}
	for i := range a.Trees {
		if !slices.Equal(a.Trees[i], b.Trees[i]) {
			return false
		}
	}
	return true
}

func (g *Tracker) Guild(msg *messages.Combatant) {
	if msg.ScoutingGuild || msg.Guild == nil {
		return
	}
	if msg.Guid.IsZero() || !msg.Guid.IsPlayer() {
		return
	}
	if msg.Guild.Name == "" {
		return
	}

	if _, ok := g.Guilds[msg.Guild.Name]; !ok {
		g.Guilds[msg.Guild.Name] = make(map[guid.GUID]struct{})
	}
	g.Guilds[msg.Guild.Name][msg.Guid] = struct{}{}
}

// Supplemental levels belong to the final reconciled scouting write, not this
// raw combat tracker: a later identity mismatch may invalidate their source.
func (g *Tracker) Unit(unit *messages.Unit) {
	if !unit.Guid.IsPlayer() || unit.Level <= 0 || unit.LevelObservedAt != nil {
		return
	}

	previous := g.Players[unit.Guid]
	observed := g.playerObservations(previous)
	if prior, ok := g.metadataObserved[unit.Guid]; ok {
		observed = prior
	}
	seen := unit.Date()
	if observed.Level.Valid && seen.Before(observed.Level.Time) {
		return
	}
	observed.Level = database.Timestamptz(seen)
	g.setPlayerObservations(unit.Guid, observed)
	g.PlayerLevel[unit.Guid] = unit.Level
	if exists, ok := g.Players[unit.Guid]; ok {
		level := unit.Level
		exists.Level = &level
		g.Players[unit.Guid] = exists
	}
}

func (g *Tracker) Player(msg *messages.Combatant) {
	gid := msg.Guid
	if gid.IsZero() || !gid.IsPlayer() {
		return
	}
	c := msg.Combatant
	if g.units != nil {
		if live, ok := g.units.GetPlayer(gid); ok {
			c.TalentEpoch = live.TalentEpoch
			c.InferredSpecialization = live.InferredSpecialization
		}
	}
	// Do not let tentative scouting enrichment survive a late identity mismatch.
	// The final reconciled direct scouting write owns these supplemental fields.
	if msg.ScoutingRace {
		c.Race = types.HeroRacesUnknown
	}
	if msg.ScoutingGender {
		c.Gender = types.HeroGenderUnknown
	}
	if msg.ScoutingGuild {
		c.Guild = nil
	}

	// If COMBATANT_TALENTS arrived before COMBATANT_INFO, merge the
	// detailed talent data (which includes tab names) into this player.
	if pending, ok := g.PendingTalents[gid]; ok {
		if pending.epoch == g.units.PlayerTalentEpoch(gid) {
			c.Talents = pending.talents
		}
		delete(g.PendingTalents, gid)
	}

	previous, ok := g.Players[gid]
	raw := c
	if ok {
		c.MergeExisting(previous)
		gearExists := false
		for _, item := range c.GearSetups {
			if item.ItemID != 0 {
				gearExists = true
				break
			}
		}
		if !gearExists {
			c.GearSetups = previous.GearSetups
		}
	}

	observed := g.playerObservations(previous)
	if prior, exists := g.metadataObserved[gid]; exists {
		observed = prior
	}
	if previous.Level == nil {
		if level, exists := g.PlayerLevel[gid]; exists {
			previous.Level = &level
		}
	}
	observed.merge(&c, raw, previous)
	g.setPlayerObservations(gid, observed)

	if c.Level == nil || *c.Level <= 0 {
		lvl, uok := g.PlayerLevel[gid]
		if uok {
			c.Level = &lvl
		}
	}

	g.Players[gid] = c
	g.ByName[msg.Name] = gid
}

func (g *Tracker) CombatantTalents(msg *messages.CombatantTalents) {
	gid := msg.Guid
	if gid.IsZero() || !gid.IsPlayer() {
		return
	}

	// Build a Talents struct from the detailed tab info
	tls := &combatant.Talents{}
	for i, tab := range msg.Tabs {
		tls.TabNames[i] = tab.TabName
		ranks := make([]uint8, len(tab.RankDigits))
		var sum uint8
		for j, ch := range tab.RankDigits {
			v := uint8(ch - '0')
			ranks[j] = v
			sum += v
		}
		tls.Trees[i] = ranks
		tls.Summary[i] = sum
	}

	// Repair parse-wide talent state even before this instance has a local player.
	g.units.UpdatePlayerTalents(gid, tls)

	// If we already have this player, merge talents in.
	// We only update the Talents field — COMBATANT_TALENTS does not carry
	// class/race/gender/gear, so those must come from COMBATANT_INFO.
	if pl, ok := g.Players[gid]; ok {
		pl.Talents = tls
		g.Players[gid] = pl
		return
	}

	// Player not yet seen via COMBATANT_INFO — store talents keyed by name
	// so they can be merged when COMBATANT_INFO arrives. We don't create a
	// minimal Combatant here because it would lack class/race/gender and
	// could be written to the DB with empty required fields.
	g.PendingTalents[gid] = pendingTalent{
		epoch:   g.units.PlayerTalentEpoch(gid),
		name:    msg.PlayerName,
		talents: tls,
	}
}

func (g *Tracker) Transmog(msg *messages.Transmog) {
	gid, ok := g.ByName[msg.PlayerName]
	if !ok {
		return
	}

	pl := g.Players[gid]
	for _, item := range msg.Transmogs {
		if item.Slot < 0 || int(item.Slot) >= len(pl.GearSetups) {
			continue
		}

		pl.GearSetups[item.Slot].ItemID = int(item.ItemID)
		pl.GearSetups[item.Slot].TransmogID = ptr.Ref(int(item.TransmogID))
	}
}
