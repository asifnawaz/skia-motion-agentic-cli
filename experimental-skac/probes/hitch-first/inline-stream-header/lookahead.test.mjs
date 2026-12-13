import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {parseHeader} from './container.mjs';
import {nextPreparation,parseWorkload} from './lookahead.mjs';
const original=parseHeader(fs.readFileSync(new URL('./example-scene.skms',import.meta.url)));
const hinted=parseHeader(fs.readFileSync(new URL('./example-scene-hints.skms',import.meta.url)));
const state={atMs:21850,available:new Set([0,1,2,3,4,5]),freeBytes:49152,playerIdle:true};
test('legacy files play without hints, and all packet identities remain unchanged',()=>{
 assert.equal(nextPreparation(original,state),null);
 assert.deepEqual(original.windows.map(w=>w.sha256),hinted.windows.map(w=>w.sha256));
});
test('Word Open offers work 583 ms before the burst, not on the display-critical path',()=>{
 const event=nextPreparation(hinted,state);
 assert.equal(event.atMs,22433);assert.equal(event.slackMs,583);assert.equal(event.glows,16);
 assert.equal(nextPreparation(hinted,{...state,finished:new Set([event.key])}),null);
 assert.equal(nextPreparation(hinted,{...state,atMs:22400}),null);
 assert.equal(nextPreparation(hinted,{...state,atMs:21400}),null);
});
test('never starts while busy or without all declared dependencies or under tight capacity',()=>{
 for(const tweak of [{playerIdle:false},{freeBytes:1},{available:new Set()},{available:new Set([4])}]){
  assert.equal(nextPreparation(hinted,{...state,...tweak}),null);
 }
});
test('rejects out of order, out of window and impossible advice without affecting the main index',()=>{
 const peak=[7,6,3,2,1];
 const ix=hinted.windows;
 for(const bogus of [[[peak,[4500,1,1]]], [[peak,[5,7,1]]], [[peak,[40,1,1],[20,2,1]]]]){
  assert.equal(parseWorkload(ix,[...bogus,...ix.slice(1).map(()=>[peak])]),null);
 }
});
test('lookahead can plan the next loaded window but rejects missing indirect prerequisites',()=>{
 const windows=[
   {ms:0,end:1000,b:10,requires:[]},
   {ms:1000,end:2000,b:10,requires:[0]},
   {ms:2000,end:3000,b:10,requires:[1]},
 ];
 const peak=[8,6,3,2,1];
 const workload=parseWorkload(windows,[[peak],[peak],[peak,[100,5,2]]]);
 const head={windows,workload};
 const s={...state,atMs:1740,available:new Set([1,2])};
 assert.equal(nextPreparation(head,s),null);
 s.available.add(0);
 assert.equal(nextPreparation(head,s).slackMs,360);
});
