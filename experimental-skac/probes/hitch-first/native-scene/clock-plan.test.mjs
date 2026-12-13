import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePassiveClockPlan,passiveLocalMs} from './clock-plan.mjs';
function data(){
 return {machine:{layers:[
  {entry:'a',states:{a:{clip:'once'}}},
  {entry:'b',states:{b:{clip:'loop',loop:'loop',speed:.5}}}
 ]}, clips:{once:{ms:60,tracks:{a:[[0,0],[60,11]],shared:[[0,0],[60,5]]}},
  loop:{ms:40,tracks:{shared:[[0,12],[40,30]],b:[[0,3],[40,0]]}}}};
}
test('one compact track per channel; final writer wins',()=>{
 const p=compilePassiveClockPlan(data());
 assert.deepEqual(p.names,['a','shared','b']);
 assert.deepEqual(p.keys,[0,0,0,60,11,0,0,12,0,40,30,0,0,3,0,40,0,0]);
 assert.deepEqual(p.offsets,[0,2,4,6]);assert.deepEqual(p.rates,[1,.5,.5]);assert.deepEqual(p.modes,[0,1,1]);
});
test('preserves wrap, clamp and turning points',()=>{
 assert.equal(passiveLocalMs(80,40,.5,1),0);
 assert.equal(passiveLocalMs(100,40,.5,1),10);
 assert.equal(passiveLocalMs(130,40,1,0),40);
 assert.equal(passiveLocalMs(50,40,1,2),30);
 assert.equal(passiveLocalMs(80,40,1,2),0);
 assert.equal(passiveLocalMs(5,0,.5,1),0);
});
test('declines dynamic state, mutations, and invalid keys',()=>{
 for(const edit of [
  a=>a.machine.layers[0].clock='custom',
  a=>a.machine.layers[0].states.a.on_enter=[{set:'x',to:1}],
  a=>a.machine.layers[0].states.foo={clip:'once'},
  a=>a.clips.loop.tracks.b=[[40,0],[20,1]]
 ]){
  const a=data();edit(a);assert.ok(compilePassiveClockPlan(a).reason);
 }
});
