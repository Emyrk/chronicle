package chronicle

import (
	"slices"
	"strings"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/combatlog/parser/common/instances"
	"github.com/Emyrk/chronicle/combatlog/parser/guid"
)

// buildTalentCoverage measures finalized fight snapshots after parser repairs.
// It never substitutes the player's latest armory build for a missing snapshot.
func buildTalentCoverage(finalized *instances.FinalizedInstance) *chroniclesdk.TalentCoverageReport {
	if finalized.Rankings == nil || finalized.Rankings.DPS == nil {
		return nil
	}
	report := &chroniclesdk.TalentCoverageReport{}
	affected := make(map[guid.GUID]struct{})
	for _, enc := range finalized.Encounters {
		result := finalized.Rankings.DPS[enc.Combat.EncounterID]
		if result == nil {
			continue
		}
		// Map iteration is sorted below to make diagnostic output reproducible.
		var issues []chroniclesdk.TalentCoverageIssue
		for id, stats := range result.Units {
			if stats == nil || !stats.IsPlayer {
				continue
			}
			report.PlayerFights++
			issue := chroniclesdk.TalentCoverageIssue{EncounterID: enc.Combat.EncounterID, EncounterName: enc.Name, PlayerGUID: id}
			var level int32
			if finalized.Guilds != nil {
				if player, ok := finalized.Guilds.Players[id]; ok {
					issue.PlayerName = player.Name
					if player.Level != nil {
						level = *player.Level
					}
				}
			}
			if stats.Talents == nil {
				report.MissingSnapshots++
				issue.Status = "missing_snapshot"
			} else {
				if level <= 0 {
					report.UnknownLevelBuilds++
					continue
				}
				expected := max(0, int(level)-9)
				recorded := 0
				for _, points := range stats.Talents.Summary {
					recorded += int(points)
				}
				missing := expected - recorded
				if missing <= 0 {
					continue
				}
				report.IncompleteBuilds++
				issue.Status = "incomplete_build"
				issue.RecordedPoints = &recorded
				issue.ExpectedPoints = &expected
				issue.MissingPoints = &missing
			}
			issues = append(issues, issue)
			affected[id] = struct{}{}
		}
		slices.SortFunc(issues, func(a, b chroniclesdk.TalentCoverageIssue) int {
			return strings.Compare(a.PlayerGUID.String(), b.PlayerGUID.String())
		})
		report.Issues = append(report.Issues, issues...)
	}
	report.AffectedPlayers = len(affected)
	if report.PlayerFights > 0 {
		report.MissingSnapshotPercent = 100 * float64(report.MissingSnapshots) / float64(report.PlayerFights)
		report.IncompleteBuildPercent = 100 * float64(report.IncompleteBuilds) / float64(report.PlayerFights)
	}
	return report
}
