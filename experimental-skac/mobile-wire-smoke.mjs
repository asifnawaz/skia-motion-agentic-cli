// Exercise the original Expo wire algorithm with Node host bindings and
// generated data. These bindings do not emulate Hermes or test Expo itself.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync, gzipSync} from 'node:zlib';
import {requestPacket} from './indexed/packet-request.mjs';

const original=readFileSync(new URL('./mobile/indexed-wire.js',import.meta.url),'utf8');
const imports=original.match(/^import .*;$/gm);
assert.equal(imports.length,4);
const factory=Function('gunzipSync','strFromU8','expoFetch','digest','CryptoDigestAlgorithm','requestPacket',
  original.replace(/^import .*;$/gm,'').replace('export async function openWire','async function openWire')+'\nreturn openWire;');
const hash=b=>createHash('sha256').update(b).digest();
const pack=p=>gzipSync(JSON.stringify(p));
let seed=112358;
const filler=()=>Buffer.from(Array.from({length:42000},()=>{
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed>>>24;
})).toString('base64');
const chunks=Array.from({length:10},(_,i)=>pack({
  ...(i===0?{base:[{schema:'skac.asset/1',name:'Synthetic'},100,100,{schema:'skac.machine/1'}]}:{}),
  add:{[i]:{kind:'ellipse',x:i,y:2,width:1,height:2,fill:'#EEEEEE'}},
  n:i?[0,i]:[0], c:{index:i},layers:[],clips:{},unusedSyntheticPadding:filler()
}));
const windows=chunks.map((b,i)=>({i,ms:4500*i,end:Math.min((i+1)*4500,44600),requires:i?[0]:[],
  sha256:hash(b).toString('hex'),b:b.length}));
const index=pack({schema:'skac.stream-probe/1',base:0,fps:30,windows});
const requests=[];
async function fakeFetch(url,{signal}){
  signal.throwIfAborted();
  const u=new URL(url);assert.equal(u.hostname,'127.0.0.1');
  if(u.pathname==='/index.gz')return new Response(index);
  const i=Number(u.pathname.match(/^\/chunk-(\d+)\.gz$/)[1]);
  requests.push(i);return new Response(chunks[i]);
}
const openWire=factory(b=>gunzipSync(b,{maxOutputLength:8*1024*1024}),b=>b.toString('utf8'),
  fakeFetch,async(_,b)=>hash(b),{SHA256:'sha256'},requestPacket);
const ctl=new AbortController(),wire=await openWire(ctl.signal);
for(const i of [0,1,2,3,4,5,6,7,8,9,1]){
  const json=JSON.parse(await wire.asset(i,'check',0));
  assert.equal(json.channels.index,i);
  assert.equal(json.artboard.nodes.at(-1).x,i);
  assert.ok(wire.stats().retained<=192*1024);
}
assert.equal(requests.filter(i=>i===1).length,2,'evicted early window should reload');
assert.deepEqual(requests.slice(0,10),windows.map(w=>w.i),'the linear pass should read each packet once');
// The final forward-only planning horizon can evict even packet zero.
// Seeking back may reload it; this is not a pinned-index cache.
assert.ok(requests.filter(i=>i===0).length<=2);
assert.ok(wire.stats().peak<=192*1024);
console.log('Bounded synthetic Expo wire (Node adapters only):',wire.stats());
ctl.abort();
await assert.rejects(wire.asset(2,'check',0),{name:'AbortError'});
