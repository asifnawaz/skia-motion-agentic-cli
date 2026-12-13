const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const body=fs.readFileSync(path.join(__dirname,'vote.preroll.js'),'utf8');
const source=body.slice(body.indexOf('function pump(gen){'),body.indexOf('function App(){'));
const make=Function('globalThis','performance','setTimeout','END','FIRST','STARTS','windowAt','drawMotionPose','sampleAudioMotionTimeline','scheduleOnRN','BG','__SKAC_PREROLL_CLOCK__',source+'\nreturn {pump,workerStart};');
function setup(preroll){
 let now=1000, pending=0, events=[],draws=[];
 const context={
   __skacTestWorker:{gen:1,active:false,slots:{0:{timeline:{},asset:{clips:[],drawing:{}}}},report:null,
    ctx:{width:128,height:128,get pendingFrames(){return pending;},beginRecording(){return{clear(){}};},
      finishRecording(){return{};},submit(){pending=1;}}
   }
 };
 const f=make(context,{now:()=>now},()=>{},44600,0,[0],()=>0,(_c,_a,v)=>draws.push(v),(...a)=>({channels:a[2],state:null}),(...a)=>events.push([a[2],a[3]]),null,preroll);
 return {...f,draws,events, tick(t,p=pending){now=1000+t;pending=p;f.pump(1)}};
}
test('first frame exactly zero; starts audio only when its pending count drains',()=>{
 const s=setup(true);s.workerStart(1,0);
 assert.deepEqual(s.draws,[0]); assert.equal(s.events.filter(x=>x[0]==='start-audio').length,0);
 s.tick(57,1);assert.deepEqual(s.draws,[0]);
 s.tick(61,0);assert.deepEqual(s.draws,[0]);assert.deepEqual(s.events.filter(x=>x[0]==='start-audio'),[['start-audio',0]]);
 s.tick(98,0);assert.deepEqual(s.draws,[0,100/3]);assert.equal(s.events.filter(x=>x[0]==='start-audio').length,1);
});
test('timeout does not release audio for an unconsumed or lost surface',()=>{
 const s=setup(true);s.workerStart(1,0);s.tick(501,1);
 assert.equal(s.events.filter(x=>x[0]==='start-audio').length,0);assert.match(s.events.at(-1)[1],/did not drain/);
});
test('ordinary arm starts as before; nonzero resume does not use startup pre-roll',()=>{
 const control=setup(false);control.workerStart(1,0);control.tick(35,0);
 assert.deepEqual(control.draws,[0,100/3]);assert.equal(control.events.filter(x=>x[0]==='start-audio').length,0);
 const resume=setup(true);resume.workerStart(1,200);resume.tick(35,0);
 assert.deepEqual(resume.draws,[200,200+100/3]);assert.equal(resume.events.filter(x=>x[0]==='start-audio').length,0);
});
