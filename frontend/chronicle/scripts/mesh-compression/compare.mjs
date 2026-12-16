#!/usr/bin/env node
// Offline, sampled geometry check. This is not a visual-equivalence proof.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Box3, Float32BufferAttribute, FrontSide, Ray, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function parseArgs(args) {
  let step = 2;
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--step') {
      const value = args[++i];
      if (!value || !/^\d*\.?\d+(e[+-]?\d+)?$/i.test(value)) throw new Error('Invalid --step');
      step = Number(value);
      if (!Number.isFinite(step) || step <= 0) throw new Error('Invalid --step');
    } else if (args[i].startsWith('-')) throw new Error(`Unknown option: ${args[i]}`);
    else files.push(args[i]);
  }
  if (files.length !== 2) throw new Error('Usage: node compare.mjs original.glb compressed.glb [--step 2]');
  return { files, step };
}

function unpack(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(4) !== 2 || b.readUInt32LE(8) !== b.length) {
    throw new Error('Invalid GLB header');
  }
  let json, bin;
  for (let offset = 12; offset < b.length;) {
    if (offset + 8 > b.length) throw new Error('Invalid GLB chunk');
    const length = b.readUInt32LE(offset), type = b.readUInt32LE(offset + 4);
    offset += 8;
    if (length % 4 || offset + length > b.length) throw new Error('Invalid GLB chunk length');
    const chunk = b.subarray(offset, offset + length);
    if (type === 0x4e4f534a && !json) json = JSON.parse(chunk.toString('utf8'));
    else if (type === 0x004e4942 && !bin) bin = chunk;
    else throw new Error('Unsupported or duplicate GLB chunk');
    offset += length;
  }
  if (!json || !bin) throw new Error('GLB requires JSON and embedded binary');
  for (const entry of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (entry.uri !== undefined) throw new Error('Unsupported external/URI resource; embed all resources in GLB bufferViews');
  }
  const imageHashes = (json.images ?? []).map(image => {
    const view = json.bufferViews?.[image.bufferView];
    const start = view?.byteOffset ?? 0, size = view?.byteLength;
    if (!view || (view.buffer ?? 0) !== 0 || !Number.isInteger(start) || !Number.isInteger(size) || start < 0 || size < 0 || start + size > bin.length || view.extensions?.EXT_meshopt_compression) {
      throw new Error('Invalid embedded image bufferView');
    }
    return createHash('sha256').update(bin.subarray(start, start + size)).digest('hex');
  }).sort();
  const liquids = (json.nodes ?? []).map(n => n.name).filter(n => n?.startsWith('liquid_')).sort();
  // Keep bufferViews, accessors, and meshopt/quantization extensions intact.
  // Removing material references prevents any browser image/texture API calls.
  delete json.images;
  delete json.textures;
  delete json.materials;
  delete json.animations;
  for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives) {
    delete primitive.material;
    if (primitive.targets || (primitive.mode !== undefined && primitive.mode !== 4)) throw new Error('Only static triangle meshes are supported');
  }
  if ((json.skins ?? []).length) throw new Error('Skinned meshes are unsupported');
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.alloc(Math.ceil(text.length / 4) * 4, 0x20);
  text.copy(padded);
  const output = Buffer.alloc(12 + 8 + padded.length + 8 + bin.length);
  output.writeUInt32LE(0x46546c67, 0); output.writeUInt32LE(2, 4); output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(padded.length, 12); output.writeUInt32LE(0x4e4f534a, 16); padded.copy(output, 20);
  output.writeUInt32LE(bin.length, 20 + padded.length); output.writeUInt32LE(0x004e4942, 24 + padded.length); bin.copy(output, 28 + padded.length);
  return { data: output.buffer.slice(output.byteOffset, output.byteOffset + output.length), imageHashes, liquids };
}

async function decode(bytes) {
  const metadata = unpack(bytes);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(metadata.data, '');
  for (const node of gltf.scene.children) node.position.set(0, 0, 0);
  gltf.scene.updateMatrixWorld(true);
  const bounds = new Box3(), geometries = [];
  let triangles = 0;
  gltf.scene.traverse(node => {
    if (!node.isMesh) return;
    if (node.isInstancedMesh) throw new Error('Instanced meshes are unsupported');
    const geometry = node.geometry.clone();
    const sourcePosition = geometry.getAttribute('position');
    if (!sourcePosition) throw new Error('Missing vertex positions');
    // Quantized POSITION may use normalized integers and decode transforms.
    // Never bake world coordinates back into that integer storage.
    const floatPositions = new Float32Array(sourcePosition.count * 3);
    for (let i = 0; i < sourcePosition.count; i++) {
      floatPositions[i * 3] = sourcePosition.getX(i);
      floatPositions[i * 3 + 1] = sourcePosition.getY(i);
      floatPositions[i * 3 + 2] = sourcePosition.getZ(i);
    }
    geometry.setAttribute('position', new Float32BufferAttribute(floatPositions, 3));
    // Recompute bounds only after validating transformed positions.
    geometry.boundingBox = null;
    geometry.boundingSphere = null;
    geometry.applyMatrix4(node.matrixWorld);
    const position = geometry.getAttribute('position');
    if (!position) throw new Error('Missing vertex positions');
    for (let i = 0; i < position.count; i++) {
      if (![position.getX(i), position.getY(i), position.getZ(i)].every(Number.isFinite)) throw new Error('Nonfinite geometry');
    }
    const count = geometry.index?.count ?? position.count;
    if (count % 3) throw new Error('Invalid triangle count');
    triangles += count / 3;
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox);
    for (const name of Object.keys(geometry.attributes)) if (name !== 'position') geometry.deleteAttribute(name);
    geometry.clearGroups();
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i));
    geometries.push(geometry);
  });
  if (!triangles || bounds.isEmpty() || ![...bounds.min, ...bounds.max].every(Number.isFinite)) throw new Error('Empty or nonfinite bounds');
  // Materials can split one dungeon into hundreds of primitives. A single
  // position-only BVH avoids probing every primitive separately at every grid point.
  const merged = mergeGeometries(geometries, false);
  if (!merged) throw new Error('Cannot merge probe geometry');
  return { ...metadata, bounds, bvhs: [new MeshBVH(merged)], triangles };
}

export async function compare(originalBytes, compressedBytes, { step = 2 } = {}) {
  if (!Number.isFinite(step) || step <= 0) throw new Error('Invalid step');
  const [a, b] = await Promise.all([decode(originalBytes), decode(compressedBytes)]);
  const union = a.bounds.clone().union(b.bounds);
  const nx = Math.floor((union.max.x - union.min.x) / step) + 1;
  const nz = Math.floor((union.max.z - union.min.z) / step) + 1;
  // Guard invalid/tiny steps before allocating or running an unbounded loop.
  if (!Number.isSafeInteger(nx * nz) || nx * nz > 10_000_000) throw new Error('Probe grid exceeds 10 million rays; increase --step');
  const probeY = union.max.y + Math.max(1, step);
  if (!Number.isFinite(probeY) || probeY <= union.max.y) throw new Error('Nonfinite or unrepresentable probe origin');
  const ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
  function height(model) {
    let highest = -Infinity;
    for (const bvh of model.bvhs) {
      // FrontSide downward hits select upward-facing surfaces, including roofs.
      const hit = bvh.raycastFirst(ray, FrontSide);
      if (hit) {
        if (!Number.isFinite(hit.point.y)) throw new Error('Nonfinite ray hit');
        highest = Math.max(highest, hit.point.y);
      }
    }
    return highest === -Infinity ? null : highest;
  }
  let hitBoth = 0, hitEither = 0, lostHits = 0, gainedHits = 0, overHalfYard = 0;
  const errors = [], outliers = [], coverageOutliers = [];
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
    const x = union.min.x + ix * step, z = union.min.z + iz * step;
    ray.origin.set(x, probeY, z);
    const ha = height(a), hb = height(b);
    if (ha !== null || hb !== null) hitEither++;
    if (ha !== null && hb === null) lostHits++;
    if (ha === null && hb !== null) gainedHits++;
    if ((ha === null) !== (hb === null) && coverageOutliers.length < 20) {
      coverageOutliers.push({ x, z, originalY: ha, compressedY: hb });
    }
    if (ha !== null && hb !== null) {
      hitBoth++;
      const dy = Math.abs(ha - hb);
      if (!Number.isFinite(dy)) throw new Error('Nonfinite height difference');
      errors.push(dy);
      if (dy > 0.5) {
        overHalfYard++;
        if (outliers.length < 20) outliers.push({ x, z, originalY: ha, compressedY: hb, absDy: dy });
      }
    }
  }
  if (!hitBoth) throw new Error('No shared upward-facing probe hits');
  errors.sort((x, y) => x - y);
  const percentile = p => errors[Math.max(0, Math.ceil(errors.length * p) - 1)];
  const boundsMaxDelta = Math.max(...['min', 'max'].flatMap(key => ['x', 'y', 'z'].map(axis => Math.abs(a.bounds[key][axis] - b.bounds[key][axis]))));
  const coverageChangeFraction = (lostHits + gainedHits) / hitEither;
  const overHalfYardFraction = overHalfYard / hitBoth;
  const report = {
    step, rays: nx * nz, hitBoth, hitEither, lostHits, gainedHits,
    medianAbsDy: percentile(0.5), p99AbsDy: percentile(0.99), maxAbsDy: errors.at(-1),
    overHalfYard, overHalfYardFraction, coverageChangeFraction, boundsMaxDelta,
    triangles: { original: a.triangles, compressed: b.triangles },
    liquidNames: { original: a.liquids, compressed: b.liquids },
    images: { original: a.imageHashes, compressed: b.imageHashes },
    outliers, coverageOutliers, failures: [],
  };
  if (report.p99AbsDy > 0.05) report.failures.push('p99 abs dy exceeds 0.05 yard');
  if (boundsMaxDelta > 0.02) report.failures.push('Bounds delta exceeds 0.02 yard');
  if (coverageChangeFraction > 0.001) report.failures.push('Changed coverage exceeds 0.1% of hit-either rays');
  if (overHalfYardFraction > 0.001) report.failures.push('Height changes >0.5 yard exceed 0.1% of shared hits');
  if (b.triangles < a.triangles) report.failures.push('Triangle loss');
  if (JSON.stringify(a.liquids) !== JSON.stringify(b.liquids)) report.failures.push('liquid_* node names changed');
  if (JSON.stringify(a.imageHashes) !== JSON.stringify(b.imageHashes)) report.failures.push('Embedded image bytes changed');
  report.acceptable = report.failures.length === 0;
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { files, step } = parseArgs(process.argv.slice(2));
    const [original, compressed] = await Promise.all(files.map(file => readFile(file)));
    const report = await compare(original, compressed, { step });
    console.log(JSON.stringify(report, null, 2));
    if (!report.acceptable) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
