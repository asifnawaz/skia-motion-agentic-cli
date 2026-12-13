import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { createDecodedCache } from './decoded-cache.mjs';
const root = process.argv[2];
const parse = b => JSON.parse(gunzipSync(b).toString('utf8'));
const index = parse(readFileSync(root + '/index.json.gz'));
const raw = index.windows.map((_, i) => readFileSync(root + '/chunk-' + i + '.json.gz'));
const needed = index.windows.map(w => new Set([0,...w.requires,w.i]));
const closedRanges = [[0,9],[4,8],[6,9],[9,9]];
function one(opts,cache) {
  const [from,to]=opts, result=[];
  let checksum=0,count=0;
  const b=performance.now();
  for (let window=from;window<=to;window++) {
    const assembled = [];
    for (const id of needed[window]) {
      const value = cache ? cache.read(id, raw[id], window, parse) : parse(raw[id]);
      assembled.push(value);
      checksum+=Object.keys(value.add).length;count++;
    }
    result.push(assembled);
  }
  return { result, elapsed:performance.now()-b, count,checksum };
}
for (const range of closedRanges) {
  const cache=createDecodedCache(needed);
  const a=one(range), c=one(range,cache);
  assert.deepStrictEqual(a.result,c.result);
  assert.equal(a.checksum,c.checksum);
  assert.equal(cache.stats().parses+cache.stats().hits,a.count);
  assert(cache.stats().peak<=384*1024);
}
const c=createDecodedCache(needed); c.read(0,raw[0],0,parse); c.read(0,raw[0],1,parse);
assert.equal(c.stats().hits,1);
c.read(0,Buffer.from(raw[0]),1,parse);
assert.equal(c.stats().hits,1); assert.equal(c.stats().parses,2);
c.forget(0); assert.equal(c.stats().used,0);
assert.throws(()=>createDecodedCache(needed,-1),RangeError);
const times=[[],[]];
for(let i=0;i<50;i++){
  for(const opt of i%2?[1,0]:[0,1]) times[opt].push(one(closedRanges[0],opt?createDecodedCache(needed):null).elapsed);
}
const p=(xs,q)=>Number(xs.sort((a,b)=>a-b)[Math.floor((xs.length-1)*q)].toFixed(3));
const final=createDecodedCache(needed);
const v=one(closedRanges[0],final);
console.log(JSON.stringify({pairs:50,identicalRanges:closedRanges,baseline:{parses:v.count,p50Ms:p(times[0],.5),p95Ms:p(times[0],.95)},candidate:{...final.stats(),p50Ms:p(times[1],.5),p95Ms:p(times[1],.95)}},null,2));
