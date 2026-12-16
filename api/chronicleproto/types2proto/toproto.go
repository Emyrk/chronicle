package types2proto

import (
	"time"

	"github.com/Emyrk/chronicle/api/chronicleproto"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/internal/ptr"
	"github.com/Emyrk/chronicle/internal/slice"
)

// EventMeta creates an EventMeta proto from a message, including activity data.
func EventMeta(from time.Time, idx int32, msg messages.Message) *chronicleproto.EventMeta {
	meta := &chronicleproto.EventMeta{
		Index:       idx,
		OffsetMilli: msg.Date().UnixMilli() - from.UnixMilli(),
		IsSynthetic: msg.IsSynthetic(),
	}
	for gid, actType := range msg.Activity() {
		meta.Activity = append(meta.Activity, &chronicleproto.ActivityEntry{
			Guid:      gid.String(),
			EventType: string(actType),
		})
	}
	return meta
}

func SpellData(spell *chrondbc.Spell) *chronicleproto.SpellData {
	if spell == nil {
		return nil
	}
	return &chronicleproto.SpellData{
		Id:            int32(spell.ID),
		Name:          spell.Name(),
		AttackOutcome: uint32(spell.AttackOutcome()),
	}
}

func Damage(from time.Time, idx int32, dmg *messages.Damage) *chronicleproto.Damage {
	school := schoolWithFallback(dmg.School, dmg.SpellData)
	return &chronicleproto.Damage{
		Meta:       EventMeta(from, idx, dmg),
		Caster:     OptionalGUID(dmg.Caster),
		SourceName: dmg.SourceName(),
		Target:     dmg.Target.String(),
		HitType:    HitType(dmg.HitType),
		Amount:     dmg.Amount,
		School:     School(school),
		Schools:    Schools(school),
		Tailers:    slice.List(dmg.Trailer, TrailerEntry),
		SpellData:  SpellData(dmg.SpellData),
		Unranked:   dmg.Unranked,
		Overkill:   dmg.Overkill,
	}
}

func Heal(from time.Time, idx int32, heal *messages.Heal) *chronicleproto.Heal {
	school := schoolWithFallback(heal.School, heal.SpellData)
	return &chronicleproto.Heal{
		Meta:       EventMeta(from, idx, heal),
		Caster:     heal.Caster.String(),
		Target:     heal.Target.String(),
		SourceName: heal.SpellName,
		Amount:     heal.Amount,
		HitType:    HitType(heal.HitType),
		SpellData:  SpellData(heal.SpellData),
		School:     School(school),
		Schools:    Schools(school),
		Overheal:   heal.Overheal,
		Absorbed:   heal.Absorbed,
	}
}

func UnitPosition(from time.Time, idx int32, position *messages.UnitPosition) *chronicleproto.UnitPosition {
	var facing *float64
	if position.HasFacing || position.Facing != 0 {
		facing = ptr.Ref(position.Facing)
	}
	return &chronicleproto.UnitPosition{
		Meta:   EventMeta(from, idx, position),
		Unit:   position.Unit.String(),
		X:      position.X,
		Y:      position.Y,
		MapId:  position.MapID,
		Facing: facing,
		Z:      position.Z,
		Floor:  position.Floor,
	}
}

func UnitResources(from time.Time, idx int32, resources *messages.UnitResources) *chronicleproto.UnitResources {
	return &chronicleproto.UnitResources{
		Meta:             EventMeta(from, idx, resources),
		Unit:             resources.Unit.String(),
		CurrentHealth:    resources.CurrentHealth,
		MaximumHealth:    resources.MaximumHealth,
		Absorb:           resources.Absorb,
		PowerType:        resources.PowerType.String(),
		CurrentPower:     resources.CurrentPower,
		MaximumPower:     resources.MaximumPower,
		AttackPower:      resources.AttackPower,
		SpellPower:       resources.SpellPower,
		Armor:            resources.Armor,
		UnitLevel:        resources.UnitLevel,
		AverageItemLevel: resources.AverageItemLevel,
	}
}

func ResourceChange(from time.Time, idx int32, rc *messages.ResourceChange) *chronicleproto.ResourceChange {
	return &chronicleproto.ResourceChange{
		Meta:         EventMeta(from, idx, rc),
		Target:       rc.Target.String(),
		Amount:       rc.Amount,
		ResourceType: rc.Resource.String(),
		Caster:       OptionalGUID(rc.Caster),
		SourceName:   rc.SpellName,
		Direction:    rc.Direction.String(),
		SpellData:    SpellData(rc.SpellData),
		OverResource: rc.OverResource,
	}
}

func ExtraAttack(from time.Time, idx int32, ea *messages.ExtraAttack) *chronicleproto.ExtraAttack {
	return &chronicleproto.ExtraAttack{
		Meta:       EventMeta(from, idx, ea),
		Target:     ea.Caster.String(), // Extra attacks are granted to the caster
		Amount:     ea.Amount,
		SourceName: ea.FromSpellName,
		SpellData:  SpellData(ea.Spell),
	}
}

func Slain(from time.Time, idx int32, ea *messages.Slain) *chronicleproto.Slain {
	var att *chronicleproto.Damage
	if ea.Attribution != nil {
		switch typed := ea.Attribution.(type) {
		case *messages.Damage:
			if typed != nil {
				att = Damage(typed.Date(), -1, typed)
			}
		default:
			// unexpected type
		}
	}
	return &chronicleproto.Slain{
		Meta:        EventMeta(from, idx, ea),
		Target:      ea.Victim.String(),
		Caster:      OptionalGUID(ea.Killer),
		Attribution: att,
	}
}

func Resurrection(from time.Time, idx int32, resurrection *messages.Resurrection) *chronicleproto.Resurrection {
	return &chronicleproto.Resurrection{
		Meta:   EventMeta(from, idx, resurrection),
		Source: resurrection.Source.String(),
		Target: resurrection.Target.String(),
		Spell:  SpellData(resurrection.Spell),
	}
}

func SpellGo(from time.Time, idx int32, ca *messages.SpellGo) *chronicleproto.SpellGo {
	var target *string
	if ca.Target != nil {
		target = ptr.Ref(ca.Target.String())
	}
	var corpseOwner *string
	if ca.CorpseOwner != nil {
		corpseOwner = ptr.Ref(ca.CorpseOwner.String())
	}

	return &chronicleproto.SpellGo{
		Meta:        EventMeta(from, idx, ca),
		ItemID:      ca.ItemID,
		SpellData:   SpellData(ca.SpellData),
		Caster:      ca.Caster.String(),
		Target:      target,
		NumHits:     ca.NumTargetsHit,
		NumMisses:   ca.NumTargetsMissed,
		CorpseOwner: corpseOwner,
	}
}

func SpellStart(from time.Time, idx int32, ca *messages.SpellStart) *chronicleproto.SpellStart {
	var target *string
	if ca.Target != nil {
		target = ptr.Ref(ca.Target.String())
	}

	return &chronicleproto.SpellStart{
		Meta:             EventMeta(from, idx, ca),
		ItemID:           ca.ItemID,
		SpellData:        SpellData(ca.SpellData),
		Caster:           ca.Caster.String(),
		Target:           target,
		CastFlags:        int32(ca.Flags),
		CastTimeMilli:    int32(ca.CastTime.Milliseconds()),
		ChannelTimeMilli: int32(ca.ChannelDuration.Milliseconds()),
		SpellType:        ca.SpellType,
	}
}

func SpellFail(from time.Time, idx int32, ca *messages.SpellFail) *chronicleproto.SpellFail {
	return &chronicleproto.SpellFail{
		Meta:          EventMeta(from, idx, ca),
		Caster:        ca.Caster.String(),
		SpellData:     SpellData(ca.SpellData),
		FailedBySever: ca.FailedByServer,
	}
}

// nolint: staticcheck
func Cast(from time.Time, idx int32, ca *messages.Cast) *chronicleproto.Cast {
	var target *string
	if ca.Target != nil {
		target = ptr.Ref(ca.Target.Gid.String())
	}
	return &chronicleproto.Cast{
		Meta:   EventMeta(from, idx, ca),
		Caster: ca.Caster.Gid.String(),
		Action: CastAction(ca.Action),
		Target: target,
		Spell:  Spell(ca.Spell),
	}
}

func Aura(from time.Time, idx int32, a *messages.Aura) *chronicleproto.Aura {
	return &chronicleproto.Aura{
		Meta:          EventMeta(from, idx, a),
		Target:        a.Target.String(),
		SpellName:     a.SpellName,
		CurrentAmount: a.Amount,
		Application:   Application(a.Application),
		State:         AuraState(a.State),
		SpellData:     SpellData(a.SpellData),
		IsBuff:        a.IsBuff,
		Caster:        OptionalGUID(a.Source),
		Transition:    AuraTransition(a.Transition),
	}
}

func AuraCast(from time.Time, idx int32, a *messages.AuraCast) *chronicleproto.AuraCast {
	var target *string
	if a.Target != nil {
		target = ptr.Ref(a.Target.String())
	}

	return &chronicleproto.AuraCast{
		Meta:            EventMeta(from, idx, a),
		Spell:           SpellData(a.Spell),
		Caster:          a.Caster.String(),
		Target:          target,
		Effect:          int32(a.Effect),
		Amplitude:       a.Amplitude,
		EffectAuraName:  int32(a.EffectAuraName),
		DurationMS:      a.DurationMS,
		CapStatus:       a.AuraCapStatus,
		EffectMiscValue: a.EffectMiscValue,
	}
}

func Spell(spell types.Spell) *chronicleproto.Spell {
	var rank *int32
	if spell.Rank != nil {
		//nolint:gosec
		rank = ptr.Ref(int32(*spell.Rank))
	}
	return &chronicleproto.Spell{
		Name: spell.Name,
		//nolint:gosec
		Id:   int32(spell.ID),
		Rank: rank,
	}
}

func Application(app types.AuraApplication) chronicleproto.AuraApplication {
	switch app {
	case types.AuraApplicationRemoved:
		return chronicleproto.AuraApplication_ApplicationRemoved
	case types.AuraApplicationGains:
		return chronicleproto.AuraApplication_ApplicationGains
	case types.AuraApplicationFades:
		return chronicleproto.AuraApplication_ApplicationFades
	default:
		return chronicleproto.AuraApplication_ApplicationUnknown
	}
}

func AuraState(app types.AuraState) chronicleproto.AuraState {
	switch app {
	case types.AuraStateModified:
		return chronicleproto.AuraState_StateModified
	case types.AuraStateRemoved:
		return chronicleproto.AuraState_StateRemoved
	case types.AuraStateAdded:
		return chronicleproto.AuraState_StateAdded
	default:
		return chronicleproto.AuraState_StateUnknown
	}
}

func AuraTransition(transition messages.AuraTransition) chronicleproto.AuraTransition {
	switch transition {
	case messages.AuraTransitionApplied:
		return chronicleproto.AuraTransition_TransitionApplied
	case messages.AuraTransitionRefreshed:
		return chronicleproto.AuraTransition_TransitionRefreshed
	case messages.AuraTransitionStackChanged:
		return chronicleproto.AuraTransition_TransitionStackChanged
	case messages.AuraTransitionRemoved:
		return chronicleproto.AuraTransition_TransitionRemoved
	default:
		return chronicleproto.AuraTransition_TransitionUnknown
	}
}

func CastAction(action types.CastActions) chronicleproto.CastAction {
	switch action {
	case types.CastActionsCasts:
		return chronicleproto.CastAction_ActionCasts
	case types.CastActionsFailsCasting:
		return chronicleproto.CastAction_ActionFailsCasting
	case types.CastActionsBeginsToCast:
		return chronicleproto.CastAction_ActionBeginsToCast
	case types.CastActionsChannels:
		return chronicleproto.CastAction_ActionChannels
	default:
		return chronicleproto.CastAction_ActionUnknown
	}
}

func OptionalGUID(id *guid.GUID) *string {
	if id == nil {
		return nil
	}
	str := id.String()
	return &str
}

func TrailerEntry(t types.TrailerEntry) *chronicleproto.Tailer {
	return &chronicleproto.Tailer{
		Amount:  t.Amount,
		HitType: HitType(t.HitType),
	}
}

func HitType(hitType types.HitType) uint32 {
	return uint32(hitType)
}

func UnitClassification(from time.Time, idx int32, msg *messages.UnitClassificationEvent) *chronicleproto.UnitClassification {
	uc := &chronicleproto.UnitClassification{
		Meta:        EventMeta(from, idx, msg),
		Target:      msg.Target.String(),
		UnitType:    int32(msg.UnitType),
		Affiliation: int32(msg.Affiliation),
	}
	if msg.Spell != nil {
		uc.SpellId = int32(msg.Spell.ID)
	}
	if msg.Owner != nil {
		s := msg.Owner.String()
		uc.Owner = &s
	}
	if msg.Controller != nil {
		s := msg.Controller.String()
		uc.Controller = &s
	}
	return uc
}

func CombatantInfo(from time.Time, idx int32, msg *messages.Combatant) *chronicleproto.CombatantInfo {
	ci := &chronicleproto.CombatantInfo{
		Meta:      EventMeta(from, idx, msg),
		Guid:      msg.Guid.String(),
		Name:      msg.Name,
		HeroClass: string(msg.HeroClass),
		Race:      string(msg.Race),
		Gender:    int32(msg.Gender),
	}
	if msg.Guild != nil {
		ci.GuildName = &msg.Guild.Name
	}
	for _, g := range msg.GearSetups {
		ci.Gear = append(ci.Gear, GearSlot(g))
	}
	if msg.InferredSpecialization != nil {
		ci.InferredSpecialization = &chronicleproto.InferredSpecialization{
			Spec:    msg.InferredSpecialization.Spec,
			SpellId: msg.InferredSpecialization.SpellID,
		}
	}
	if msg.Talents != nil {
		ci.Talents = TalentSummary(msg.Talents)
	}
	if msg.V22 != nil {
		ci.V22 = &chronicleproto.CombatantInfoV22{
			TeamId:                 ptr.Ref(msg.V22.TeamID),
			Strength:               ptr.Ref(msg.V22.Strength),
			Agility:                ptr.Ref(msg.V22.Agility),
			Stamina:                ptr.Ref(msg.V22.Stamina),
			Intellect:              ptr.Ref(msg.V22.Intellect),
			Parry:                  ptr.Ref(msg.V22.Parry),
			Block:                  ptr.Ref(msg.V22.Block),
			UnknownStat:            ptr.Ref(msg.V22.UnknownStat),
			MeleeCritRating:        ptr.Ref(msg.V22.MeleeCritRating),
			RangedCritRating:       ptr.Ref(msg.V22.RangedCritRating),
			SpellCritRating:        ptr.Ref(msg.V22.SpellCritRating),
			Speed:                  ptr.Ref(msg.V22.Speed),
			Leech:                  ptr.Ref(msg.V22.Leech),
			MeleeHasteRating:       ptr.Ref(msg.V22.MeleeHasteRating),
			RangedHasteRating:      ptr.Ref(msg.V22.RangedHasteRating),
			SpellHasteRating:       ptr.Ref(msg.V22.SpellHasteRating),
			Avoidance:              ptr.Ref(msg.V22.Avoidance),
			Mastery:                ptr.Ref(msg.V22.Mastery),
			DamageDoneVersatility:  ptr.Ref(msg.V22.DamageDoneVersatility),
			HealingDoneVersatility: ptr.Ref(msg.V22.HealingDoneVersatility),
			DamageTakenVersatility: ptr.Ref(msg.V22.DamageTakenVersatility),
			Armor:                  ptr.Ref(msg.V22.Armor),
			SpecId:                 ptr.Ref(msg.V22.SpecID),
		}
		if msg.V22.Spirit != nil {
			ci.V22.Spirit = ptr.Ref(*msg.V22.Spirit)
		} else {
			ci.V22.Dodge = ptr.Ref(msg.V22.Dodge)
		}
		if msg.V22.AdditionalUnknownStat != nil {
			ci.V22.AdditionalUnknownStat = ptr.Ref(*msg.V22.AdditionalUnknownStat)
		}
	}
	return ci
}

func GearSlot(g combatant.GearItem) *chronicleproto.CombatantGearSlot {
	slot := &chronicleproto.CombatantGearSlot{
		//nolint:gosec
		ItemId: int32(g.ItemID),
	}
	if g.ItemLevel != 0 {
		//nolint:gosec
		slot.ItemLevel = ptr.Ref(int32(g.ItemLevel))
	}
	if g.EnchantID != nil {
		//nolint:gosec
		slot.EnchantId = ptr.Ref(int32(*g.EnchantID))
	}
	if g.TempEnchantID != nil {
		//nolint:gosec
		slot.TemporaryEnchantId = ptr.Ref(int32(*g.TempEnchantID))
	}
	if g.GemEnchantIDs != [4]int{} {
		slot.GemEnchantIds = make([]int32, len(g.GemEnchantIDs))
		for i, gemID := range g.GemEnchantIDs {
			//nolint:gosec
			slot.GemEnchantIds[i] = int32(gemID)
		}
	}
	if len(g.BonusIDs) > 0 {
		slot.BonusIds = make([]int32, len(g.BonusIDs))
		for i, bonusID := range g.BonusIDs {
			//nolint:gosec
			slot.BonusIds[i] = int32(bonusID)
		}
	}
	if len(g.Gems) > 0 {
		slot.Gems = make([]*chronicleproto.CombatantGearGem, len(g.Gems))
		for i, gem := range g.Gems {
			slot.Gems[i] = &chronicleproto.CombatantGearGem{
				//nolint:gosec
				ItemId: int32(gem.ItemID),
				//nolint:gosec
				ItemLevel: int32(gem.ItemLevel),
			}
		}
	}
	return slot
}

func TalentSummary(t *combatant.Talents) *chronicleproto.CombatantTalents {
	trees := make([]string, 3)
	for i, tree := range t.Trees {
		ranks := make([]byte, len(tree))
		for j, r := range tree {
			ranks[j] = '0' + r
		}
		trees[i] = string(ranks)
	}
	return &chronicleproto.CombatantTalents{
		Summary: []int32{int32(t.Summary[0]), int32(t.Summary[1]), int32(t.Summary[2])},
		Trees:   trees,
	}
}

var schoolMappings = []struct {
	mask  types.School
	proto chronicleproto.School
}{
	{types.PhysicalSchool, chronicleproto.School_Physical},
	{types.HolySchool, chronicleproto.School_Holy},
	{types.FireSchool, chronicleproto.School_Fire},
	{types.NatureSchool, chronicleproto.School_Nature},
	{types.FrostSchool, chronicleproto.School_Frost},
	{types.ShadowSchool, chronicleproto.School_Shadow},
	{types.ArcaneSchool, chronicleproto.School_Arcane},
}

// School returns the first school in a school mask for legacy scalar proto
// fields. New consumers should use Schools to preserve every school.
func School(school types.School) chronicleproto.School {
	if school == types.NoneSchool {
		return chronicleproto.School_None
	}
	for _, mapping := range schoolMappings {
		if school.Has(mapping.mask) {
			return mapping.proto
		}
	}
	return chronicleproto.School_Unknown
}

// Schools expands a school bitmask into its component proto enum values.
func Schools(school types.School) []chronicleproto.School {
	if school == types.NoneSchool {
		return []chronicleproto.School{chronicleproto.School_None}
	}

	schools := make([]chronicleproto.School, 0, len(schoolMappings))
	for _, mapping := range schoolMappings {
		if school.Has(mapping.mask) {
			schools = append(schools, mapping.proto)
		}
	}
	if len(schools) == 0 {
		return []chronicleproto.School{chronicleproto.School_Unknown}
	}
	return schools
}

// schoolWithFallback keeps the combat log's parsed school as authoritative, but
// backfills from the resolved DBC spell when the log omitted the school
// (types.NoneSchool). Some log formats (e.g. certain Turtle SPELL_DMG lines)
// leave the school field empty; without this, downstream consumers such as
// vulnerability-effect filtering and resist analysis would see the wrong school.
// spell may be nil (melee, or parsers that don't attach spell data), in which
// case the parsed value is used as-is.
func schoolWithFallback(parsed types.School, spell *chrondbc.Spell) types.School {
	if parsed == types.NoneSchool && spell != nil {
		return spell.School.ToType()
	}
	return parsed
}

func Dispel(from time.Time, idx int32, d *messages.Dispel) *chronicleproto.Dispel {
	var dt chronicleproto.DispelType
	if d.Spell != nil {
		dt = DispelTypeConv(d.Spell.DispelType)
	}
	return &chronicleproto.Dispel{
		Meta:       EventMeta(from, idx, d),
		Caster:     d.Caster.String(),
		Target:     d.Target.String(),
		SpellData:  SpellData(d.Spell),
		DispelType: dt,
	}
}

func Interrupt(from time.Time, idx int32, i *messages.Interrupt) *chronicleproto.Interrupt {
	school := schoolWithFallback(i.ExtraSchool, i.InterruptedSpell)
	return &chronicleproto.Interrupt{
		Meta:         EventMeta(from, idx, i),
		Caster:       i.Caster.String(),
		Target:       i.Target.String(),
		SpellName:    i.SpellName,
		ExtraSpellId: i.ExtraSpellID,
		ExtraSchool:  School(school),
		ExtraSchools: Schools(school),
	}
}
func Absorbed(from time.Time, idx int32, a *messages.Absorbed) *chronicleproto.Absorbed {
	school := schoolWithFallback(a.AbsorbSchool, a.AbsorbSpell)
	return &chronicleproto.Absorbed{
		Meta:            EventMeta(from, idx, a),
		Attacker:        a.Attacker.String(),
		Target:          a.Target.String(),
		DamageSpellData: SpellData(a.DamageSpell),
		Caster:          a.Caster.String(),
		AbsorbSpellData: SpellData(a.AbsorbSpell),
		AbsorbSchool:    School(school),
		AbsorbSchools:   Schools(school),
		Amount:          a.Amount,
		Estimated:       a.IsSynthetic(),
	}
}

func DispelTypeConv(dt chrondbc.DispelType) chronicleproto.DispelType {
	return chronicleproto.DispelType(dt)
}

// CompanionStats converts a CompanionStats parser message to its proto representation.
func CompanionStats(from time.Time, idx int32, msg *messages.CompanionStats) *chronicleproto.CompanionStats {
	buckets := make([]int32, len(msg.Buckets))
	for i, v := range msg.Buckets {
		//nolint:gosec
		buckets[i] = int32(v)
	}
	return &chronicleproto.CompanionStats{
		Meta:    EventMeta(from, idx, msg),
		Dirty:   int32(msg.Dirty), //nolint:gosec
		Buckets: buckets,
	}
}

func RaidGroup(from time.Time, idx int32, msg *messages.RaidGroup) *chronicleproto.RaidGroup {
	members := make([]string, 0, messages.RaidGroupCount*messages.RaidGroupSize)
	for _, group := range msg.Groups {
		for _, member := range group {
			if member.IsZero() {
				members = append(members, "")
			} else {
				members = append(members, member.String())
			}
		}
	}
	return &chronicleproto.RaidGroup{
		Meta:             EventMeta(from, idx, msg),
		GroupMemberGuids: members,
	}
}

// Consume converts a Consume parser message to its proto representation.
func Consume(from time.Time, idx int32, ev *messages.Consume) *chronicleproto.Consume {
	return &chronicleproto.Consume{
		Meta:                EventMeta(from, idx, ev),
		ConsumeId:           ev.ConsumeID,
		EvidenceId:          ev.EvidenceID,
		Player:              ev.Player.String(),
		ItemId:              ev.ItemID,
		ItemName:            ev.ItemName,
		CandidateItemIds:    ev.CandidateItemIDs,
		SpellData:           SpellData(ev.SpellData),
		Kind:                chronicleproto.EvidenceKind(ev.Kind),
		Confidence:          chronicleproto.EvidenceConfidence(ev.Confidence),
		ConsumedAtUnixMilli: ev.ConsumedAtUnixMs,
		ObservedAtUnixMilli: ev.ObservedAtUnixMs,
		Amount:              ev.Amount,
		ResourceType:        ev.ResourceType,
		IsProjection:        ev.IsProjection,
	}
}
