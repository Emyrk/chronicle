import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("pairs Forever terrain with the interior Deadmines map in the editor", async () => {
  vi.stubGlobal("location", {
    pathname: "/golf-experiment",
    search: "?course=deadmines&edit",
  });
  const mesh = {
    path: "3d/mine.glb",
    frame: "wow-yup-mirrored-x",
    bounds: { minX: -317, maxX: 33, minY: -1050, maxY: -342 },
    zMin: -32,
    zMax: 186,
  };
  const layer = {
    width: 1002,
    height: 668,
    tileWidth: 256,
    tileHeight: 256,
    tiles: [{ row: 1, column: 2, path: "tiles/mine.webp" }],
  };
  const maps = [0, 36].map((mapID) => ({
    id: mapID ? 637 : 514,
    name: "The Deadmines",
    assignments: [{ mapID, region: mapID ? [-398, -980, 0, 37, -323, 0] : [] }],
    art: [{ layers: [layer] }],
  }));
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url.includes("/forever/")
        ? { instances: [{ mapID: 36, mesh, floors: [] }] }
        : { maps },
    ),
  );
  const drawImage = vi.fn();
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => ({ drawImage }),
      toDataURL: () => "data:image/png;base64,AA==",
    }),
  });
  vi.stubGlobal(
    "Image",
    class {
      async decode() {}
    },
  );
  const { courseMapData } = await import("./courseMapData");
  const { map, icons } = await courseMapData();
  expect(icons).toBe("https://icons.chronicleclassic.com/forever");
  expect(drawImage).toHaveBeenCalledWith(
    expect.objectContaining({
      src: expect.stringContaining("/turtle/maps/tiles/mine.webp"),
    }),
    512,
    256,
  );
  const tee = map!.location(0, 0);
  expect(tee.toArray()).toEqual([-373, -179]);
  expect(map!.point(map!.location(0.5, 0.5))).toEqual({ x: 501, y: 334 });
});

it("keeps the public golf game on Ragefire even with editor parameters", async () => {
  vi.stubGlobal("location", {
    pathname: "/golf",
    search: "?course=deadmines&edit",
  });
  const { courseId } = await import("./venue");
  expect(courseId).toBe("ragefire-chasm-8");
});

it("loads all nine Deadmines holes for play and editing", async () => {
  vi.stubGlobal("location", {
    pathname: "/golf-experiment",
    search: "?course=deadmines",
  });
  const { defaults } = await import("./venue");
  expect(defaults).toHaveLength(9);
  expect(defaults[0].club).toBe("Driver");
  expect(defaults[8].tee.distanceTo(defaults[8].cup)).toBeCloseTo(186.02);
});
