import type { InstanceRankingRecord } from "@/api/typesGenerated";

export type CombinedRankingRecord = InstanceRankingRecord & { encounterCount: number };

/** Combine recorded encounters, not rates. Each player's own recorded time is the denominator. */
export function aggregateRankingRecords(records: InstanceRankingRecord[]): CombinedRankingRecord[] {
  const players = new Map<string, InstanceRankingRecord[]>();
  for (const record of records) {
    const rows = players.get(record.player_guid) ?? [];
    rows.push(record);
    players.set(record.player_guid, rows);
  }

  return [...players.values()].map((rows): CombinedRankingRecord => {
    const first = rows[0];
    const sum = (field: "damage_done" | "healing_done" | "absorbed_done" | "duration_secs") =>
      rows.reduce((total, row) => total + row[field], 0);
    const duration = sum("duration_secs");
    const damage = sum("damage_done");
    const healing = sum("healing_done");
    const absorbed = sum("absorbed_done");
    const common = (field: "player_spec" | "player_sub_spec" | "player_role") =>
      rows.every((row) => row[field] === first[field]) ? (first[field] ?? "") : "Mixed";

    return {
      ...first,
      id: `combined:${first.player_guid}`,
      // Combined rows are summaries, never targets for single-performance invalidation.
      encounter_id: undefined,
      encounter_name: "Selected encounters",
      encounter_variant: undefined,
      difficulty: "",
      encounterCount: rows.length,
      player_spec: common("player_spec"),
      player_sub_spec: common("player_sub_spec"),
      player_role: common("player_role"),
      duration_secs: duration,
      damage_done: damage,
      healing_done: healing,
      absorbed_done: absorbed,
      dps: duration > 0 ? damage / duration : 0,
      hps: duration > 0 ? (healing + absorbed) / duration : 0,
      player_deaths: rows.every((row) => row.player_deaths !== undefined)
        ? rows.reduce((total, row) => total + row.player_deaths!, 0)
        : undefined,
      alive_percentage: duration > 0 && rows.every((row) => row.alive_percentage !== undefined)
        ? rows.reduce((total, row) => total + row.alive_percentage! * row.duration_secs, 0) / duration
        : undefined,
    };
  }).sort((a, b) => b.dps - a.dps || b.hps - a.hps || a.player_name.localeCompare(b.player_name));
}
