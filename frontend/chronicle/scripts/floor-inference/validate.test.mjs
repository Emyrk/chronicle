import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

function triangle(quantized = false) {
  const bin = Buffer.alloc(quantized ? 24 : 44);
  const vertices = [0,0,0, 8,0,0, 0,0,8];
  vertices.forEach((v,i) => quantized ? bin.writeUInt16LE(v ? 65535 : 0,i*2) : bin.writeFloatLE(v,i*4));
  const indexOffset = quantized ? 18 : 36;
  [0,2,1].forEach((v,i)=>bin.writeUInt16LE(v,indexOffset+i*2));
  const json = {
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{children:[1]},{mesh:0,translation:[10,-2,-10],...(quantized?{scale:[8,8,8]}:{})}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:indexOffset},{buffer:0,byteOffset:indexOffset,byteLength:6}],
    accessors:[{bufferView:0,componentType:quantized?5123:5126,normalized:quantized,count:3,type:'VEC3',min:[0,0,0],max:quantized?[65535,0,65535]:[8,0,8]}, {bufferView:1,componentType:5123,count:3,type:'SCALAR'}],
    ...(quantized?{extensionsUsed:['KHR_mesh_quantization'],extensionsRequired:['KHR_mesh_quantization']}:{})
  };
  const text=Buffer.from(JSON.stringify(json)), padded=Buffer.alloc(Math.ceil(text.length/4)*4,0x20);text.copy(padded);
  const glb=Buffer.alloc(28+padded.length+bin.length);
  glb.writeUInt32LE(0x46546c67,0);glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);
  glb.writeUInt32LE(padded.length,12);glb.writeUInt32LE(0x4e4f534a,16);padded.copy(glb,20);
  glb.writeUInt32LE(bin.length,20+padded.length);glb.writeUInt32LE(0x004e4942,24+padded.length);bin.copy(glb,28+padded.length);
  return glb;
}

async function extract(t, bytes) {
  const directory=await mkdtemp(resolve(process.env.XUM_SCRATCH_DIR??tmpdir(),'floor-validator-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const mesh={path:'3d/synthetic.glb',frame:'wow-yup-mirrored-x'};
  const fixture={datasetID:'synthetic',mapID:309,geometry:[{floor:1,path:mesh.path,sha256:createHash('sha256').update(bytes).digest('hex')}],labels:[],options:{evidenceWindowMs:2000,continuityMs:15000,lookaheadMs:5000},zToleranceYards:3};
  const inputs={'manifest.json':JSON.stringify({instances:[{mapID:309,floors:[{floor:1,mesh}]}]}),'instance.json':JSON.stringify({dataset_id:'synthetic',position_coordinate_space:'world',encounters:[],players:{}}),'positions.bin':Buffer.alloc(0),'floor-1.glb':bytes,'fixture.json':JSON.stringify(fixture)};
  await Promise.all(Object.entries(inputs).map(([name,data])=>writeFile(resolve(directory,name),data)));
  const result=spawnSync(process.execPath,['--experimental-strip-types',fileURLToPath(new URL('./validate.mjs',import.meta.url)),directory,resolve(directory,'fixture.json')],{encoding:'utf8'});
  // No labels means the diagnostic gate deliberately fails, after artifact generation.
  assert.equal(result.status,2,result.stderr);
  const descriptor=JSON.parse(await readFile(resolve(directory,'floor-support-descriptor.json'),'utf8'));
  assert.equal(descriptor.validated,false);
  const artifact=JSON.parse(await readFile(resolve(directory,descriptor.path),'utf8'));
  const positions=Buffer.from(artifact.floors[0].positions,'base64');
  return {artifact, values:Array.from({length:positions.length/4},(_,i)=>positions.readFloatLE(i*4))};
}

test('floor validator floats normalized POSITION before negative world transforms',async t=>{
  const original=await extract(t,triangle());
  const quantized=await extract(t,triangle(true));
  assert.deepEqual(quantized.values,original.values);
  assert.deepEqual(quantized.values,[10,-2,-10,18,-2,-10,10,-2,-2]);
});

// Synthetic triangle above, encoded once with gltfpack@0.24.0 -cc -kn -km -noq.
const meshoptTriangle=Buffer.from('Z2xURgIAAAB0BAAADAQAAEpTT057ImFzc2V0Ijp7InZlcnNpb24iOiIyLjAiLCJnZW5lcmF0b3IiOiJnbHRmcGFjayAwLjI0In0sImV4dGVuc2lvbnNVc2VkIjpbIkVYVF9tZXNob3B0X2NvbXByZXNzaW9uIl0sImV4dGVuc2lvbnNSZXF1aXJlZCI6WyJFWFRfbWVzaG9wdF9jb21wcmVzc2lvbiJdLCJidWZmZXJzIjpbeyJieXRlTGVuZ3RoIjo3Nn0seyJieXRlTGVuZ3RoIjo0NCwiZXh0ZW5zaW9ucyI6eyJFWFRfbWVzaG9wdF9jb21wcmVzc2lvbiI6eyJmYWxsYmFjayI6dHJ1ZX19fV0sImJ1ZmZlclZpZXdzIjpbeyJidWZmZXIiOjEsImJ5dGVPZmZzZXQiOjAsImJ5dGVMZW5ndGgiOjM2LCJieXRlU3RyaWRlIjoxMiwidGFyZ2V0IjozNDk2MiwiZXh0ZW5zaW9ucyI6eyJFWFRfbWVzaG9wdF9jb21wcmVzc2lvbiI6eyJidWZmZXIiOjAsImJ5dGVPZmZzZXQiOjAsImJ5dGVMZW5ndGgiOjU2LCJieXRlU3RyaWRlIjoxMiwibW9kZSI6IkFUVFJJQlVURVMiLCJjb3VudCI6M319fSx7ImJ1ZmZlciI6MSwiYnl0ZU9mZnNldCI6MzYsImJ5dGVMZW5ndGgiOjYsInRhcmdldCI6MzQ5NjMsImV4dGVuc2lvbnMiOnsiRVhUX21lc2hvcHRfY29tcHJlc3Npb24iOnsiYnVmZmVyIjowLCJieXRlT2Zmc2V0Ijo1NiwiYnl0ZUxlbmd0aCI6MTgsImJ5dGVTdHJpZGUiOjIsIm1vZGUiOiJUUklBTkdMRVMiLCJjb3VudCI6M319fV0sImFjY2Vzc29ycyI6W3siYnVmZmVyVmlldyI6MCwiYnl0ZU9mZnNldCI6MCwiY29tcG9uZW50VHlwZSI6NTEyNiwiY291bnQiOjMsInR5cGUiOiJWRUMzIiwibWluIjpbMCwwLDBdLCJtYXgiOls4LDAsOF19LHsiYnVmZmVyVmlldyI6MSwiYnl0ZU9mZnNldCI6MCwiY29tcG9uZW50VHlwZSI6NTEyMywiY291bnQiOjMsInR5cGUiOiJTQ0FMQVIifV0sIm1lc2hlcyI6W3sicHJpbWl0aXZlcyI6W3siYXR0cmlidXRlcyI6eyJQT1NJVElPTiI6MH0sImluZGljZXMiOjF9XX1dLCJub2RlcyI6W3siY2hpbGRyZW4iOlsxXX0seyJ0cmFuc2xhdGlvbiI6WzEwLC0yLC0xMF0sIm1lc2giOjB9XSwic2NlbmVzIjpbeyJub2RlcyI6WzBdfV0sInNjZW5lIjowfSAgTAAAAEJJTgCgAAAAAQwAAACCAAAAAAAAAAE8AAAAgoEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOHwAHaHVmd4qYZliWiYAWkAAAAA','base64');

test('floor validator decodes required meshopt compression',async t=>{
  const {values}=await extract(t,meshoptTriangle);
  assert.equal(values.length,9);
  assert.deepEqual([...values].sort((a,b)=>a-b),[-10,-10,-2,-2,-2,-2,10,10,18]);
});
