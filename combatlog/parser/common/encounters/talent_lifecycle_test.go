package encounters

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/identifier"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/stretchr/testify/require"
)

func TestTalentLifecycleOutsideRecognizedInstance(t *testing.T) {
	t.Parallel()
	for _, change := range []string{"fresh talents", "fresh snapshot", "respec", "respec snapshot"} {
		t.Run(change, func(t *testing.T) {
			t.Parallel()
			data := &talents.TalentTreeData{Classes: map[int32]talents.ClassTalentData{2: {Tabs: []talents.TalentTabData{
				{Name: "Holy", OrderIndex: 0, Talents: []talents.TalentEntry{{TierID: 10, TabIndex: 0, SpellRanks: []int32{53563}}}},
				{Name: "Protection", OrderIndex: 1, Talents: []talents.TalentEntry{{TierID: 10, TabIndex: 0, SpellRanks: []int32{53595}}}},
				{Name: "Retribution", OrderIndex: 2, Talents: []talents.TalentEntry{{TierID: 10, TabIndex: 0, SpellRanks: []int32{53385}}}},
			}}}}
			ctx := parsectx.With(context.Background(), parsectx.Context{TalentTrees: data})
			logger := slog.New(slog.NewTextHandler(io.Discard, nil))
			state := NewWithInstanceResolver(ctx, logger, nil, func(_ bool, z zone.Zone, db *unitdb.Units) *instances.Hookable {
				if z.Name != "raidA" && z.Name != "raidB" {
					return nil
				}
				return instances.NewHookable(ctx, logger, db, z, instances.InstanceParams{Name: z.Name, MatchesZone: func(next zone.Zone) bool { return next.Name == z.Name }, Idf: identifier.NewIdentifier(map[uint32]instances.Identity{})})
			})
			at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
			enter := func(name string) {
				at = at.Add(time.Minute)
				state.Zone(messages.Zone{Zone: zone.Zone{Name: name, IsInstance: name != "outdoors", Seen: at}})
			}
			process := func(m messages.Message) { require.NoError(t, state.Process(m)) }
			enter("raidA")
			require.NotNil(t, state.CurrentInstance)
			id := guid.GUID(10)
			process(&messages.Combatant{MessageBase: messages.Base(at), Combatant: combatant.Combatant{Guid: id, Name: "Paladin", HeroClass: types.HeroClassesPALADIN, Talents: &combatant.Talents{Summary: [3]uint8{0, 0, 51}, Trees: [3][]uint8{{0}, {0}, {1}}}}})
			process(&messages.SpellGo{MessageBase: messages.Base(at), Caster: id, SpellID: 53563})
			require.Equal(t, "Holy", state.Units.Players[id].InferredSpecialization.Spec)
			epoch := state.Units.Players[id].TalentEpoch
			enter("outdoors")
			require.Nil(t, state.CurrentInstance)
			switch change {
			case "fresh talents":
				process(&messages.CombatantTalents{MessageBase: messages.Base(at), Guid: id, Tabs: [3]messages.CombatantTalentTab{{TabName: "Holy", RankDigits: "0"}, {TabName: "Protection", RankDigits: "0"}, {TabName: "Retribution", RankDigits: "1"}}})
			case "fresh snapshot":
				process(&messages.Combatant{MessageBase: messages.Base(at), Combatant: combatant.Combatant{Guid: id, Name: "Paladin", HeroClass: types.HeroClassesPALADIN, Talents: &combatant.Talents{Summary: [3]uint8{0, 0, 1}, Trees: [3][]uint8{{0}, {0}, {1}}}}})
			case "respec snapshot":
				process(&messages.Unit{MessageBase: messages.Base(at), Info: unitinfo.Info{Guid: id, Buffs: []unitinfo.Buff{{ID: 57734, Applications: 1}}}})
			case "respec":
				process(&messages.Aura{MessageBase: messages.Base(at), Target: id, SpellData: &chrondbc.Spell{ID: 57734}, State: types.AuraStateAdded})
			}
			enter("raidB")
			require.NotNil(t, state.CurrentInstance)
			require.Nil(t, state.Units.Players[id].InferredSpecialization, "outdoor lifecycle evidence must clear prior inferred Holy")
			if change == "fresh talents" || change == "fresh snapshot" {
				require.NotNil(t, state.Units.Players[id].Talents)
				require.Equal(t, uint8(1), state.Units.Players[id].Talents.Trees[2][0])
				require.Equal(t, epoch, state.Units.Players[id].TalentEpoch)
				// Reusing raidA must reject the actual outdoor-repaired build, not its
				// instance-local pre-outdoor snapshot, if a new cast contradicts it.
				fresh := state.Units.Players[id]
				enter("raidA")
				process(&messages.SpellGo{MessageBase: messages.Base(at), Caster: id, SpellID: 53563})
				process(&messages.Combatant{MessageBase: messages.Base(at), Combatant: fresh})
				require.Nil(t, state.Units.Players[id].Talents, "cached outdoor build remains rejected after a new contradiction")
				require.Equal(t, "Holy", state.Units.Players[id].InferredSpecialization.Spec)

			} else {
				require.Nil(t, state.Units.Players[id].Talents)
				require.Equal(t, epoch+1, state.Units.Players[id].TalentEpoch)
				// The same aura observed after the zone change must not advance twice.
				process(&messages.Aura{MessageBase: messages.Base(at), Target: id, SpellData: &chrondbc.Spell{ID: 57734}, State: types.AuraStateAdded})
				require.Equal(t, epoch+1, state.Units.Players[id].TalentEpoch)
			}
		})
	}
}
