import { difficultyLabel } from "@/lib/wowUtils";
import type { InstanceRankingRecord } from "@/api/typesGenerated";

export function filterRankingRecords(
  records: InstanceRankingRecord[],
  query: string,
  selectedEncounterIds?: ReadonlySet<string>,
): InstanceRankingRecord[] {
  const normalized = query.trim().toLowerCase();

  return records.filter((record) =>
    (!selectedEncounterIds || (record.encounter_id !== undefined && selectedEncounterIds.has(record.encounter_id))) &&
    (!normalized || [
      record.player_name,
      record.player_class,
      record.player_spec,
      record.player_sub_spec,
      record.player_role,
      record.encounter_name,
      difficultyLabel(record.difficulty),
      record.player_guid,
    ].some((value) => value?.toLowerCase().includes(normalized))),
  );
}
