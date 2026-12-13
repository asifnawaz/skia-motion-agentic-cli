import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {indexedPlayer,byteWindowStore,preparedScope} from './indexed-player.mjs';
const [repo,fixtures]=process.argv.slice(2);
const {assetRuntime}=await import(pathToFileURL(repo+'/src/asset-runtime.js'));
const runtime=assetRuntime();
let wireBytes=0,reads=0;
const load=name=>{const b=fs.readFileSync('wire/'+name);wireBytes+=b.length;reads++;return b;};
const reference=Array.from({length:10},(_,i)=>runtime.parseAsset(fs.readFileSync(fixtures+'/chunk-'+(i*4500)+'.skmotion')));
const cap=192*1024, player=indexedPlayer({load,limit:cap});
const expectedNodeToId=new Map(),expectedIdToNode=new Map();
function crosscheck(n,ids){
 const shape=JSON.stringify(n),id=ids.get(n);
 assert.ok(Number.isInteger(id));
 if(expectedNodeToId.has(shape))assert.equal(expectedNodeToId.get(shape),id);
 if(expectedIdToNode.has(id))assert.equal(expectedIdToNode.get(id),shape);
 expectedNodeToId.set(shape,id);expectedIdToNode.set(id,shape);
 for(const child of n.children??[])crosscheck(child,ids);
}
let count=0,seed=23;
const targets=[0,4499.99,4500,9000,4500,0,44600,44599.99,...Array.from({length:40},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32*44600;})];
for(const t of targets) {
 const res=player.seek(t);assert.equal(res.i,Math.min(9,Math.floor(t/4500)));
 assert.deepEqual(runtime.parseAssetSource(JSON.stringify(res.asset)),reference[res.i]);
 for(const n of res.asset.artboard.nodes)crosscheck(n,res.drawingIds);
 assert.ok(player.stats().retained<=cap);count++;
}
const stats=player.stats();player.dispose();
assert.equal(player.stats().retained,0);
assert.throws(()=>player.seek(4500),/disposed/);
const another=indexedPlayer({limit:cap,load(name){
 const bytes=load(name);
 if(name==='chunk-6.json.gz')return Buffer.from(bytes).fill(0,20,23);
 return bytes;
}});
assert.throws(()=>another.seek(27000),/bad chunk 6/);
another.dispose();

const big=new Uint8Array(8*1024*1024), view=big.subarray(0,65536);
const store=byteWindowStore({limit:65536,load:()=>view});
const copied=store.get('tiny');assert.equal(copied.buffer.byteLength,65536);
assert.notEqual(copied.buffer,big.buffer);assert.equal(store.stats().retained,65536);
store.get('other');assert.equal(store.stats().retained,65536);store.clear();assert.equal(store.stats().retained,0);

const a=Object.freeze({font:'A',width:300,image:'A'}), b=Object.freeze({font:'B',width:120,image:'B'});
const scope=preparedScope(),parallel=preparedScope();scope.bind(a);parallel.bind(a);
const idA=scope.identity(17,'text'), idParallel=parallel.identity(17,'text');
assert.notEqual(idParallel,idA);
scope.bind(a);assert.equal(scope.identity(17,'text'),idA);
scope.bind(b);assert.notEqual(scope.identity(17,'text'),idA);
assert.equal(scope.identity(17,'mesh'),null);assert.equal(scope.identity(17,'image'),null);
scope.bind(a);assert.notEqual(scope.identity(17,'text'),idA);
scope.dispose();assert.throws(()=>scope.identity(17,'text'),/not bound/);
parallel.dispose();
console.log(JSON.stringify({exactSeeks:count,stableIds:expectedNodeToId.size,cap,wireBytes,reads,...stats,afterDisposeBytes:player.stats().retained,backingViewTest:'64 KiB copy rather than retaining 8 MiB',scopeTest:'A→B→A and parallel owner isolated; heavy image/mesh handles bypass identity'},null,2));
