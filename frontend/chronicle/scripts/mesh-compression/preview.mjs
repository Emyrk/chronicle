#!/usr/bin/env node
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function parseArgs(args) {
  if (![1, 3].includes(args.length) || (args.length === 3 && args[1] !== '--port')) throw new Error('Usage: node preview.mjs EXTERNAL_DIRECTORY [--port 4174]');
  const port = args.length === 3 ? Number(args[2]) : 4174;
  if ((args.length === 3 && !/^\d+$/.test(args[2])) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  return { directory: args[0], port };
}

export async function createPreview(directory) {
  const root = await realpath(directory);
  async function asset(name) {
    if (typeof name !== 'string' || basename(name) !== name || name.includes('\\')) throw new Error('Review assets must be direct filenames');
    const path = await realpath(resolve(root, name));
    if (dirname(path) !== root || !(await stat(path)).isFile()) throw new Error('Review asset escapes directory or is not a file');
    return path;
  }
  let configs;
  try { configs = JSON.parse(await readFile(resolve(root, 'review.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!configs) {
    configs = [];
    for (const report of (await readdir(root)).filter(n => n.endsWith('-report.json')).sort()) {
      const prefix = report.slice(0, -'-report.json'.length);
      const candidate = `${prefix}-compressed.glb`;
      let original = `${prefix}-original.glb`;
      try {
        await asset(candidate);
        try { await asset(original); }
        catch { original = `${prefix.replace(/-noq$/, '')}-original.glb`; await asset(original); }
        configs.push({ name: prefix, original, candidate, report });
      } catch { /* Ignore incomplete pairs, such as interrupted experiments. */ }
    }
  }
  if (!Array.isArray(configs) || !configs.length) throw new Error('No complete review pairs found');
  const routes = new Map();
  const pairs = [];
  for (const [i, config] of configs.entries()) {
    const entry = { name: String(config.name ?? `Map ${i + 1}`) };
    for (const kind of ['original', 'candidate', 'report']) {
      const path = await asset(config[kind]);
      const url = `/assets/${i}/${kind}`;
      routes.set(url, { path, type: kind === 'report' ? 'application/json' : 'model/gltf-binary' });
      entry[kind] = url;
      if (kind !== 'report') entry[`${kind}Bytes`] = (await stat(path)).size;
    }
    pairs.push(entry);
  }
  const threeRoot = resolve(dirname(fileURLToPath(import.meta.resolve('three'))), '..');
  for (const name of ['build/three.module.js', 'build/three.core.js', 'examples/jsm/loaders/GLTFLoader.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/utils/BufferGeometryUtils.js', 'examples/jsm/utils/SkeletonUtils.js', 'examples/jsm/libs/meshopt_decoder.module.js']) {
    routes.set(`/three/${name}`, { path: resolve(threeRoot, name), type: 'text/javascript' });
  }
  return createServer((req, res) => {
    // Exact route matching, without URL decoding or path normalization.
    const path = req.url?.split('?')[0];
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) { res.writeHead(403).end(); return; }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (path === '/' || path === '/api/pairs') {
      res.setHeader('Content-Type', path === '/' ? 'text/html; charset=utf-8' : 'application/json');
      res.end(req.method === 'HEAD' ? undefined : path === '/' ? HTML : JSON.stringify(pairs)); return;
    }
    const route = routes.get(path);
    if (!route) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', route.type);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(route.path);
    stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}

const HTML = String.raw`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mesh compression review</title><link rel="icon" href="data:,">
<style>body{margin:0;background:#20242a;color:#eee;font:14px system-ui}header{padding:12px}select,button{margin:0 8px;padding:5px}#views{display:flex;height:75vh}.view{width:50%;position:relative;min-width:0}.label{position:absolute;top:8px;left:10px;pointer-events:none;background:#20242acc;padding:4px}canvas{display:block;width:100%;height:100%}pre{white-space:pre-wrap;margin:12px}p{margin:8px 0}#metrics{display:flex;flex-wrap:wrap;gap:8px 22px;margin:12px 0 0}#metrics div{border-left:2px solid #59616d;padding-left:10px}#metrics dt{font-size:11px;color:#b7bec8}#metrics dd{margin:3px 0;font-variant-numeric:tabular-nums}#metrics .pass{color:#9ce3ac}#metrics .fail{color:#ffae98}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script></head><body><header><strong>Mesh compression review</strong><select id="maps"></select><button id="frame">Frame map</button><span id="status">Loading...</span><p>Drag either view to orbit, scroll to zoom, right-drag to pan. Original left, candidate right. Approval is not recorded here; state it in chat.</p><dl id="metrics" aria-live="polite"></dl><p><label><input id="differences" type="checkbox" checked> Show differences</label><select id="difference" aria-label="Sampled difference"></select><button id="focus-difference" disabled>Focus difference</button><span id="difference-info"></span></p></header><div id="views"><div class="view" id="left"><span class="label">Original</span></div><div class="view" id="right"><span class="label">Candidate</span></div></div><pre id="summary"></pre>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const status = document.querySelector('#status'), summary = document.querySelector('#summary'), select = document.querySelector('#maps');
const metrics = document.querySelector('#metrics');
function showMetrics(pair, report) {
  const yards = value => Number.isFinite(value) ? value.toFixed(4)+' yd' : 'N/A';
  const count = value => Number.isFinite(value) ? value.toLocaleString() : 'N/A';
  const rows = [
    ['Size', (pair.originalBytes/1e6).toFixed(2)+' → '+(pair.candidateBytes/1e6).toFixed(2)+' MB', 'Original → candidate, decimal megabytes.'],
    ['Saved', (100*(1-pair.candidateBytes/pair.originalBytes)).toFixed(1)+'%', 'Reduction in download size.'],
    ['Numerical checks', report.acceptable ? 'PASS' : 'FAIL', 'Sampled gates only, not visual approval.'],
    ['Median floor Δ', yards(report.medianAbsDy), 'Median absolute height difference on shared floor hits.'],
    ['99th percentile Δ', yards(report.p99AbsDy), '99% of shared floor hits differ by no more than this.'],
    ['Worst floor Δ', yards(report.maxAbsDy), 'Largest sampled difference; edge shifts can cause a ray to hit a lower floor.'],
    ['Lost / gained hits', count(report.lostHits)+' / '+count(report.gainedHits), 'Original-only / candidate-only floor hits.'],
    ['Coverage changed', Number.isFinite(report.coverageChangeFraction) ? (100*report.coverageChangeFraction).toFixed(4)+'%' : 'N/A', 'Lost plus gained hits as a fraction of rays hitting either model.'],
    ['Hits > 0.5 yd Δ', count(report.overHalfYard), 'Shared hits with an absolute height difference greater than half a yard.'],
    ['Bounds Δ', yards(report.boundsMaxDelta), 'Largest bounding-box coordinate difference.'],
  ];
  metrics.replaceChildren(...rows.map(([label,value,explanation]) => {
    const item=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    item.title=explanation;dt.textContent=label;dd.textContent=value;
    if(label==='Numerical checks')dd.className=report.acceptable?'pass':'fail';
    item.append(dt,dd);return item;
  }));
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const views = ['left','right'].map(id => {
  const host = document.getElementById(id), renderer = new THREE.WebGLRenderer({ antialias:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio,2)); host.append(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x626970);
  scene.add(new THREE.AmbientLight(0xffffff, 1.8));
  const light = new THREE.DirectionalLight(0xffffff, 2.5); light.position.set(1,2,1); scene.add(light);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100000);
  const controls = new OrbitControls(camera, renderer.domElement);
  return { host, renderer, scene, camera, controls, model:null };
});
let syncing = false;
for (const source of views) source.controls.addEventListener('change', () => {
  if(syncing) return; syncing=true;
  for(const target of views) if(target!==source) {
    target.camera.position.copy(source.camera.position); target.camera.quaternion.copy(source.camera.quaternion);
    target.camera.near=source.camera.near; target.camera.far=source.camera.far; target.camera.updateProjectionMatrix();
    target.controls.target.copy(source.controls.target); target.controls.update();
  }
  syncing=false;
});
let bounds = new THREE.Box3();
const showDifferences=document.querySelector('#differences'), differenceSelect=document.querySelector('#difference'), focusDifference=document.querySelector('#focus-difference'), differenceNote=document.querySelector('#difference-info');
let differences=[];
const markerGroups=views.map(v=>{const group=new THREE.Group();v.scene.add(group);return group;});
function clearDifferences() {
  for(const group of markerGroups) {
    group.traverse(n=>{n.geometry?.dispose();if(n.material)n.material.dispose();});
    group.clear();
  }
  differences=[];differenceSelect.replaceChildren();focusDifference.disabled=true;differenceNote.textContent='';
}
showDifferences.onchange=()=>{for(const group of markerGroups)group.visible=showDifferences.checked;};
function showDifferenceMarkers(report) {
  clearDifferences();
  differences=[...(report.outliers??[]).slice(0,20).map(d=>({...d,kind:'height'})),...(report.coverageOutliers??[]).slice(0,20).map(d=>({...d,kind:d.originalY===null?'gained':'lost'}))]
    .filter(d=>Number.isFinite(d.x)&&Number.isFinite(d.z)&&(Number.isFinite(d.originalY)||Number.isFinite(d.compressedY)));
  const radius=Math.min(2,Math.max(0.35,bounds.getSize(new THREE.Vector3()).length()/1500));
  differences.forEach((d,index)=>{
    const option=document.createElement('option');option.value=index;option.textContent=(index+1)+': '+d.kind+' at '+d.x.toFixed(1)+', '+d.z.toFixed(1);differenceSelect.append(option);
    const color=d.kind==='height'?0xffbf47:d.kind==='lost'?0xff4c4c:0x42e8ef;
    views.forEach((v,i)=>{
      const y=i===0?d.originalY:d.compressedY;
      if(Number.isFinite(y)){
        const marker=new THREE.Mesh(new THREE.SphereGeometry(radius,12,8),new THREE.MeshBasicMaterial({color,depthTest:false,depthWrite:false}));
        marker.position.set(d.x,y,d.z);marker.renderOrder=1000;markerGroups[i].add(marker);
      }
      if(d.kind==='height'&&Number.isFinite(d.originalY)&&Number.isFinite(d.compressedY)){
        const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(d.x,d.originalY,d.z),new THREE.Vector3(d.x,d.compressedY,d.z)]);
        const line=new THREE.Line(geometry,new THREE.LineBasicMaterial({color,depthTest:false,depthWrite:false}));line.renderOrder=1000;markerGroups[i].add(line);
      }
    });
  });
  for(const group of markerGroups)group.visible=showDifferences.checked;
  focusDifference.disabled=!differences.length;
  differenceNote.textContent=differences.length?'Amber: height >0.5 yd. Red: lost. Cyan: gained. First 20 examples each, not exhaustive.':'No >0.5 yd / coverage examples in this report.';
}
focusDifference.onclick=()=>{
  const d=differences[Number(differenceSelect.value)];if(!d)return;
  const heights=[d.originalY,d.compressedY].filter(Number.isFinite);
  const target=new THREE.Vector3(d.x,heights.reduce((a,b)=>a+b,0)/heights.length,d.z);
  const source=views[0],direction=source.camera.position.clone().sub(source.controls.target);
  if(direction.lengthSq()===0)direction.set(1,1,1);
  direction.normalize();
  const distance=Math.max(25,Math.min(60,(Math.max(...heights)-Math.min(...heights))*1.5));
  for(const v of views){v.controls.target.copy(target);v.camera.position.copy(target).addScaledVector(direction,distance);v.camera.near=0.1;v.camera.updateProjectionMatrix();v.controls.update();}
};
function frame() {
  if(bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
  const radius=Math.max(size.length()/2,1);
  const aspect=Math.min(...views.map(v=>v.host.clientWidth/Math.max(1,v.host.clientHeight)));
  const distance=radius/Math.sin(Math.atan(Math.tan(THREE.MathUtils.degToRad(25))*Math.min(1,aspect)))*1.15;
  const v=views[0]; v.controls.target.copy(center);
  v.camera.near=Math.max(0.1,radius/10000); v.camera.far=distance+radius*10; v.camera.updateProjectionMatrix();
  v.camera.position.copy(center).add(new THREE.Vector3(1,1,1).normalize().multiplyScalar(distance)); v.controls.update();
}
document.querySelector('#frame').onclick=frame;
new ResizeObserver(()=>{for(const v of views){ const w=v.host.clientWidth,h=v.host.clientHeight;v.renderer.setSize(w,h,false);v.camera.aspect=w/Math.max(1,h);v.camera.updateProjectionMatrix(); }}).observe(document.querySelector('#views'));
function dispose(root) { root.traverse(n=>{ if(!n.isMesh)return;n.geometry.dispose();for(const m of (Array.isArray(n.material)?n.material:[n.material])) { for(const value of Object.values(m))if(value?.isTexture)value.dispose();m.dispose(); } }); }
let generation=0;
async function load(pair) {
  const token=++generation;status.textContent='Loading '+pair.name+'...';summary.textContent='';metrics.replaceChildren();clearDifferences();
  try {
    const [original,candidate,report] = await Promise.all([loader.loadAsync(pair.original),loader.loadAsync(pair.candidate),fetch(pair.report).then(r=>{if(!r.ok)throw new Error('Report unavailable');return r.json();})]);
    if(token!==generation){dispose(original.scene);dispose(candidate.scene);return;}
    bounds.makeEmpty();
    [original,candidate].forEach((gltf,i)=>{
      const v=views[i];if(v.model){v.scene.remove(v.model);dispose(v.model);}
      for(const child of gltf.scene.children)child.position.set(0,0,0);
      v.model=gltf.scene;v.scene.add(v.model);v.model.updateMatrixWorld(true);bounds.union(new THREE.Box3().setFromObject(v.model,true));
    });
    frame();status.textContent=pair.name+' ready';
    const saved=pair.originalBytes-pair.candidateBytes;
    showMetrics(pair,report);showDifferenceMarkers(report);
    summary.textContent=JSON.stringify({originalBytes:pair.originalBytes,candidateBytes:pair.candidateBytes,savedBytes:saved,savedPercent:100*saved/pair.originalBytes,acceptable:report.acceptable,medianAbsDy:report.medianAbsDy,p99AbsDy:report.p99AbsDy,maxAbsDy:report.maxAbsDy,boundsMaxDelta:report.boundsMaxDelta,coverageChangeFraction:report.coverageChangeFraction,lostHits:report.lostHits,gainedHits:report.gainedHits,overHalfYard:report.overHalfYard,triangles:report.triangles,failures:report.failures},null,2);
  } catch(e){if(token===generation)status.textContent='Failed: '+e.message;}
}
function render(){requestAnimationFrame(render);for(const v of views)v.renderer.render(v.scene,v.camera);}render();
try {
 const response=await fetch('/api/pairs');if(!response.ok)throw new Error('Map list unavailable');const pairs=await response.json();
 pairs.forEach((pair,i)=>{const option=document.createElement('option');option.value=i;option.textContent=pair.name;select.append(option);});
 select.onchange=()=>load(pairs[Number(select.value)]);await load(pairs[0]);
} catch(e){status.textContent='Failed: '+e.message;}
</script></body></html>`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { directory, port } = parseArgs(process.argv.slice(2));
    const server = await createPreview(directory);
    server.on('error', error => { console.error(error.message); process.exitCode = 1; });
    server.listen(port, '127.0.0.1', () => console.log(`Review at http://127.0.0.1:${port} (Ctrl+C to stop)`));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
