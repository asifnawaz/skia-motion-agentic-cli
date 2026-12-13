import assert from 'node:assert/strict';
import test from 'node:test';
import {packArtboard,unpackArtboard} from './artboard-wire.mjs';
test('retains native objects, numeric and field identity, and literal tag-like names',()=>{
 const handle={nonSerializable:true};
 const input={a:undefined,b:['h',0],c:handle,n:-0,p:Object.fromEntries([['__proto__',{v:3}]])};
 const capsule=packArtboard(input,x=>x===handle);
 const roundtrip=unpackArtboard(capsule);
 assert.deepEqual(roundtrip,input);
 assert.equal(roundtrip.c,handle);
 assert.ok(Object.is(roundtrip.n,-0));
 assert.ok(Object.hasOwn(roundtrip.p,'__proto__'));
 assert.equal(Object.getPrototypeOf(roundtrip.p),Object.prototype);
});
test('unsafe or overly large graph stays on existing handoff',()=>{
 const p={}; p.self=p;
 const q=[1]; q.length=2;
 const r={a:{}};r.b=r.a;
 for(const input of [p,q,r,{v:NaN},{v:()=>1}, {v:'x'.repeat(1024*1024)}]){
  assert.equal(packArtboard(input,()=>false),undefined);
 }
});
