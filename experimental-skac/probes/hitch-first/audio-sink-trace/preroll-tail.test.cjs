const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'vote.preroll-tail.js'),'utf8');
const f=Function('state','player','setLabel','console',source.slice(source.indexOf(' function startAudio(gen)'),source.indexOf(' fn.current=report;'))+'\nreturn {startAudio,observeAudioEnd,report};');
const natural={didJustFinish:true,currentTime:44.629,duration:44.629};
function setup(){
 const state={gen:1,on:true},log=[],labels=[];
 const p={currentTime:44.53,play(){},pause(){p.pauses++},pauses:0};
 const h=f(state,p,x=>labels.push(x),{log:(...x)=>log.push(x),error:(...x)=>log.push(x)});
 h.startAudio(1);
 return {...h,state,log,labels,p};
}
test('visual EOF holds final pose and does not pause audio',()=>{
 const s=setup();s.report(1,'end',44600,'[]');assert.equal(s.p.pauses,0);
 assert.equal(s.state.on,false);assert.equal(s.labels.at(-1),'Finishing audio');
 s.observeAudioEnd({...natural,didJustFinish:false});
 s.observeAudioEnd({...natural,currentTime:44.53});
 assert.equal(s.labels.at(-1),'Finishing audio');
 s.observeAudioEnd(natural);s.observeAudioEnd(natural);
 assert.equal(s.labels.at(-1),'Finished');
 assert.equal(s.log.filter(x=>x[0]==='SKAC_AUDIO_NATURAL_END').length,1);
});
test('natural audio EOF may arrive before the visual EOF',()=>{
 const s=setup();s.observeAudioEnd(natural);assert.equal(s.state.on,true);
 s.report(1,'end',44600,'[]');assert.deepEqual(s.labels,['Finished']);assert.equal(s.p.pauses,0);
});
test('error still pauses and an obsolete end event cannot clear an active session',()=>{
 const s=setup();s.state.gen=2;s.observeAudioEnd(natural);
 assert.equal(s.state.audioEnded,undefined);
 s.report(2,'error','bad pack');s.observeAudioEnd(natural);
 assert.equal(s.p.pauses,1);assert.deepEqual(s.labels,['Worker playback failed']);
});
