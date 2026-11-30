package wowdata

import (
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"

	"github.com/Emyrk/chronicle/database/gamedb/talents"
)

var talentCurveTables = []string{"TraitDefinitionEffectPoints", "Curve", "CurvePoint"}

type talentRankEffectPoint = talents.RankEffectPoint
type traitDefinitionEffectPointsRow struct {
	ID, TraitDefinitionID, EffectIndex, OperationType, CurveID int32
}
type curveRow struct{ ID, Type, Flags int32 }
type curvePointRow struct {
	ID, CurveID, OrderIndex int32
	Pos                     []float64
}
type talentRankCurves struct {
	definitions map[int32][]traitDefinitionEffectPointsRow
	curves      map[int32]curveRow
	points      map[int32][]curvePointRow
	effects     map[int32]map[int32]float64
}

// Only snapshots predating rank-curve extraction may omit all three tables.
// Partial snapshots are errors, never an invitation to infer rank scaling.
func readTalentRankCurves(dir string, effects []SpellEffect) (*talentRankCurves, error) {
	present := 0
	for _, table := range talentCurveTables {
		_, err := os.Stat(filepath.Join(dir, "tables", table+".jsonl"))
		if err == nil {
			present++
		} else if !os.IsNotExist(err) {
			return nil, err
		}
	}
	if present == 0 {
		return nil, nil
	}
	if present != len(talentCurveTables) {
		return nil, fmt.Errorf("incomplete talent curve tables: need %v", talentCurveTables)
	}
	definitions, err := readRows[traitDefinitionEffectPointsRow](dir, talentCurveTables[0])
	if err != nil {
		return nil, err
	}
	curves, err := readRows[curveRow](dir, "Curve")
	if err != nil {
		return nil, err
	}
	points, err := readRows[curvePointRow](dir, "CurvePoint")
	if err != nil {
		return nil, err
	}
	c := &talentRankCurves{
		definitions: map[int32][]traitDefinitionEffectPointsRow{}, curves: map[int32]curveRow{},
		points: map[int32][]curvePointRow{}, effects: map[int32]map[int32]float64{},
	}
	for _, row := range definitions {
		c.definitions[row.TraitDefinitionID] = append(c.definitions[row.TraitDefinitionID], row)
	}
	for id := range c.definitions {
		sort.Slice(c.definitions[id], func(i, j int) bool { return c.definitions[id][i].EffectIndex < c.definitions[id][j].EffectIndex })
	}
	for _, row := range curves {
		c.curves[row.ID] = row
	}
	for _, row := range points {
		c.points[row.CurveID] = append(c.points[row.CurveID], row)
	}
	for id := range c.points {
		sort.Slice(c.points[id], func(i, j int) bool { return c.points[id][i].OrderIndex < c.points[id][j].OrderIndex })
	}
	for _, row := range effects {
		if row.DifficultyID != 0 {
			continue
		}
		if c.effects[row.SpellID] == nil {
			c.effects[row.SpellID] = map[int32]float64{}
		}
		if _, ok := c.effects[row.SpellID][row.EffectIndex]; ok {
			return nil, fmt.Errorf("duplicate default spell effect %d/%d", row.SpellID, row.EffectIndex)
		}
		c.effects[row.SpellID][row.EffectIndex] = float64(row.EffectBasePointsF)
	}
	return c, nil
}

func (c *talentRankCurves) evaluate(def traitDefinitionRow, maxRank int32) ([][]talentRankEffectPoint, error) {
	if c == nil {
		return nil, nil
	}
	ranks := make([][]talentRankEffectPoint, maxRank)
	for rank := range ranks {
		// Empty arrays are intentional: they disable old whole-spell rank guessing.
		ranks[rank] = []talentRankEffectPoint{}
		seen := map[int32]bool{}
		for _, row := range c.definitions[def.ID] {
			if row.OperationType == -1 { // None
				continue
			}
			if row.OperationType != 0 && row.OperationType != 1 {
				return nil, fmt.Errorf("trait definition %d: unsupported operation %d", def.ID, row.OperationType)
			}
			if seen[row.EffectIndex] {
				return nil, fmt.Errorf("trait definition %d: duplicate effect index %d", def.ID, row.EffectIndex)
			}
			seen[row.EffectIndex] = true
			if row.EffectIndex < 0 {
				return nil, fmt.Errorf("trait definition %d: invalid effect index %d", def.ID, row.EffectIndex)
			}
			value, err := c.value(row.CurveID, float64(rank+1))
			if err != nil {
				return nil, fmt.Errorf("trait definition %d effect %d rank %d: %w", def.ID, row.EffectIndex, rank+1, err)
			}
			// Set is absolute, including overrides for absent source effects (e.g.
			// Forever definition 135464, spell 23584, effect 2). Only Multiply
			// needs source DB2 base points, with no legacy +1 adjustment.
			if row.OperationType == 1 {
				base, ok := c.effects[def.SpellID][row.EffectIndex]
				if !ok {
					return nil, fmt.Errorf("trait definition %d: missing source spell %d effect %d", def.ID, def.SpellID, row.EffectIndex)
				}
				value *= base
			}
			if math.IsNaN(value) || math.IsInf(value, 0) {
				return nil, fmt.Errorf("trait definition %d: non-finite effect value", def.ID)
			}
			ranks[rank] = append(ranks[rank], talentRankEffectPoint{EffectIndex: row.EffectIndex, Value: value})
		}
	}
	return ranks, nil
}

func (c *talentRankCurves) value(id int32, x float64) (float64, error) {
	curve, ok := c.curves[id]
	if !ok {
		return 0, fmt.Errorf("missing curve %d", id)
	}
	points := c.points[id]
	if len(points) == 0 {
		return 0, fmt.Errorf("curve %d has no points", id)
	}
	if curve.Flags != 0 {
		return 0, fmt.Errorf("curve %d: unsupported flags %d", id, curve.Flags)
	}
	for i, p := range points {
		if len(p.Pos) != 2 || math.IsNaN(p.Pos[0]) || math.IsNaN(p.Pos[1]) || math.IsInf(p.Pos[0], 0) || math.IsInf(p.Pos[1], 0) {
			return 0, fmt.Errorf("curve %d: invalid point %d", id, p.ID)
		}
		if i > 0 && (p.Pos[0] <= points[i-1].Pos[0] || p.OrderIndex == points[i-1].OrderIndex) {
			return 0, fmt.Errorf("curve %d: unordered or duplicate points", id)
		}
	}
	// Exact knots require no interpolation, even for otherwise unsupported types.
	for _, p := range points {
		if x == p.Pos[0] {
			return p.Pos[1], nil
		}
	}
	if curve.Type != 0 {
		return 0, fmt.Errorf("curve %d: unsupported interpolation type %d", id, curve.Type)
	}
	// Linear curves clamp at endpoints. OrderIndex orders points; Pos[0] is rank.
	if x <= points[0].Pos[0] {
		return points[0].Pos[1], nil
	}
	for i := 1; i < len(points); i++ {
		a, b := points[i-1].Pos, points[i].Pos
		if x < b[0] {
			return a[1] + (b[1]-a[1])*(x-a[0])/(b[0]-a[0]), nil
		}
	}
	return points[len(points)-1].Pos[1], nil
}
