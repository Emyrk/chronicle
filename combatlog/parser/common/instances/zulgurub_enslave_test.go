package instances

import (
	"log/slog"
	"testing"
	"time"

	"github.com/Emyrk/chronicle/combatlog/parser/common/characters"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/unitinfo"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/gamedb/chrondbc"
	"github.com/stretchr/testify/require"
)

func TestZulGurubEnslave(t *testing.T) {
	t.Parallel()
	t.Run("Mad Servant", func(t *testing.T) { testZulGurubEnslave(t, 15111) })
	t.Run("Mad Voidwalker", func(t *testing.T) { testZulGurubEnslave(t, 15146) })
}

func testZulGurubEnslave(t *testing.T, entry uint32) {
	t.Parallel()
	fl := database.WoWFlavor{database.FlavorVanilla, database.FlavorOctoWoW, database.FlavorNightmareOfUrsol}
	ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: fl, Format: database.LogFormat112aCcAddon})
	db := unitdb.New(fl)
	h := ZulGurubFactory.NewHookable(ctx, slog.Default(), db, zone.Zone{}, fl)
	id, other, player := creatureGUID(entry, 1), creatureGUID(entry, 2), guid.GUID(1)
	spell := &chrondbc.Spell{ID: 11726}
	base := func(sec int64) messages.MessageBase { return messages.Base(time.Unix(sec, 0)) }
	hit := func(sec int64, g guid.GUID) {
		require.NoError(t, h.Process(&messages.Damage{MessageBase: base(sec), Caster: &g, Target: player, Amount: 10}))
	}
	control := func(sec int64, gain bool) {
		require.NoError(t, h.Process(&messages.PossessionChange{
			MessageBase: base(sec), Target: id, Controller: player,
			Spell: spell, Gained: gain, Duration: 5 * time.Minute,
		}))
	}
	hit(1, id)
	char, _ := h.Characters.Get(id)
	require.True(t, char.IsActive())
	control(2, true)
	require.False(t, char.IsActive())
	hit(3, id)
	require.False(t, h.FightActive())
	hit(4, other)
	require.True(t, h.FightActive())
	control(5, false)
	hit(6, id)
	require.True(t, char.IsActive())
	control(7, true)
	require.False(t, char.IsActive())
	require.True(t, h.FightActive())
	require.NoError(t, h.Process(&messages.Slain{MessageBase: base(8), Victim: other}))
	require.False(t, h.FightActive())

	// Missing a release must not suppress a later hostile pull indefinitely.
	hit(308, id)
	require.True(t, char.IsActive())
}

func TestZulGurubEnslaveSnapshot(t *testing.T) {
	t.Parallel()
	db := unitdb.New(database.WoWFlavor{database.FlavorOctoWoW})
	id, player := creatureGUID(15146, 1), guid.GUID(1)
	now := time.Unix(100, 0)
	imp := creatureGUID(15111, 2)
	other := creatureGUID(14668, 3) // Corrupted Infernal
	for _, target := range []guid.GUID{id, imp, other} {
		db.Update(unitinfo.Info{Guid: target, Name: "Demon"})
		db.SetPossessed(target, player, &chrondbc.Spell{ID: 11726}, now, 5*time.Minute)
		require.NoError(t, db.ProcessMessage(&messages.Unit{
			MessageBase: messages.Base(now.Add(4 * time.Minute)),
			Info: unitinfo.Info{
				Guid: target, Name: "Demon", Owner: &player, CanCooperate: true,
				Buffs: []unitinfo.Buff{{ID: 11726, Applications: 1}},
			},
		}))
	}
	start := &messages.Damage{MessageBase: messages.Base(now.Add(6 * time.Minute))}
	require.NoError(t, db.ProcessMessage(start))
	require.NotNil(t, db.Classify(id).Possession)
	require.NotNil(t, db.Classify(imp).Possession)
	require.Nil(t, db.Classify(other).Possession)
	require.False(t, db.Classify(id).Relation.HasOwner())
	require.NoError(t, db.ProcessMessage(&messages.Slain{MessageBase: start.MessageBase, Victim: id}))
	require.Nil(t, db.Classify(id).Possession)
}

func TestZulGurubEnslaveFactoryScope(t *testing.T) {
	t.Parallel()
	octo := database.WoWFlavor{database.FlavorVanilla, database.FlavorOctoWoW, database.FlavorNightmareOfUrsol}
	voidwalker := creatureGUID(15146, 1)
	for _, tc := range []struct {
		factory *CommonFactory
		flavor  database.WoWFlavor
		id      guid.GUID
		wrapped bool
	}{
		{ZulGurubFactory, octo, voidwalker, true},
		{ZulGurubFactory, database.WoWFlavor{database.FlavorVanillaPlus}, voidwalker, false},
		{ZulGurubFactory, octo, creatureGUID(15111, 1), true},
		{ZulGurubFactory, octo, creatureGUID(14668, 1), false},
		{MoltenCoreFactory, octo, creatureGUID(15111, 1), false},
		{ZulGurubFactory, database.WoWFlavor{database.FlavorVanillaPlus}, creatureGUID(15111, 1), false},
		{MoltenCoreFactory, octo, voidwalker, false},
		{ZulGurubFactory, octo, guid.GUID(0xF150003B2A000001), false},
	} {
		ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: tc.flavor, Format: database.LogFormat112aCcAddon})
		h := tc.factory.NewHookable(ctx, slog.Default(), unitdb.New(tc.flavor), zone.Zone{}, tc.flavor)
		char, _ := h.Characters.Add(tc.id, time.Unix(1, 0))
		if tc.wrapped {
			require.IsType(t, &characters.IgnoreWhilePossessed{}, char)
		} else {
			require.IsType(t, &characters.Common{}, char, "%s %v %s", tc.factory.Name, tc.flavor, tc.id)
		}
	}
}
