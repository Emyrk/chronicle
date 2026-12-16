import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compare, parseArgs } from './compare.mjs';

// Fully synthetic static GLBs. Y changes live in vertices, not centered root translations.
function fixture({ y = 0, liquid = true, images = [Buffer.from('synthetic image bytes')], reverse = false, downward = false, empty = false, external = false, rootY = 0, width = 8, triangleCount = 2, quantized = false, nested = false, copies = 1 } = {}) {
  const vertices = reverse
    ? [width,y,width, width,y,0, 0,y,0, 0,y,width]
    : [0,y,0, width,y,0, width,y,width, 0,y,width];
  const positions = Buffer.alloc(48);
  vertices.forEach((v, i) => {
    if (quantized) positions.writeUInt16LE(Math.round(v / width * 65535), i * 2);
    else positions.writeFloatLE(v, i * 4);
  });
  // Winding has normal +Y. Reordered vertices use equivalent triangles.
  let indices = reverse ? [2,0,1,2,3,0] : [0,2,1,0,3,2];
  if (downward) indices = indices.toReversed();
  const indexBytes = Buffer.alloc(indices.length * 2);
  indices.forEach((v, i) => indexBytes.writeUInt16LE(v, i * 2));
  const pieces = [positions, indexBytes];
  const views = [{ buffer: 0, byteOffset: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 12 }];
  let size = 60;
  const imageDefs = images.map(image => {
    const bufferView = views.length;
    views.push({ buffer: 0, byteOffset: size, byteLength: image.length });
    const padded = Buffer.alloc(Math.ceil(image.length / 4) * 4);
    image.copy(padded); pieces.push(padded); size += padded.length;
    return { bufferView, mimeType: 'image/png' };
  });
  const bin = Buffer.concat(pieces);
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: empty ? [] : [0] }],
    nodes: [{ name: liquid ? 'liquid_water' : 'floor', mesh: 0, translation: [0, rootY, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, ...(images.length ? { material: 0 } : {}) }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0,y,0], max: [width,y,width] },
      { bufferView: 1, componentType: 5123, count: triangleCount * 3, type: 'SCALAR' },
    ],
    buffers: [{ byteLength: bin.length, ...(external ? { uri: 'unavailable.bin' } : {}) }], bufferViews: views,
    images: imageDefs, textures: imageDefs.map((_, source) => ({ source })),
    materials: images.length ? [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }] : [],
  };
  json.meshes[0].primitives = Array.from({ length: copies }, () => structuredClone(json.meshes[0].primitives[0]));
  if (quantized) {
    json.extensionsUsed = ['KHR_mesh_quantization'];
    json.extensionsRequired = ['KHR_mesh_quantization'];
    json.accessors[0] = { bufferView: 0, componentType: 5123, normalized: true, count: 4, type: 'VEC3', min: [0,0,0], max: [65535,0,65535] };
    json.nodes[0].scale = [width, width, width];
  }
  if (nested) {
    json.nodes[0].translation = [0, -2, -10];
    json.nodes.push({ children: [0] });
    json.scenes[0].nodes = [1];
  }
  const text = Buffer.from(JSON.stringify(json));
  const jsonChunk = Buffer.alloc(Math.ceil(text.length / 4) * 4, 0x20); text.copy(jsonChunk);
  const glb = Buffer.alloc(28 + jsonChunk.length + bin.length);
  glb.writeUInt32LE(0x46546c67, 0); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(jsonChunk.length, 12); glb.writeUInt32LE(0x4e4f534a, 16); jsonChunk.copy(glb, 20);
  glb.writeUInt32LE(bin.length, 20 + jsonChunk.length); glb.writeUInt32LE(0x004e4942, 24 + jsonChunk.length); bin.copy(glb, 28 + jsonChunk.length);
  return glb;
}

test('identical embedded textured GLBs pass without browser texture APIs', async () => {
  const result = await compare(fixture(), fixture());
  assert.equal(result.acceptable, true);
  assert.equal(result.rays, 25);
  assert.equal(result.hitBoth, 25);
  assert.equal(result.maxAbsDy, 0);
  assert.deepEqual(result.triangles, { original: 2, compressed: 2 });
  assert.equal(result.images.original.length, 1);
});

test('root translations are zeroed and vertex order is irrelevant', async () => {
  const result = await compare(fixture({ rootY: 99 }), fixture({ rootY: -99, reverse: true }));
  assert.equal(result.acceptable, true);
  assert.equal(result.maxAbsDy, 0);
});

test('moved floor fails height and bounds gates', async () => {
  const result = await compare(fixture(), fixture({ y: 1 }));
  assert.equal(result.acceptable, false);
  assert.equal(result.p99AbsDy, 1);
  assert.equal(result.overHalfYard, result.hitBoth);
  assert.equal(result.boundsMaxDelta, 1);
  assert.ok(result.failures.some(f => f.includes('p99')));
});

test('lost liquid names and images fail independently', async () => {
  const names = await compare(fixture(), fixture({ liquid: false }));
  assert.deepEqual(names.failures, ['liquid_* node names changed']);
  const images = await compare(fixture(), fixture({ images: [] }));
  assert.deepEqual(images.failures, ['Embedded image bytes changed']);
  const changed = await compare(fixture(), fixture({ images: [Buffer.from('different')] }));
  assert.deepEqual(changed.failures, ['Embedded image bytes changed']);
});

test('image SHA256 multiset ignores order but preserves duplicate counts', async () => {
  const a = Buffer.from('a'), b = Buffer.from('bb');
  assert.equal((await compare(fixture({ images: [a, b] }), fixture({ images: [b, a] }))).acceptable, true);
  assert.equal((await compare(fixture({ images: [a, a] }), fixture({ images: [a] }))).acceptable, false);
});

test('coverage loss reports hit/miss changes', async () => {
  const result = await compare(fixture(), fixture({ width: 6 }));
  assert.equal(result.acceptable, false);
  assert.equal(result.lostHits, 9);
  assert.equal(result.gainedHits, 0);
  assert.ok(result.failures.some(f => f.includes('coverage')));
});

test('non-upward, empty, external, corrupt and nonfinite inputs fail closed', async () => {
  await assert.rejects(compare(fixture(), fixture({ downward: true })), /No shared/);
  await assert.rejects(compare(fixture(), fixture({ empty: true })), /Empty/);
  await assert.rejects(compare(fixture(), fixture({ external: true })), /resource/);
  await assert.rejects(compare(fixture(), Buffer.from('bad')), /Invalid GLB/);
  await assert.rejects(compare(fixture(), fixture({ y: NaN })), /Nonfinite/);
});

test('options reject malformed values and unbounded grids', async () => {
  assert.deepEqual(parseArgs(['a.glb', 'b.glb']), { files: ['a.glb', 'b.glb'], step: 2 });
  assert.equal(parseArgs(['--step', '0.5', 'a', 'b']).step, 0.5);
  for (const args of [[], ['a'], ['a','b','c'], ['--bad','a','b'], ...['0','-1','NaN','Infinity','','2junk','1e999'].map(v => ['a','b','--step',v]), ['a','b','--step']]) {
    assert.throws(() => parseArgs(args));
  }
  for (const step of [0, -1, NaN, Infinity]) await assert.rejects(compare(fixture(), fixture(), { step }), /Invalid step/);
  await assert.rejects(compare(fixture(), fixture(), { step: 1e-9 }), /Probe grid/);
});


test('triangle loss fails even when some floor remains', async () => {
  const result = await compare(fixture(), fixture({ triangleCount: 1 }));
  assert.equal(result.triangles.compressed, 1);
  assert.ok(result.failures.includes('Triangle loss'));
});

test('CLI reports malformed arguments with nonzero exit', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./compare.mjs', import.meta.url)), 'a', 'b', '--step', 'NaN'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid --step/);
});


test('normalized integer POSITION is floated before nested world transforms', async () => {
  const result = await compare(fixture({ nested: true }), fixture({ nested: true, quantized: true }));
  assert.equal(result.acceptable, true);
  assert.equal(result.boundsMaxDelta, 0);
  assert.equal(result.maxAbsDy, 0);
  assert.equal(result.hitBoth, 25);
});


test('coverage examples include nullable lost/gained heights and cap at 20', async () => {
  const lost=await compare(fixture(),fixture({width:6}));
  assert.equal(lost.coverageOutliers.length,lost.lostHits);
  assert.deepEqual(lost.coverageOutliers[0],{x:0,z:8,originalY:0,compressedY:null});
  const gained=await compare(fixture({width:6}),fixture());
  assert.equal(gained.coverageOutliers.length,gained.gainedHits);
  assert.deepEqual(gained.coverageOutliers[0],{x:0,z:8,originalY:null,compressedY:0});
  const capped=await compare(fixture({width:20}),fixture({width:6}));
  assert.ok(capped.lostHits>20);
  assert.equal(capped.coverageOutliers.length,20);
  assert.deepEqual((await compare(fixture(),fixture())).coverageOutliers,[]);
});

test('many material primitives share probe geometry without changing sampled heights', async () => {
  const result = await compare(fixture({ copies: 32 }), fixture({ copies: 32, reverse: true }));
  assert.equal(result.acceptable, true);
  assert.equal(result.hitBoth, 25);
  assert.equal(result.maxAbsDy, 0);
  assert.deepEqual(result.triangles, { original: 64, compressed: 64 });
});
