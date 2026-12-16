// Package spellrank validates explicit client rank edges. It never infers ranks
// from spell names or talent-point positions.
package spellrank

import (
	"fmt"
	"sort"
)

type Link struct {
	Previous int32 `json:"previous"`
	Next     int32 `json:"next"`
}
type Row struct{ Spell, Previous, First, Rank int32 }

// Chains rejects ambiguous branches, merges and cycles before any mutation.
func Chains(links []Link) ([]Row, error) {
	next, prev := map[int32]int32{}, map[int32]int32{}
	for _, e := range links {
		if e.Previous <= 0 || e.Next <= 0 || e.Previous == e.Next {
			return nil, fmt.Errorf("invalid rank link %v", e)
		}
		if n := next[e.Previous]; n != 0 && n != e.Next {
			return nil, fmt.Errorf("branch at spell %d: successors %d and %d", e.Previous, n, e.Next)
		}
		if p := prev[e.Next]; p != 0 && p != e.Previous {
			return nil, fmt.Errorf("merge at spell %d: predecessors %d and %d", e.Next, p, e.Previous)
		}
		next[e.Previous], prev[e.Next] = e.Next, e.Previous
	}
	roots := []int32{}
	for id := range next {
		if prev[id] == 0 {
			roots = append(roots, id)
		}
	}
	sort.Slice(roots, func(i, j int) bool { return roots[i] < roots[j] })
	rows := []Row{}
	visited := 0
	for _, root := range roots {
		var previous int32
		for id, rank := root, int32(1); id != 0; id, rank = next[id], rank+1 {
			rows = append(rows, Row{id, previous, root, rank})
			previous = id
			if next[id] != 0 {
				visited++
			}
		}
	}
	if visited != len(next) {
		return nil, fmt.Errorf("cycle in client rank links")
	}
	return rows, nil
}
