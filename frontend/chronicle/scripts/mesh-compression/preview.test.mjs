import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { request } from 'node:http';
import { createPreview, parseArgs } from './preview.mjs';

function get(port, path, { method = 'GET', host = `127.0.0.1:${port}` } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, method, headers: { host } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString(), headers: res.headers }));
      res.on('error', reject);
    });
    req.on('error', reject);req.end();
  });
}

async function fixture(t) {
  const directory = await mkdtemp(resolve(process.env.XUM_SCRATCH_DIR ?? tmpdir(), 'mesh-preview-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await Promise.all(['sample-original.glb', 'sample-compressed.glb', 'sample-report.json'].map(name => writeFile(resolve(directory, name), name.endsWith('json') ? '{"acceptable":true}' : 'synthetic glb bytes')));
  return directory;
}

test('HTTP smoke serves only exact configured routes and local modules', async t => {
  const directory = await fixture(t);
  await writeFile(resolve(directory, 'private.txt'), 'not served');
  const server = await createPreview(directory);
  await new Promise((resolve, reject) => {server.once('error', reject);server.listen(0, '127.0.0.1', resolve);});
  t.after(() => new Promise(resolve => {server.closeAllConnections();server.close(resolve);}));
  const port = server.address().port;
  const page = await get(port, '/');
  assert.equal(page.status, 200);assert.match(page.body, /OrbitControls/);
  const pairs = JSON.parse((await get(port, '/api/pairs')).body);
  assert.equal(pairs.length, 1);assert.equal(pairs[0].name, 'sample');
  assert.equal((await get(port, pairs[0].original)).body, 'synthetic glb bytes');
  assert.equal((await get(port, pairs[0].report)).status, 200);
  for (const path of ['/private.txt', '/assets/0/../../private.txt', '/assets/0/%2e%2e/private.txt', '/three/package.json', '/three/build/../package.json']) assert.equal((await get(port, path)).status, 404);
  for (const path of ['/three/build/three.module.js', '/three/build/three.core.js', '/three/examples/jsm/loaders/GLTFLoader.js', '/three/examples/jsm/utils/SkeletonUtils.js', '/three/examples/jsm/libs/meshopt_decoder.module.js']) assert.equal((await get(port, path)).status, 200);
  assert.equal((await get(port, '/', { host:'evil.example' })).status, 403);
  assert.equal((await get(port, '/', { method:'POST' })).status, 405);
  assert.equal((await get(port, pairs[0].original, { method:'HEAD' })).body, '');
});

test('manifest filenames cannot traverse or follow symlinks outside directory', async t => {
  const directory = await fixture(t);
  const manifest = original => JSON.stringify([{ name:'Review', original, candidate:'sample-compressed.glb', report:'sample-report.json' }]);
  await writeFile(resolve(directory, 'review.json'), manifest('../secret.glb'));
  await assert.rejects(createPreview(directory), /direct filenames/);
  const outside = await mkdtemp(resolve(process.env.XUM_SCRATCH_DIR ?? tmpdir(), 'mesh-outside-'));
  t.after(() => rm(outside, { recursive:true, force:true }));
  await writeFile(resolve(outside, 'original.glb'), 'outside');
  await symlink(resolve(outside, 'original.glb'), resolve(directory, 'link.glb'));
  await writeFile(resolve(directory, 'review.json'), manifest('link.glb'));
  await assert.rejects(createPreview(directory), /escapes directory/);
});

test('preview port options reject malformed values', () => {
  assert.equal(parseArgs(['/external']).port, 4174);
  assert.equal(parseArgs(['/external','--port','8080']).port, 8080);
  for(const args of [[], ['a','--bad','1'], ['a','--port','0'], ['a','--port','65536'], ['a','--port','NaN'], ['a','--port','1.5']]) assert.throws(() => parseArgs(args));
});
