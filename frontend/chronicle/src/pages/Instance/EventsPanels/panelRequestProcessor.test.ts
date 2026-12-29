import { create, toBinary } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";
import { EventMetaSchema, UnitClassificationSchema, UnitPositionSchema } from "@/api/proto/chronicle_pb";
import { processWorkerRequest, serializeResult } from "./panelRequestProcessor";

function varint(value: number): number[] {
  const bytes: number[] = [];
  while (value > 0x7f) {
    bytes.push((value & 0x7f) | 0x80);
    value >>>= 7;
  }
  bytes.push(value);
  return bytes;
}

// One stream segment: [encounterID][firstTimestamp][count][dataLength][messages].
function positionSegment(encounterID: string, timestampMs: number, unit: string): number[] {
  const encoded = toBinary(UnitPositionSchema, create(UnitPositionSchema, { meta: create(EventMetaSchema, { index: 1 }), unit, x: 1, y: 2, mapId: 469 }));
  const messages = [...varint(encoded.length), ...encoded];
  const id = new TextEncoder().encode(encounterID);
  return [...varint(id.length), ...id, ...varint(timestampMs), ...varint(1), ...varint(messages.length), ...messages];
}

function mapEncounters(selectedEncounterIds: string[], panelId = "map"): string[] {
  const data = new Uint8Array([...positionSegment("trash", 1_000, "0xA"), ...positionSegment("boss", 2_000, "0xB")]);
  const response = processWorkerRequest({
    requestId: 1,
    panelId,
    streams: [{ type: "unit_position", data }],
    context: { players: {}, selectedEncounterIds, entitySelection: { enemyIds: [], playerIds: [] } },
  });
  expect(response.error).toBeUndefined();
  const encounters = (response.result as { encounters: Map<string, unknown> }).encounters;
  return Array.from(encounters.keys());
}

describe("processWorkerRequest map", () => {
  it("processes only the selected encounter when one is selected", () => {
    expect(mapEncounters(["boss"])).toEqual(["boss"]);
  });

  it("keeps every encounter for the whole run (zero or several selected)", () => {
    expect(mapEncounters([])).toEqual(["trash", "boss"]);
    expect(mapEncounters(["trash", "boss"])).toEqual(["trash", "boss"]);
  });
});

describe("processWorkerRequest map_overview", () => {
  it("selects encounters as the map does, with positions only", () => {
    expect(mapEncounters(["boss"], "map_overview")).toEqual(["boss"]);
    expect(mapEncounters([], "map_overview")).toEqual(["trash", "boss"]);
  });
});

describe("serializeResult", () => {
  it("returns subtrees without worker-only fields as they are, Maps included", () => {
    const samples = [{ x: 1 }, { x: 2 }];
    const result = { encounters: new Map([["boss", { samples }]]) };
    expect(serializeResult(result)).toBe(result);
  });

  it("drops _-prefixed keys at any depth, copying only the path to them", () => {
    const samples = [{ x: 1 }];
    const result = {
      list: [{ keep: 1, _cache: () => 1 }],
      byId: new Map([["a", { _compiled: () => 2, value: 3 }], ["b", { samples }]]),
      samples,
    };
    const serialized = serializeResult(result) as typeof result;
    expect(serialized).not.toBe(result);
    expect(serialized.list).toEqual([{ keep: 1 }]);
    expect(serialized.byId).toBeInstanceOf(Map);
    expect(serialized.byId.get("a")).toEqual({ value: 3 });
    expect(serialized.byId.get("b")).toBe(result.byId.get("b"));
    expect(serialized.samples).toBe(samples);
    expect("_cache" in result.list[0]).toBe(true);
  });
});

it("keeps possession offsets local to each encounter through a break and re-enslavement", () => {
  function segment(id: string, offsets: number[]) {
    const events = offsets.flatMap((offsetMilli, index) => {
      const controlled = offsetMilli !== 200;
      const data = toBinary(UnitClassificationSchema, create(UnitClassificationSchema, {
        meta: create(EventMetaSchema, { index, offsetMilli: BigInt(offsetMilli) }),
        target: "demon", controller: controlled ? "warlock" : undefined, spellId: controlled ? 11726 : 0,
      }));
      return [...varint(data.length), ...data];
    });
    return [1, id.charCodeAt(0), ...varint(id === "a" ? 1000 : 2000), offsets.length, ...varint(events.length), ...events];
  }
  const data = new Uint8Array([...segment("a", [400]), ...segment("b", [0, 100, 200, 300])]);
  const response = processWorkerRequest({
    requestId: 1, panelId: "possession", streams: [{ type: "unit_classification", data }],
    context: { players: {}, selectedEncounterIds: ["b"], entitySelection: { enemyIds: [], playerIds: [] } },
  });
  expect(response.error).toBeUndefined();
  expect(response.result).toMatchObject({ intervals: [
    { encounterID: "a", startOffsetMilli: 400, endOffsetMilli: null },
    { encounterID: "b", startOffsetMilli: 0, endOffsetMilli: 200, controllerGuid: "warlock", spellId: 11726 },
    { encounterID: "b", startOffsetMilli: 300, endOffsetMilli: null },
  ] });
});
