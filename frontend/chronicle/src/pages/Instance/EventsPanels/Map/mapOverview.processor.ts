import type { PanelProcessor, UnitPositionProcessorEvent } from "../processorTypes";
import { recordPosition, type MapEncounterTrack } from "./map.processor";

export interface MapOverviewResult {
  encounters: Map<string, MapEncounterTrack>;
}

/**
 * Positions only, for the 2D overview (and the Summary's mini map). The full
 * map processor also builds health, debuffs and combat effects for the 3D
 * replay, which reads several large streams and makes a result too big to
 * hand to the page quickly; the replay runs it only when it opens.
 */
export const mapOverviewProcessor: PanelProcessor<MapOverviewResult, UnitPositionProcessorEvent> = {
  id: "map_overview",
  streams: ["unit_position"],
  skipUnselectedEncounters: true,
  lowPriority: true,
  createState: () => ({ encounters: new Map() }),
  processEvent: (state, event, encounterId, firstTimestamp) => {
    if (event.type !== "unit_position") return;
    const timestampMs = firstTimestamp.getTime() + event.offsetMilli;
    let encounter = state.encounters.get(encounterId);
    if (!encounter) {
      encounter = { encounterId, startMs: firstTimestamp.getTime(), endMs: timestampMs, positionsByUnit: new Map() };
      state.encounters.set(encounterId, encounter);
    }
    recordPosition(encounter, event, timestampMs);
  },
};
