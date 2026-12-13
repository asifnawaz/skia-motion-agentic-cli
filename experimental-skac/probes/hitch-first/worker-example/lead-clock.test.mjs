import test from 'node:test';
import assert from 'node:assert/strict';
import {leadClock,cadenceMs as period} from './lead-clock.mjs';
const base=20_000,end=32_100;
const clock=(elapsed,last=base,held=null,queue=0,ready=true)=>
 leadClock(elapsed,base,end,last,held,queue,27,ready);
test('future pose can be prepared but not submitted early',()=>{
 const next=base+period;
 assert.equal(clock(10).record,next);
 assert.equal(clock(30,base,next).release,false);
 assert.equal(clock(34,base,next).release,true);
});
test('no future preparation until the actual chunk exists',()=>{
 assert.equal(clock(10,base,null,0,false).record,null);
 assert.equal(clock(34,base,null,0,false).record,base+period);
});
test('one held recording and bounded queue',()=>{
 assert.equal(clock(100,base,base+period,2).release,false);
 assert.equal(clock(100,base,null,2).record,null);
 assert.equal(clock(100,base,base+period,1).record,null);
});
test('exact end stays capped and is never released early',()=>{
 assert.equal(clock(12100,end-period).record,end);
 assert.equal(clock(12099,end-period,end).release,false);
 assert.equal(clock(12101,end-period,end).release,true);
});
