package wowdata

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"

	"github.com/Emyrk/chronicle/database/gamedb/talents"
	"github.com/stretchr/testify/require"
)

func TestForeverTalentRankEffectPoints(t *testing.T) {
	t.Parallel()
	dir := newSnapshotFixture(t)
	// Source: wago.tools DB2 CSV build 1.60.1.70205. Thundering Strikes
	// definition 134214 uses curve 85275. Heart of the Wild definition 134400
	// uses curves 85337, 112809, 112808 for effects 0, 1, 2 respectively.
	writeRows(t, dir, "TraitTree", map[string]any{"ID": 1}, map[string]any{"ID": 2})
	writeRows(t, dir, "SkillLineXTraitTree", map[string]any{"SkillLineID": 373, "TraitTreeID": 1}, map[string]any{"SkillLineID": 574, "TraitTreeID": 2})
	writeRows(t, dir, "TraitNode", map[string]any{"ID": 10, "TraitTreeID": 1}, map[string]any{"ID": 20, "TraitTreeID": 2}, map[string]any{"ID": 30, "TraitTreeID": 1, "PosX": 1})
	writeRows(t, dir, "TraitNodeEntry", map[string]any{"ID": 11, "TraitDefinitionID": 134214, "MaxRanks": 5}, map[string]any{"ID": 21, "TraitDefinitionID": 134400, "MaxRanks": 5}, map[string]any{"ID": 31, "TraitDefinitionID": 999, "MaxRanks": 2})
	writeRows(t, dir, "TraitDefinition", map[string]any{"ID": 134214, "SpellID": 16255}, map[string]any{"ID": 134400, "SpellID": 17003}, map[string]any{"ID": 999, "SpellID": 999})
	writeRows(t, dir, "TraitNodeXTraitNodeEntry", map[string]any{"TraitNodeID": 10, "TraitNodeEntryID": 11}, map[string]any{"TraitNodeID": 20, "TraitNodeEntryID": 21}, map[string]any{"TraitNodeID": 30, "TraitNodeEntryID": 31})
	writeRows(t, dir, "TraitNodeGroup", map[string]any{"ID": 100, "TraitTreeID": 1}, map[string]any{"ID": 200, "TraitTreeID": 2})
	writeRows(t, dir, "TraitNodeGroupXTraitNode", map[string]any{"TraitNodeGroupID": 100, "TraitNodeID": 10}, map[string]any{"TraitNodeGroupID": 200, "TraitNodeID": 20}, map[string]any{"TraitNodeGroupID": 100, "TraitNodeID": 30})
	writeRows(t, dir, "TraitNodeGroupDisplayInfo", map[string]any{"ID": 1, "TraitNodeGroupID": 100, "TraitTreeID": 1, "SkillLineID": 373}, map[string]any{"ID": 2, "TraitNodeGroupID": 200, "TraitTreeID": 2, "SkillLineID": 574})
	writeRows(t, dir, "SkillLine", map[string]any{"ID": 373, "DisplayName_lang": "Enhancement"}, map[string]any{"ID": 574, "DisplayName_lang": "Feral Combat"})
	writeRows(t, dir, "TraitDefinitionEffectPoints",
		map[string]any{"ID": 1, "TraitDefinitionID": 134214, "EffectIndex": 0, "OperationType": 0, "CurveID": 85275},
		map[string]any{"ID": 2, "TraitDefinitionID": 134400, "EffectIndex": 0, "OperationType": 0, "CurveID": 85337},
		map[string]any{"ID": 3, "TraitDefinitionID": 134400, "EffectIndex": 1, "OperationType": 0, "CurveID": 112809},
		map[string]any{"ID": 4, "TraitDefinitionID": 134400, "EffectIndex": 2, "OperationType": 0, "CurveID": 112808})
	var curves, points []map[string]any
	for i, id := range []int{85275, 85337, 112809, 112808} {
		curves = append(curves, map[string]any{"ID": id, "Type": 0, "Flags": 0})
		for rank := 1; rank <= 5; rank++ {
			points = append(points, map[string]any{"ID": i*5 + rank, "CurveID": id, "OrderIndex": rank - 1, "Pos": []int{rank, rank * []int{1, 2, 4, 2}[i]}})
		}
	}
	writeRows(t, dir, "Curve", curves...)
	writeRows(t, dir, "CurvePoint", points...)
	// Deliberately different source values establish Set (not Multiply or max-rank
	// division). Unlisted effect 3 and level coefficients must stay untouched.
	writeRows(t, dir, "SpellEffect",
		map[string]any{"ID": 1, "SpellID": 16255, "EffectIndex": 0, "EffectBasePointsF": 5},
		map[string]any{"ID": 2, "SpellID": 17003, "EffectIndex": 0, "EffectBasePointsF": 10},
		map[string]any{"ID": 3, "SpellID": 17003, "EffectIndex": 1, "EffectBasePointsF": 20},
		map[string]any{"ID": 4, "SpellID": 17003, "EffectIndex": 2, "EffectBasePointsF": 10},
		map[string]any{"ID": 5, "SpellID": 17003, "EffectIndex": 3, "EffectBasePointsF": 17.5, "EffectRealPointsPerLevel": 0.25})
	got, err := Convert(dir, "", "")
	require.NoError(t, err)
	var trees talents.TalentTreeData
	require.NoError(t, json.Unmarshal(got.TalentTrees, &trees))
	shaman := trees.Classes[7].Tabs[0].Talents[0]
	druid := trees.Classes[11].Tabs[0].Talents[0]
	for rank := 1; rank <= 5; rank++ {
		require.Equal(t, []talents.RankEffectPoint{{EffectIndex: 0, Value: float64(rank)}}, shaman.RankEffectPoints[rank-1])
		require.Equal(t, []talents.RankEffectPoint{{EffectIndex: 0, Value: float64(2 * rank)}, {EffectIndex: 1, Value: float64(4 * rank)}, {EffectIndex: 2, Value: float64(2 * rank)}}, druid.RankEffectPoints[rank-1])
	}
	require.Equal(t, [][]talents.RankEffectPoint{{}, {}}, trees.Classes[7].Tabs[0].Talents[1].RankEffectPoints)
	require.Equal(t, float32(17.5), got.SpellEffects[4].EffectBasePointsF)
	require.Equal(t, float32(0.25), got.SpellEffects[4].EffectRealPointsPerLevel)
	// Metadata survives the shared database talent types' JSON round-trip.
	roundTrip, err := json.Marshal(trees)
	require.NoError(t, err)
	require.JSONEq(t, string(got.TalentTrees), string(roundTrip))
}

// Definition 135464 references an absent source effect 2 in Forever data.
// Its Set curve is still an absolute override and must survive import.
func TestTalentCurveSetWithoutSourceEffect(t *testing.T) {
	t.Parallel()
	dir := newSnapshotFixture(t)
	writeRows(t, dir, "TraitDefinitionEffectPoints",
		map[string]any{"ID": 23582, "TraitDefinitionID": 135464, "EffectIndex": 0, "OperationType": 0, "CurveID": 83296},
		map[string]any{"ID": 25094, "TraitDefinitionID": 135464, "EffectIndex": 1, "OperationType": 0, "CurveID": 112760},
		map[string]any{"ID": 25099, "TraitDefinitionID": 135464, "EffectIndex": 2, "OperationType": 0, "CurveID": 112760})
	writeRows(t, dir, "Curve", map[string]any{"ID": 83296}, map[string]any{"ID": 112760})
	var points []map[string]any
	for rank := 1; rank <= 5; rank++ {
		points = append(points,
			map[string]any{"ID": rank, "CurveID": 83296, "OrderIndex": rank - 1, "Pos": []int{rank, 5 * rank}},
			map[string]any{"ID": rank + 5, "CurveID": 112760, "OrderIndex": rank - 1, "Pos": []int{rank, 2 * rank}})
	}
	writeRows(t, dir, "CurvePoint", points...)
	curves, err := readTalentRankCurves(dir, []SpellEffect{
		{SpellID: 23584, EffectIndex: 0, EffectBasePointsF: 5},
		{SpellID: 23584, EffectIndex: 1, EffectBasePointsF: 2},
	})
	require.NoError(t, err)
	ranks, err := curves.evaluate(traitDefinitionRow{ID: 135464, SpellID: 23584}, 5)
	require.NoError(t, err)
	for rank := 1; rank <= 5; rank++ {
		require.Equal(t, []talentRankEffectPoint{
			{EffectIndex: 0, Value: float64(5 * rank)},
			{EffectIndex: 1, Value: float64(2 * rank)},
			{EffectIndex: 2, Value: float64(2 * rank)},
		}, ranks[rank-1])
	}
}

func TestTalentCurveEvaluation(t *testing.T) {
	t.Parallel()
	c := &talentRankCurves{
		curves:      map[int32]curveRow{1: {ID: 1}},
		points:      map[int32][]curvePointRow{1: {{ID: 1, OrderIndex: 0, Pos: []float64{1, 1.25}}, {ID: 2, OrderIndex: 1, Pos: []float64{3, 2.75}}}},
		definitions: map[int32][]traitDefinitionEffectPointsRow{1: {{EffectIndex: 4, OperationType: 1, CurveID: 1}}},
		effects:     map[int32]map[int32]float64{7: {4: 2.5}},
	}
	ranks, err := c.evaluate(traitDefinitionRow{ID: 1, SpellID: 7}, 4)
	require.NoError(t, err)
	for i, want := range []float64{3.125, 5, 6.875, 6.875} {
		require.Equal(t, want, ranks[i][0].Value)
	}
	value, err := c.value(1, 0)
	require.NoError(t, err)
	require.Equal(t, 1.25, value)
	c.curves[1] = curveRow{ID: 1, Type: 2}
	_, err = c.value(1, 2)
	require.ErrorContains(t, err, "unsupported interpolation")
	value, err = c.value(1, 3)
	require.NoError(t, err)
	require.Equal(t, 2.75, value)
	c.curves[1] = curveRow{ID: 1, Flags: 1}
	_, err = c.value(1, 1)
	require.ErrorContains(t, err, "unsupported flags")
	c.curves[1] = curveRow{ID: 1}
	c.points[1][1].Pos[0] = 1
	_, err = c.value(1, 1)
	require.ErrorContains(t, err, "duplicate points")
	c.points[1][1].Pos[0] = 3
	_, err = c.value(2, 1)
	require.ErrorContains(t, err, "missing curve")
	c.definitions[1][0].OperationType = 2
	_, err = c.evaluate(traitDefinitionRow{ID: 1, SpellID: 7}, 1)
	require.ErrorContains(t, err, "unsupported operation")
	c.definitions[1][0].OperationType = 1
	_, err = c.evaluate(traitDefinitionRow{ID: 1, SpellID: 8}, 1)
	require.ErrorContains(t, err, "missing source spell")
	c.definitions[1][0].OperationType = 0
	ranks, err = c.evaluate(traitDefinitionRow{ID: 1, SpellID: 8}, 1)
	require.NoError(t, err)
	require.Equal(t, [][]talentRankEffectPoint{{{EffectIndex: 4, Value: 1.25}}}, ranks)
	c.definitions[1][0].EffectIndex = -1
	_, err = c.evaluate(traitDefinitionRow{ID: 1, SpellID: 8}, 1)
	require.ErrorContains(t, err, "invalid effect index")
	c.definitions[1][0].OperationType = -1
	ranks, err = c.evaluate(traitDefinitionRow{ID: 1, SpellID: 8}, 1)
	require.NoError(t, err)
	require.Equal(t, [][]talentRankEffectPoint{{}}, ranks)
}

func TestTalentCurveInvalidSourceData(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name    string
		points  []curvePointRow
		message string
	}{
		{"missing points", nil, "has no points"},
		{"missing position", []curvePointRow{{}}, "invalid point"},
		{"nonfinite position", []curvePointRow{{Pos: []float64{1, math.Inf(1)}}}, "invalid point"},
		{"unordered positions", []curvePointRow{{Pos: []float64{2, 2}}, {OrderIndex: 1, Pos: []float64{1, 1}}}, "unordered or duplicate"},
		{"duplicate order", []curvePointRow{{Pos: []float64{1, 1}}, {Pos: []float64{2, 2}}}, "unordered or duplicate"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			c := &talentRankCurves{curves: map[int32]curveRow{1: {ID: 1}}, points: map[int32][]curvePointRow{1: tc.points}}
			_, err := c.value(1, 1)
			require.ErrorContains(t, err, tc.message)
		})
	}
	dir := newSnapshotFixture(t)
	for _, table := range talentCurveTables {
		writeRows(t, dir, table)
	}
	_, err := readTalentRankCurves(dir, []SpellEffect{{SpellID: 1}, {SpellID: 1}})
	require.ErrorContains(t, err, "duplicate default spell effect")
	c := &talentRankCurves{
		definitions: map[int32][]traitDefinitionEffectPointsRow{1: {{CurveID: 1}, {CurveID: 1}}},
		curves:      map[int32]curveRow{1: {ID: 1}},
		points:      map[int32][]curvePointRow{1: {{Pos: []float64{1, 2}}}},
		effects:     map[int32]map[int32]float64{1: {0: 3}},
	}
	_, err = c.evaluate(traitDefinitionRow{ID: 1, SpellID: 1}, 1)
	require.ErrorContains(t, err, "duplicate effect index")
}

func TestLegacyTalentRankEffectPoints(t *testing.T) {
	t.Parallel()
	c := &talentRankCurves{
		definitions: map[int32][]traitDefinitionEffectPointsRow{1: {{EffectIndex: 0, CurveID: 1}}},
		curves:      map[int32]curveRow{1: {ID: 1}},
		points:      map[int32][]curvePointRow{1: {{Pos: []float64{1, 2}}}},
		effects:     map[int32]map[int32]float64{7: {0: 5}},
	}
	legacy, err := convertLegacyTalentTree(1187, "Professions", 0,
		[]traitNodeRow{{ID: 1, TraitTreeID: 1187}},
		map[int32][]traitNodeXEntryRow{1: {{TraitNodeEntryID: 1}}},
		map[int32]traitNodeEntryRow{1: {ID: 1, TraitDefinitionID: 1, MaxRanks: 2}},
		map[int32]traitDefinitionRow{1: {ID: 1, SpellID: 7}},
		nil, map[int32]string{7: "Test"}, nil, nil, c)
	require.NoError(t, err)
	encoded, err := json.Marshal(legacy)
	require.NoError(t, err)
	var decoded talents.LegacyTalentTreeData
	require.NoError(t, json.Unmarshal(encoded, &decoded))
	require.Equal(t, [][]talents.RankEffectPoint{{{EffectIndex: 0, Value: 2}}, {{EffectIndex: 0, Value: 2}}}, decoded.Talents[0].RankEffectPoints)
}

func TestTalentCurveSnapshotCompatibility(t *testing.T) {
	t.Parallel()
	dir := newSnapshotFixture(t)
	got, err := Convert(dir, "", "")
	require.NoError(t, err)
	require.NotContains(t, string(got.TalentTrees), "rankEffectPoints")
	var old talents.TalentEntry
	require.NoError(t, json.Unmarshal([]byte(`{"spellRanks":[100,101,102]}`), &old))
	require.Nil(t, old.RankEffectPoints)
	encoded, err := json.Marshal(old)
	require.NoError(t, err)
	require.NotContains(t, string(encoded), "rankEffectPoints")
	require.Equal(t, []int32{100, 101, 102}, old.SpellRanks)
	manifest, err := readManifest(dir)
	require.NoError(t, err)
	manifest.TalentRankCurves = true
	encoded, err = json.Marshal(manifest)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(dir, "manifest.json"), encoded, 0o600))
	_, err = Convert(dir, "", "")
	require.ErrorContains(t, err, "missing required talent curve table")
	writeRows(t, dir, "Curve")
	_, err = readTalentRankCurves(dir, nil)
	require.ErrorContains(t, err, "incomplete talent curve tables")
	for _, table := range talentCurveTables {
		require.NotZero(t, wowdataTableHashes[table])
	}
}
