package chronicle

import (
	"testing"

	"github.com/Emyrk/chronicle/combatlog/parser/common/armory"
	"github.com/Emyrk/chronicle/combatlog/parser/common/encounter"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances/rankings"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
	"github.com/Emyrk/chronicle/combatlog/parser/types/combatant"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestTalentCoverage(t *testing.T) {
	t.Parallel()
	level := int32(60)
	lowLevel := int32(9)
	first, second := uuid.New(), uuid.New()
	full := &combatant.Talents{Summary: [3]uint8{0, 0, 51}}
	short := &combatant.Talents{Summary: [3]uint8{20, 20, 10}}
	finalized := &instances.FinalizedInstance{
		Encounters: []encounter.Encounter{
			{Name: "Boss wipe", Boss: true, KillType: encounter.KillTypeWipe, Combat: encounter.Fight{EncounterID: first}},
			{Name: "Trash", Combat: encounter.Fight{EncounterID: second}},
		},
		Guilds: &armory.Tracker{Players: map[guid.GUID]combatant.Combatant{
			1: {Name: "Missing", Level: &level, Talents: full},
			2: {Name: "Short", Level: &level},
			3: {Name: "Full", Level: &level},
			4: {Name: "Unknown level"},
			5: {Name: "Low level", Level: &lowLevel},
		}},
		Rankings: &rankings.RankingsResult{DPS: map[uuid.UUID]*rankings.DPSResult{
			first: {Units: map[guid.GUID]*rankings.UnitCombatStats{
				1: {IsPlayer: true},
				2: {IsPlayer: true, Talents: short},
				3: {IsPlayer: true, Talents: full},
				4: {IsPlayer: true, Talents: short},
				5: {IsPlayer: true, Talents: &combatant.Talents{}},
				6: {IsPlayer: false},
			}},
			second: {Units: map[guid.GUID]*rankings.UnitCombatStats{1: {IsPlayer: true}}},
		}},
	}
	report := buildTalentCoverage(finalized)
	require.Equal(t, 6, report.PlayerFights)
	require.Equal(t, 2, report.MissingSnapshots)
	require.Equal(t, 1, report.IncompleteBuilds)
	require.Equal(t, 1, report.UnknownLevelBuilds)
	require.Equal(t, 2, report.AffectedPlayers)
	require.InDelta(t, 100.0/3, report.MissingSnapshotPercent, 0.0001)
	require.InDelta(t, 100.0/6, report.IncompleteBuildPercent, 0.0001)
	require.Len(t, report.Issues, 3)
	require.Equal(t, guid.GUID(1), report.Issues[0].PlayerGUID)
	require.Equal(t, "missing_snapshot", report.Issues[0].Status)
	require.Nil(t, report.Issues[0].RecordedPoints)
	require.Equal(t, "incomplete_build", report.Issues[1].Status)
	require.Equal(t, 50, *report.Issues[1].RecordedPoints)
	require.Equal(t, 51, *report.Issues[1].ExpectedPoints)
	require.Equal(t, 1, *report.Issues[1].MissingPoints)
	require.Equal(t, second, report.Issues[2].EncounterID)
	require.Equal(t, report, buildTalentCoverage(finalized))
}

func TestTalentCoverageUnavailableAndEmpty(t *testing.T) {
	t.Parallel()
	require.Nil(t, buildTalentCoverage(&instances.FinalizedInstance{}))
	require.Nil(t, buildTalentCoverage(&instances.FinalizedInstance{Rankings: &rankings.RankingsResult{}}))
	report := buildTalentCoverage(&instances.FinalizedInstance{Rankings: &rankings.RankingsResult{DPS: map[uuid.UUID]*rankings.DPSResult{}}})
	require.NotNil(t, report)
	require.Zero(t, report.PlayerFights)
	require.Zero(t, report.MissingSnapshotPercent)
	require.Zero(t, report.IncompleteBuildPercent)
}
