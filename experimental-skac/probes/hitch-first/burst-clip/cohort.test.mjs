import test from 'node:test';
import assert from 'node:assert/strict';
import {fadeCohorts} from './cohort.mjs';
const samples=(...counts)=>counts.map(candidates=>({candidates}));
test('remains enabled through a falling fade and stops at the first clean pose',()=>{
  assert.deepEqual(fadeCohorts(samples(0,0,10,8,2,1,0,10,9,0)),[[2,6],[7,9]]);
});
test('rejects partial or overlong fades instead of causing a mid-fade transition',()=>{
  assert.deepEqual(fadeCohorts(samples(0,10,9,8,7,0),{maxFrames:3}),[]);
  assert.deepEqual(fadeCohorts(samples(0,10,6)),[]);
});
test('does not schedule a low or gradual increase',()=>{
  assert.deepEqual(fadeCohorts(samples(0,2,4,5,7,9,10,2,0)),[]);
});
test('rejects invalid counts and invalid cap',()=>{
  assert.throws(()=>fadeCohorts(samples(0,-1,1)));
  assert.throws(()=>fadeCohorts(samples(0,10,0),{maxFrames:0}));
});
