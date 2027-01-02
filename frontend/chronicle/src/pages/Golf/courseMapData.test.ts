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

it("places the Zul'Farrak starter hole on the Forever entrance road", async () => {
  vi.stubGlobal("location", {
    pathname: "/golf-experiment",
    search: "?course=zf",
  });
  const bounds = {
    minX: 1133.3337,
    maxX: 2033.333,
    minY: 533.3327,
    maxY: 1466.667,
  };
  const mesh = {
    path: "3d/zf.glb",
    frame: "wow-yup-mirrored-x",
    bounds,
    zMin: -247.5591,
    zMax: 212.1822,
  };
  const renders = { path: "renders/zf.png", width: 2400, height: 2314, bounds };
  vi.stubGlobal("fetch", async () =>
    Response.json({ instances: [{ mapID: 209, mesh, renders, floors: [] }] }),
  );

  const { course, defaults } = await import("./venue");
  expect(course).toMatchObject({
    name: "Zul'Farrak",
    id: "zul-farrak",
    draft: ".zf",
  });
  const { courseMapData } = await import("./courseMapData");
  const { map } = await courseMapData();
  expect(map!.url).toBe(
    "https://icons.chronicleclassic.com/forever/maps/renders/zf.png",
  );
  expect(defaults).toHaveLength(1);
  const { tee, cup } = defaults[0];
  // The logged entrance at world (1219.2, 842.0) rounds to the tee.
  const entrance = map!.location(
    (bounds.maxY - 842) / (bounds.maxY - bounds.minY),
    (bounds.maxX - 1219.2) / (bounds.maxX - bounds.minX),
  );
  expect(tee.distanceTo(entrance)).toBeLessThan(0.5);
  expect(cup.toArray()).toEqual([161, 340]);
});

it("keeps the public golf game on Ragefire even with editor parameters", async () => {
  vi.stubGlobal("location", {
    pathname: "/golf",
    search: "?course=deadmines&edit",
  });
  const { courseId } = await import("./venue");
  expect(courseId).toBe("ragefire-chasm-8");
});
