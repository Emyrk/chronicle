package instances

import (
	"log/slog"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/messages"
	"github.com/Emyrk/chronicle/combatlog/parser/common/parsectx"
	"github.com/Emyrk/chronicle/combatlog/parser/common/unitdb"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/zone"
	"github.com/Emyrk/chronicle/database"
)

func dungeonFight(t *testing.T, f *instances.CommonFactory, events ...messages.Message) []encounter.Encounter {
	t.Helper()
	flavor := database.WoWFlavor{database.FlavorWrath, database.FlavorChromieCraft}
	ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: flavor, Format: database.LogFormat335aCcAddon})
	h := f.NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{Name: f.Name, MapID: f.MapIDs[0]}, flavor)
	for _, m := range events {
		require.NoError(t, h.Process(m))
	}
	result, err := h.Finalize(ctx)
	require.NoError(t, err)
	return result.Encounters
}

func dungeonAt(ms int) messages.MessageBase { return messages.Base(time.UnixMilli(int64(ms)).UTC()) }
func dungeonHit(ms int, entry uint32) messages.Message {
	player := guid.GUID(1)
	return &messages.Damage{MessageBase: dungeonAt(ms), Caster: &player, Target: creatureGUID(entry), Amount: 1}
}
func dungeonDeath(ms int, entry uint32) messages.Message {
	player := guid.GUID(1)
	return &messages.Slain{MessageBase: dungeonAt(ms), Victim: creatureGUID(entry), Killer: &player}
}

func TestDungeonDespawnAfterKill(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		f         *instances.CommonFactory
		boss, add uint32
	}{
		{GundrakFactory, 29307, 29830}, {HallsOfStoneFactory, 27978, 27979}, {HallsOfStoneFactory, 27978, 27980},
	} {
		t.Run(tc.f.Name+creatureGUID(tc.add).String(), func(t *testing.T) {
			events := []messages.Message{dungeonHit(0, tc.add), dungeonHit(1000, tc.boss), dungeonDeath(44879, tc.boss)}
			if tc.boss == 27978 {
				events = []messages.Message{dungeonHit(0, tc.boss), dungeonHit(44500, tc.add), dungeonDeath(44879, tc.boss)}
			}
			fights := dungeonFight(t, tc.f, events...)
			require.Len(t, fights, 1)
			require.Equal(t, encounter.KillTypeClean, fights[0].KillType)
			require.Empty(t, fights[0].Remaining)
			fights = dungeonFight(t, tc.f, append(events, dungeonHit(46000, tc.add))...)
			require.Len(t, fights, 1)
			require.Equal(t, encounter.KillTypePartial, fights[0].KillType)
			require.Equal(t, []guid.GUID{creatureGUID(tc.add)}, fights[0].Remaining)
			boss := creatureGUID(tc.boss)
			fights = dungeonFight(t, tc.f, append(events[:2:2], &messages.Slain{MessageBase: dungeonAt(44879), Victim: guid.GUID(1), Killer: &boss})...)
			require.Len(t, fights, 1)
			require.Equal(t, encounter.KillTypeWipe, fights[0].KillType)
		})
	}
}

func TestTribunal(t *testing.T) {
	t.Parallel()
	brann := creatureGUID(28070)
	intro := &messages.Damage{MessageBase: dungeonAt(0), Caster: &brann, Target: creatureGUID(27972), Amount: 1}
	events := []messages.Message{
		intro, dungeonDeath(1000, 27972),
		dungeonHit(90000, 27983), dungeonDeath(95000, 27983),
		dungeonHit(115000, 27984), dungeonDeath(120000, 27984),
		dungeonHit(145000, 27985), dungeonDeath(150000, 27985),
	}
	stealth := &messages.SpellGo{MessageBase: dungeonAt(167000), Caster: brann, SpellID: 58506}
	fights := dungeonFight(t, HallsOfStoneFactory, append(events, stealth)...)
	require.Len(t, fights, 2)
	require.False(t, fights[0].Boss)
	require.True(t, fights[1].Boss)
	require.Equal(t, "Tribunal of Ages", fights[1].Name)
	require.Equal(t, encounter.KillTypeClean, fights[1].KillType)
	fights = dungeonFight(t, HallsOfStoneFactory, events...)
	require.Len(t, fights, 2)
	require.Equal(t, encounter.KillTypeReset, fights[1].KillType)
	// A dead Brann cannot complete the event, even with a later Stealth.
	fights = dungeonFight(t, HallsOfStoneFactory, append(events, dungeonDeath(155000, 28070), stealth)...)
	require.Len(t, fights, 2)
	require.Equal(t, encounter.KillTypeReset, fights[1].KillType)
}

func TestUromMenagerie(t *testing.T) {
	t.Parallel()
	urom := creatureGUID(27655)
	events := []messages.Message{
		dungeonHit(0, 27655),
		&messages.SpellStart{MessageBase: dungeonAt(1), Caster: urom, SpellID: 50476},
		&messages.SpellStart{MessageBase: dungeonAt(50750), Caster: urom, SpellID: 50495},
		messages.TimedOut(time.Unix(115, 0)),
		&messages.SpellStart{MessageBase: dungeonAt(122236), Caster: urom, SpellID: 50496},
		dungeonHit(160000, 27655), dungeonDeath(180000, 27655),
	}
	fights := dungeonFight(t, OculusFactory, events...)
	require.Len(t, fights, 1)
	require.Equal(t, encounter.KillTypeClean, fights[0].KillType)
	fights = dungeonFight(t, OculusFactory, dungeonHit(0, 27655), messages.TimedOut(time.Unix(61, 0)), dungeonHit(75000, 27655), dungeonDeath(80000, 27655))
	require.Len(t, fights, 2)
	require.Equal(t, encounter.KillTypeReset, fights[0].KillType)
	// A missing third platform must still time out.
	fights = dungeonFight(t, OculusFactory, events[:3]...)
	require.Len(t, fights, 1)
	require.Equal(t, encounter.KillTypeReset, fights[0].KillType)
}

func TestOculusReentry(t *testing.T) {
	t.Parallel()
	flavor := database.WoWFlavor{database.FlavorWrath, database.FlavorChromieCraft}
	ctx := parsectx.With(t.Context(), parsectx.Context{Flavor: flavor, Format: database.LogFormat335aCcAddon})
	h := OculusFactory.NewHookable(ctx, slog.Default(), unitdb.New(flavor), zone.Zone{MapID: 578}, flavor)
	require.NoError(t, h.Process(dungeonHit(0, 27654)))
	require.False(t, h.ShouldStartNewRun(time.Unix(300, 0)))
	require.True(t, h.ShouldStartNewRun(time.Unix(86400, 0)))
}
