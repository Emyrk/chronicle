import type { MapFixture } from "./mapFixture";

/** Deliberately no artwork or geometry, but real-format position telemetry. */
export const emptyWorldFixture: MapFixture = {
  source: { host: "", instanceId: "empty-world", encounterId: "encounter" },
  instance: { name: "Unmapped encounter", iconBaseUrl: "", capabilities: [] },
  encounter: {
    id: "encounter", name: "Unmapped encounter", boss: false, mapId: 99999, killType: "kill",
    startTime: "2025-01-01T00:00:00Z", endTime: "2025-01-01T00:00:10Z", enemies: [],
  },
  firstTimestamp: "2025-01-01T00:00:00Z",
  manifest: { format: "test", target: { product: "test", build: "", region: "", locale: "" }, maps: [], instances: [] },
  players: { player: { name: "Player", class: "Mage" }, tank: { name: "Tank", class: "Warrior" } },
  units: {}, guids: ["player", "tank"],
  events: [
    ["p", 0, 0, 100, 200, 70, 99999, 0], ["p", 0, 1, 120, 220, 90, 99999, 1],
    ["p", 10_000, 0, 110, 205, 100, 99999, 0], ["p", 10_000, 1, 125, 215, 50, 99999, 1],
  ],
};
