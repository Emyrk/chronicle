import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".") && !specifier.endsWith(".ts")) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { default: maps } = await import("../src/routes/maps.ts");

interface StoredObject {
  bytes: Uint8Array;
  size: number;
  etag: string;
  httpEtag: string;
  uploaded: Date;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
  writeHttpMetadata(headers: Headers): void;
  body: ReadableStream<Uint8Array>;
}

class FakeBucket {
  private readonly objects = new Map<string, StoredObject>();
  private version = 0;

  async get(key: string): Promise<StoredObject | null> {
    return this.objects.get(key) ?? null;
  }

  async head(key: string): Promise<StoredObject | null> {
    return this.objects.get(key) ?? null;
  }

  async put(key: string, value: string | Uint8Array, options: R2PutOptions = {}): Promise<StoredObject | null> {
    const current = this.objects.get(key);
    if (options.onlyIf && "etagDoesNotMatch" in options.onlyIf && options.onlyIf.etagDoesNotMatch === "*" && current) return null;
    if (options.onlyIf && "etagMatches" in options.onlyIf && options.onlyIf.etagMatches !== current?.etag) return null;
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
    const etag = `etag-${++this.version}`;
    const object: StoredObject = {
      bytes,
      size: bytes.byteLength,
      etag,
      httpEtag: `"${etag}"`,
      uploaded: new Date(),
      httpMetadata: options.httpMetadata,
      async json() { return JSON.parse(new TextDecoder().decode(bytes)); },
      async arrayBuffer() { return bytes.slice().buffer; },
      writeHttpMetadata(headers) {
        if (options.httpMetadata?.contentType) headers.set("Content-Type", options.httpMetadata.contentType);
        if (options.httpMetadata?.cacheControl) headers.set("Cache-Control", options.httpMetadata.cacheControl);
      },
      body: new Blob([bytes]).stream(),
    };
    this.objects.set(key, object);
    return object;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async json(key: string): Promise<unknown> {
    const object = this.objects.get(key);
    assert.ok(object, `missing ${key}`);
    return object.json();
  }
}

const target = { product: "wow_classic_beta", build: "1.2.3", region: "us", locale: "enUS" };
const original = {
  format: "chronicle-wow-map-art-v2",
  target,
  maps: [],
  instances: [{
    mapID: 43,
    name: "Wailing Caverns",
    instanceType: 1,
    directory: "WailingCaverns",
    floors: [0, 1].map((floor) => ({ floor, width: 1024, height: 768, tileWidth: 256, tileHeight: 256, tiles: [] })),
  }],
};

function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(45);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  view.setUint32(33, 0);
  bytes.set([73, 69, 78, 68], 37);
  return bytes;
}

function glb(): Uint8Array {
  const json = new TextEncoder().encode('{"asset":{"version":"2.0"}}');
  const paddedLength = Math.ceil(json.length / 4) * 4;
  const bytes = new Uint8Array(20 + paddedLength);
  bytes.set([..."glTF"].map((character) => character.charCodeAt(0)));
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, paddedLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.fill(0x20, 20);
  bytes.set(json, 20);
  return bytes;
}

async function request(bucket: FakeBucket, path: string, init?: RequestInit): Promise<Response> {
  return maps.request(`http://example.test${path}`, init, { MAPS: bucket } as never);
}

async function seed(bucket: FakeBucket): Promise<void> {
  await bucket.put("forever/maps/manifest.original.json", JSON.stringify(original));
}

test("Map Foundry uploads, drafts, previews, and publishes floor assets without losing siblings", async () => {
  const bucket = new FakeBucket();
  await seed(bucket);

  const floorOneForm = new FormData();
  floorOneForm.append("mapID", "43");
  floorOneForm.append("floor", "1");
  floorOneForm.append("file", new File([png(1600, 1000)], "floor one.png", { type: "image/png" }));
  const upload = await request(bucket, "/internal/api/v1/maps/forever/assets/renders", { method: "POST", body: floorOneForm });
  assert.equal(upload.status, 201);
  const uploaded = await upload.json() as { path: string; floor: number; width: number; height: number };
  assert.match(uploaded.path, /^renders\/43-floor-1-[0-9a-f]{16}-floor-one\.png$/);
  assert.deepEqual({ floor: uploaded.floor, width: uploaded.width, height: uploaded.height }, { floor: 1, width: 1600, height: 1000 });

  const previewAsset = await request(bucket, `/internal/api/v1/maps/forever/preview-assets/${uploaded.path}`, { method: "HEAD" });
  assert.equal(previewAsset.status, 200);
  assert.equal(previewAsset.headers.get("Content-Length"), String(png(1600, 1000).byteLength));
  assert.equal((await previewAsset.arrayBuffer()).byteLength, 0);

  const meshForm = new FormData();
  meshForm.append("mapID", "43");
  meshForm.append("floor", "1");
  meshForm.append("file", new File([glb()], "floor one.glb", { type: "model/gltf-binary" }));
  const meshUpload = await request(bucket, "/internal/api/v1/maps/forever/assets/meshes", { method: "POST", body: meshForm });
  assert.equal(meshUpload.status, 201);
  const uploadedMesh = await meshUpload.json() as { path: string; floor: number };
  assert.match(uploadedMesh.path, /^3d\/43-floor-1-[0-9a-f]{16}-floor-one\.glb$/);
  assert.equal(uploadedMesh.floor, 1);

  const invalidFloorForm = new FormData();
  invalidFloorForm.append("mapID", "43");
  invalidFloorForm.append("floor", "9");
  invalidFloorForm.append("file", new File([png(1, 1)], "bad.png", { type: "image/png" }));
  const invalidFloor = await request(bucket, "/internal/api/v1/maps/forever/assets/renders", { method: "POST", body: invalidFloorForm });
  assert.equal(invalidFloor.status, 400);
  assert.match((await invalidFloor.json() as { error: string }).error, /unknown mapID 43 floor 9/);

  const floorZeroPath = "renders/43-floor-0-existing.png";
  await bucket.put(`forever/maps/${floorZeroPath}`, png(1024, 768));
  const renders = [{
    mapID: 43,
    name: "Wailing Caverns",
    floors: [
      { floor: 0, renders: { path: floorZeroPath, width: 1024, height: 768 } },
      { floor: 1, preferred2D: "art", renders: { path: uploaded.path, width: uploaded.width, height: uploaded.height } },
    ],
  }];
  const meshes = [{
    mapID: 43,
    name: "Wailing Caverns",
    floors: [{ floor: 1, mesh: {
      path: uploadedMesh.path,
      bounds: { minX: -10, maxX: 20, minY: 30, maxY: 40 },
      zMin: -5,
      zMax: 15,
      frame: "wow-yup-mirrored-x",
    } }],
  }];
  const saved = await request(bucket, "/internal/api/v1/maps/forever/draft", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: null, renders, meshes }),
  });
  assert.equal(saved.status, 200);
  const savedBody = await saved.json() as { draft_version: string; draft: { renders: { instances: typeof renders } } };
  assert.equal(savedBody.draft.renders.instances[0]?.floors[1]?.preferred2D, "art");
  assert.deepEqual(savedBody.draft.renders.instances[0]?.floors.map((floor) => floor.floor), [0, 1]);

  const state = await request(bucket, "/internal/api/v1/maps/forever");
  assert.equal(state.status, 200);
  const stateBody = await state.json() as { instances: { floors: { floor: number; preferred2D?: string; renders?: { path: string }; mesh?: { path: string } }[] }[] };
  assert.deepEqual(stateBody.instances[0]?.floors.map((floor) => [floor.floor, floor.preferred2D, floor.renders?.path, floor.mesh?.path]), [
    [0, undefined, floorZeroPath, undefined],
    [1, "art", uploaded.path, uploadedMesh.path],
  ]);

  const preview = await request(bucket, "/internal/api/v1/maps/forever/instances/43/preview");
  assert.equal(preview.status, 200);
  const previewBody = await preview.json() as { floors: { floor: number; renders?: { path: string }; mesh?: { path: string } }[] };
  assert.equal(previewBody.floors[1]?.renders?.path, uploaded.path);
  assert.equal(previewBody.floors[1]?.mesh?.path, uploadedMesh.path);

  const published = await request(bucket, "/internal/api/v1/maps/forever/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: savedBody.draft_version }),
  });
  assert.equal(published.status, 200);
  const source = await bucket.json("forever/maps/manifest.renders.json") as { instances: typeof renders };
  assert.equal(source.instances[0]?.floors[1]?.preferred2D, "art");
  assert.deepEqual(source.instances[0]?.floors.map((floor) => floor.floor), [0, 1]);
  const meshSource = await bucket.json("forever/maps/manifest.meshes.json") as { instances: typeof meshes };
  assert.deepEqual(meshSource.instances[0]?.floors.map((floor) => floor.floor), [1]);
  const reader = await bucket.json("forever/maps/manifest.json") as { instances: { floors: { floor: number; renders?: { path: string }; mesh?: { path: string } }[] }[] };
  assert.equal(reader.instances[0]?.floors[0]?.renders?.path, floorZeroPath);
  assert.equal(reader.instances[0]?.floors[1]?.renders?.path, uploaded.path);
  assert.equal(reader.instances[0]?.floors[1]?.mesh?.path, uploadedMesh.path);
});

test("Map Foundry preserves reader-only artwork while migrating partial source manifests", async () => {
  const bucket = new FakeBucket();
  await seed(bucket);
  const legacyPath = "3d/43-floor-0-legacy.glb";
  const storedPath = "3d/43-floor-1-stored.glb";
  const mesh = (path: string) => ({
    path,
    bounds: { minX: -10, maxX: 20, minY: 30, maxY: 40 },
    zMin: -5,
    zMax: 15,
    frame: "wow-yup-mirrored-x",
  });
  await bucket.put(`forever/maps/${legacyPath}`, glb());
  await bucket.put(`forever/maps/${storedPath}`, glb());
  await bucket.put("forever/maps/manifest.json", JSON.stringify({
    ...original,
    instances: [{
      ...original.instances[0],
      floors: original.instances[0].floors.map((floor) => floor.floor === 0 ? { ...floor, mesh: mesh(legacyPath) } : floor),
    }],
  }));
  await bucket.put("forever/maps/manifest.meshes.json", JSON.stringify({
    format: "chronicle-wow-map-art-v2",
    target: { product: target.product },
    instances: [{ mapID: 43, floors: [{ floor: 1, mesh: mesh(storedPath) }] }],
  }));

  const state = await request(bucket, "/internal/api/v1/maps/forever");
  assert.equal(state.status, 200);
  const body = await state.json() as {
    published: { reuses: { instances: unknown[] }; renders: { instances: unknown[] }; meshes: { instances: { floors?: { floor: number; mesh?: { path: string } }[] }[] } };
  };
  assert.deepEqual(body.published.meshes.instances[0]?.floors?.map((floor) => [floor.floor, floor.mesh?.path]), [
    [0, legacyPath],
    [1, storedPath],
  ]);

  const saved = await request(bucket, "/internal/api/v1/maps/forever/draft", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      reuses: body.published.reuses.instances,
      renders: body.published.renders.instances,
      meshes: body.published.meshes.instances,
    }),
  });
  assert.equal(saved.status, 200, await saved.clone().text());
  const draft = await saved.json() as { draft_version: string };
  const published = await request(bucket, "/internal/api/v1/maps/forever/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: draft.draft_version }),
  });
  assert.equal(published.status, 200, await published.clone().text());
  const reader = await bucket.json("forever/maps/manifest.json") as { instances: { floors: { floor: number; mesh?: { path: string } }[] }[] };
  assert.deepEqual(reader.instances[0]?.floors.map((floor) => [floor.floor, floor.mesh?.path]), [
    [0, legacyPath],
    [1, storedPath],
  ]);
});

test("Map Foundry publishes a copied map body with source art, render, mesh, and provenance", async () => {
  const bucket = new FakeBucket();
  const source = "https://icons.chronicleclassic.com/forever/maps";
  const tilePath = `${source}/original/389.webp`;
  const renderPath = `${source}/renders/389.png`;
  const meshPath = `${source}/3d/389-ragefire-chasm.glb`;
  const reused = {
    reusedFrom: { namespace: "forever", mapID: 389 },
    mapID: 389,
    name: "Ragefire Chasm",
    instanceType: 1,
    directory: "OrgrimmarInstance",
    floors: [{
      floor: 0,
      width: 1024,
      height: 768,
      tileWidth: 256,
      tileHeight: 256,
      tiles: [{ row: 0, column: 0, fileDataID: 389, path: tilePath }],
      renders: { path: renderPath, width: 1600, height: 1000 },
    }],
    mesh: {
      path: meshPath,
      bounds: { minX: -416, maxX: 103, minY: -108, maxY: 275 },
      zMin: -66,
      zMax: 59,
      frame: "wow-yup-mirrored-x",
    },
  };
  await bucket.put("forever/maps/original/389.webp", new Uint8Array([1]));
  await bucket.put("forever/maps/renders/389.png", png(1600, 1000));
  await bucket.put("forever/maps/3d/389-ragefire-chasm.glb", glb());
  await bucket.put("turtle/maps/manifest.original.json", JSON.stringify({
    ...original,
    target: { product: "turtle", build: "1.12.1", region: "", locale: "enUS" },
    instances: [{ ...original.instances[0], mapID: 389, name: "Ragefire Chasm", directory: "OrgrimmarInstance" }],
  }));

  const saved = await request(bucket, "/internal/api/v1/maps/turtle/draft", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: null, reuses: [reused], renders: [], meshes: [] }),
  });
  assert.equal(saved.status, 200);
  const savedBody = await saved.json() as { draft_version: string };

  const published = await request(bucket, "/internal/api/v1/maps/turtle/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: savedBody.draft_version }),
  });
  assert.equal(published.status, 200);
  assert.equal(await bucket.head("turtle/maps/original/389.webp"), null);
  assert.equal(await bucket.head("turtle/maps/renders/389.png"), null);
  assert.equal(await bucket.head("turtle/maps/3d/389-ragefire-chasm.glb"), null);
  const reuseSource = await bucket.json("turtle/maps/manifest.reuses.json") as { instances: typeof reused[] };
  assert.deepEqual(reuseSource.instances[0]?.reusedFrom, { namespace: "forever", mapID: 389 });
  const reader = await bucket.json("turtle/maps/manifest.json") as { instances: typeof reused[] };
  const copied = reader.instances.find((instance) => instance.mapID === 389);
  assert.equal(copied?.floors[0]?.tiles[0]?.path, tilePath);
  assert.equal(copied?.floors[0]?.renders?.path, renderPath);
  assert.equal(copied?.mesh?.path, meshPath);
});

test("Map Foundry rejects mesh URLs outside the Chronicle icon CDN", async () => {
  const bucket = new FakeBucket();
  await seed(bucket);
  const response = await request(bucket, "/internal/api/v1/maps/forever/draft", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version: null,
      renders: [],
      meshes: [{ mapID: 43, name: "Wailing Caverns", mesh: {
        path: "https://example.com/maps/3d/43.glb",
        bounds: { minX: -10, maxX: 20, minY: 30, maxY: 40 },
        zMin: -5,
        zMax: 15,
        frame: "wow-yup-mirrored-x",
      } }],
    }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json() as { error: string }).error, /invalid meshes map layer artwork/);
});

test("Map Foundry keeps missing multipart floor as a legacy map-level upload", async () => {
  const bucket = new FakeBucket();
  await seed(bucket);
  const form = new FormData();
  form.append("mapID", "43");
  form.append("file", new File([png(640, 480)], "legacy.png", { type: "image/png" }));
  const response = await request(bucket, "/internal/api/v1/maps/forever/assets/renders", { method: "POST", body: form });
  assert.equal(response.status, 201);
  const body = await response.json() as { path: string; floor?: number };
  assert.match(body.path, /^renders\/43-[0-9a-f]{16}-legacy\.png$/);
  assert.equal(body.floor, undefined);
});

test("support upload is explicit and hash-pinned; unvalidated drafts publish only with intact sources", async () => {
  const bucket = new FakeBucket();
  await seed(bucket);
  const sourceHash = Buffer.from(await crypto.subtle.digest("SHA-256", glb())).toString("hex");
  const identity = { version: 1, datasetID: "test", mapID: 43, frame: "wow-yup-mirrored-x", floorIDs: [0], sources: [{ floor: 0, path: "3d/floor.glb", sha256: sourceHash }] };
  const payload = JSON.stringify({ ...identity, encoding: "indexed-f32-le-u32-le", floors: [{ floor: 0, positions: Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]).buffer).toString("base64"), indices: Buffer.from(new Uint32Array([0, 1, 2]).buffer).toString("base64") }] });
  const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload))).toString("hex");
  const support = { ...identity, sha256: hash, path: `support/43-${hash}.json`, validated: false };
  const form = new FormData();
  form.append("mapID", "43");
  form.append("floorSupport", JSON.stringify(support));
  form.append("file", new File([payload], "support.json"));
  assert.equal((await request(bucket, "/internal/api/v1/maps/forever/assets/support", { method: "POST", body: form })).status, 201);
  assert.equal((await request(bucket, "/internal/api/v1/maps/forever/assets/meshes", { method: "POST", body: form })).status, 400);
  assert.equal((await request(bucket, `/internal/api/v1/maps/forever/preview-assets/${support.path}`)).status, 200);
  form.set("floorSupport", JSON.stringify({ ...support, sha256: "a".repeat(64) }));
  assert.equal((await request(bucket, "/internal/api/v1/maps/forever/assets/support", { method: "POST", body: form })).status, 400);
  const meshes = [{ mapID: 43, floorSupport: support, floors: [{ floor: 0, mesh: { path: "3d/floor.glb", bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1 }, zMin: 0, zMax: 1, frame: "wow-yup-mirrored-x" } }] }];
  const saved = await request(bucket, "/internal/api/v1/maps/forever/draft", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meshes, renders: [] }) });
  assert.equal(saved.status, 200, await saved.clone().text());
  const draft = await saved.json() as { draft_version: string };
  const publish = await request(bucket, "/internal/api/v1/maps/forever/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: draft.draft_version }) });
  assert.equal(publish.status, 400, await publish.clone().text());
  assert.match(await publish.text(), /missing or stale asset/);
  assert.equal(await bucket.get("forever/maps/manifest.json"), null);
  await bucket.put("forever/maps/3d/floor.glb", new Uint8Array([1, 2, 3]));
  const stale = await request(bucket, "/internal/api/v1/maps/forever/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: draft.draft_version }) });
  assert.equal(stale.status, 400);
  assert.match(await stale.text(), /stale asset/);
  assert.equal(await bucket.get("forever/maps/manifest.json"), null);
  await bucket.put("forever/maps/3d/floor.glb", glb());
  const intact = await request(bucket, "/internal/api/v1/maps/forever/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: draft.draft_version }) });
  assert.equal(intact.status, 200, await intact.clone().text());
  const published = await bucket.json("forever/maps/manifest.json") as { instances: { floorSupport?: unknown }[] };
  assert.deepEqual(published.instances[0].floorSupport, support);
});

test("Map Foundry round trips explicit generated floors through drafts, inventory, and publication", async () => {
  const bucket = new FakeBucket();
  await seed(bucket);
  const generated = { name: "Basement", bounds: { minX: -10, maxX: 20, minY: 30, maxY: 40 } };
  const render = { path: "renders/basement.png", width: 100, height: 100, bounds: generated.bounds };
  await bucket.put("forever/maps/renders/basement.png", png(100, 100));
  const saved = await request(bucket, "/internal/api/v1/maps/forever/draft", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ renders: [{ mapID: 43, floors: [{ floor: 2, generated, renders: render }] }], meshes: [] }),
  });
  assert.equal(saved.status, 200, await saved.clone().text());
  const draft = await saved.json() as { draft_version: string; draft: { renders: { instances: { floors: { generated: unknown }[] }[] } } };
  assert.deepEqual(draft.draft.renders.instances[0].floors[0].generated, generated);
  const inventory = await (await request(bucket, "/internal/api/v1/maps/forever")).json() as { instances: { floors: { floor: number; generated?: unknown }[] }[] };
  assert.deepEqual(inventory.instances[0].floors.find(floor => floor.floor === 2)?.generated, generated);
  const published = await request(bucket, "/internal/api/v1/maps/forever/publish", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: draft.draft_version }),
  });
  assert.equal(published.status, 200, await published.clone().text());
  const reader = await bucket.get("forever/maps/manifest.json");
  const manifest = await reader!.json() as { instances: { floors: { floor: number; generated?: unknown; tiles: unknown[] }[] }[] };
  assert.deepEqual(manifest.instances[0].floors.find(floor => floor.floor === 2)?.generated, generated);
  assert.deepEqual(manifest.instances[0].floors.find(floor => floor.floor === 2)?.tiles, []);
});
