import {leadClock,cadenceMs} from './hitch-first/worker-example/lead-clock.mjs';
import {openWire} from './indexed-wire';
import {registerRootComponent,requireNativeModule} from 'expo';
import React,{useEffect,useRef,useState} from 'react';
import {Pressable,View,Text,useWindowDimensions} from 'react-native';
import {Skia,SkiaGraphiteView} from 'react-native-skia';
import {Asset} from 'expo-asset';
import {File} from 'expo-file-system';
import {useAudioPlayer} from 'expo-audio';
import {loadMotionAsset,drawMotionPose} from './new/runtime/mobile';
import {createWorkletRuntime,scheduleOnRuntime,scheduleOnRN} from 'react-native-worklets';
import {prepareAudioMotionTimeline,sampleAudioMotionTimeline} from './new/runtime/audio-timeline';

requireNativeModule('SkacExampleTrackSampler').install();
const STEP=4500, FIRST=20000, END=32100, LENGTH=44600, LEAD=__SKAC_LEAD__;
const BG=Skia.Color('transparent');
const fonts={Bold:require('./assets/SourceSans3-Bold.ttf'),Semi:require('./assets/SourceSans3-Semibold.ttf'),Arabic:require('./assets/UthmanTahaNaskh.otf'),ArabicFb:require('./assets/NotoNaskhArabic-Regular.ttf')};
async function bytes(mod){const a=Asset.fromModule(mod);await a.downloadAsync();return new File(a.localUri).bytes();}
function workerPublish(gen,slot){
 'worklet';
 const s=globalThis.__skacTestWorker;
 if(s&&s.gen===gen){
  const mark=s.ctx.skacProbeBegin?.(5);
  const from=Math.floor(s.target/STEP);
  if(slot.i>=from&&slot.i<=from+1)s.slots[slot.i]=slot;
  if(mark)s.ctx.skacProbeEnd();
  scheduleOnRN(s.report,gen,'ready',slot.i);
 }
}
function workerInit(gen,ctx,report){
 'worklet';
 globalThis.__skacTestWorker={gen,ctx,report,slots:{},active:false,target:FIRST,latest:-1,shown:-1};
 const tid=ctx.skacProbeWorkerTid?.();if(tid)scheduleOnRN(report,gen,'tid',tid);
}
function workerStop(gen){
 'worklet';
 const s=globalThis.__skacTestWorker;
 if(s&&s.gen===gen){s.active=false;s.slots={};s.held=null;}
}
function pump(gen){
 'worklet';
 const s=globalThis.__skacTestWorker;
 if(!s||s.gen!==gen||!s.active)return;
 try{
  let elapsed=performance.now()-s.anchor;
  const t=Math.min(END,s.base+Math.floor(Math.max(0,elapsed)/cadenceMs)*cadenceMs);
  const i=Math.floor(t/STEP);
  if(!s.slots[i]&&!s.held){
    s.active=false;s.target=i*STEP;
    for(const key in s.slots)if(+key<i)delete s.slots[key];
    scheduleOnRN(s.report,gen,'buffer',i*STEP);
    return;
  }
  const eligible=Math.min(END,s.base+Math.floor((elapsed+LEAD)/cadenceMs)*cadenceMs);
  const avail=!!s.slots[Math.floor(eligible/STEP)];
  const plan=leadClock(elapsed,s.base,END,s.latest,s.held?.t??null,
    s.ctx.pendingFrames,LEAD,avail);
  if(plan.record!==null){
    const when=plan.record, idx=Math.floor(when/STEP), slot=s.slots[idx];
    if(slot){
      const switched=s.shown!==idx;
      let mark=s.ctx.skacProbeBegin?.(1),sampled;
      try{sampled=sampleAudioMotionTimeline(slot.timeline,slot.asset.clips,when,switched?undefined:s.pose,false,slot.asset.drawing.channels);}
      finally{if(mark)s.ctx.skacProbeEnd();}
      const w=s.ctx.width,h=s.ctx.height;
      mark=s.ctx.skacProbeBegin?.(2);
      try{const canvas=s.ctx.beginRecording();canvas.clear(BG);drawMotionPose(canvas,slot.asset,sampled.channels,{width:w,height:h});}
      finally{if(mark)s.ctx.skacProbeEnd();}
      mark=s.ctx.skacProbeBegin?.(3);let recorded;
      try{recorded=s.ctx.finishRecording();}finally{if(mark)s.ctx.skacProbeEnd();}
      s.held={t:when,idx,recorded,pose:sampled.state,switched};
    }
  }
  elapsed=performance.now()-s.anchor;
  const queued=s.ctx.pendingFrames;
  if(s.held&&leadClock(elapsed,s.base,END,s.latest,s.held.t,queued,0,true).release){
    const pending=s.held;
    const mark=s.ctx.skacProbeBegin?.(4);
    try{s.ctx.submit(pending.recorded);}finally{if(mark)s.ctx.skacProbeEnd();}
    s.held=null;s.target=pending.t;s.pose=pending.pose;s.latest=pending.t;s.shown=pending.idx;
    if(pending.switched)for(const key in s.slots)if(+key<pending.idx)delete s.slots[key];
    if(pending.switched) scheduleOnRN(s.report,gen,'seam',pending.idx);
    if(pending.t>=END){s.active=false;s.slots={};scheduleOnRN(s.report,gen,'end',pending.t);return;}
  }
  const elapsedNow=performance.now()-s.anchor;
  const phase=(elapsedNow+(s.held?0:LEAD))%cadenceMs;
  setTimeout(()=>pump(gen),Math.max(1,Math.min(8,cadenceMs-phase-0.5)));
 }catch(e){s.active=false;s.slots={};scheduleOnRN(s.report,gen,'error',String(e));}
}
function workerStart(gen,start){
 'worklet';
 const s=globalThis.__skacTestWorker;
 if(!s||s.gen!==gen||s.active)return;
 s.base=start;s.anchor=performance.now();s.active=true;s.latest=-1;s.target=start;s.held=null;
 pump(gen);
}

function App(){
 const player=useAudioPlayer(require('./assets/example.m4a'),{updateInterval:80});
 const v=useRef(null), ctx=useRef(null), fn=useRef(null);
 const worker=useRef(null);
 if(!worker.current)worker.current=createWorkletRuntime({name:'skac-diag-graphite-worker',enableEventLoop:true});
 const state=useRef({gen:0,on:false,fonts:null,ready:new Set(),wait:-1,requested:new Set()}).current;
 const [label,setLabel]=useState('Loading fonts');
 const {width,height}=useWindowDimensions(),w=Math.min(width-12,(height-208)*9/16),h=w*16/9;
 useEffect(()=>{
  let active=true;
  Promise.all(Object.entries(fonts).map(async([k,v])=>[k,Skia.Typeface.MakeFromData(Skia.Data.fromBytes(await bytes(v)))])).then(items=>{
    if(active){state.fonts=Object.fromEntries(items);setLabel('Ready to stream');}
  }).catch(e=>setLabel(String(e)));
  return()=>{active=false;state.controller?.abort();scheduleOnRuntime(worker.current,workerStop,state.gen);};
 },[]);
 function onLayout(){try{if(!ctx.current)ctx.current=v.current?.getContext();}catch(e){console.error('STREAM_ERROR',String(e));}}
 async function request(i,gen){
  if(gen!==state.gen||!state.on||state.requested.has(i)||i*STEP>=END)return;
  state.requested.add(i);
  try{
   const data=await state.wire.asset(i,'fast-'+gen,0);
   if(!state.on||state.gen!==gen)return;
   const asset=loadMotionAsset(data,{fontSlots:state.fonts});
   const timeline=prepareAudioMotionTimeline(asset.machine,asset.clips,LENGTH);
   scheduleOnRuntime(worker.current,workerPublish,gen,{i,asset,timeline});
  }catch(e){ report(gen,'error',String(e)); }
 }
 async function seek(gen,position){
  try{await player.seekTo(position/1000);if(gen!==state.gen||!state.on)return;
   state.pending=position;player.play();
  }catch(e){report(gen,'error',String(e));}
 }
 function report(gen,kind,value){
  if(!state.on||gen!==state.gen)return;
  if(kind==='tid'){console.log('WORKER_TID',value);return;}
  if(kind==='ready'){
   state.ready.add(value);
   console.log('STREAM_READY','fast',value);
   if(state.ready.has(state.wait)&&state.ready.has(Math.min(Math.floor(END/STEP),state.wait+1))){
    const position=state.wait===Math.floor(FIRST/STEP)?FIRST:state.wait*STEP;
    state.wait=-1;seek(gen,position);
   }
  }else if(kind==='seam'){
   console.log('STREAM_SEAM',value,value*STEP,player.currentTime*1000);
   request(value+1,gen);
  }else if(kind==='buffer'){
   player.pause();state.wait=Math.floor(value/STEP);
   console.log('STREAM_STALL',value,player.currentTime*1000);
   const wanted=state.wait;request(wanted,gen).then(()=>request(wanted+1,gen)).then(()=>{
     if(gen===state.gen&&state.wait>=0&&state.ready.has(state.wait)&&state.ready.has(Math.min(Math.floor(END/STEP),state.wait+1))){
       state.wait=-1;seek(gen,value);
     }
   });
  }else{
   state.on=false;player.pause();
   if(kind==='end'){console.log('STREAM_END','fast',gen,value,player.currentTime*1000);setLabel('Finished');}
   else{console.error('STREAM_ERROR',String(value));setLabel('Worker playback failed');}
  }
 }
 fn.current=report;
 useEffect(()=>{
  const sub=player.addListener('playbackStatusUpdate',x=>{
   if(!state.on||state.pending===undefined||!x.playing)return;
   const beginning=state.pending;state.pending=undefined;
   console.log('STREAM_START','fast',state.gen,beginning);
   scheduleOnRuntime(worker.current,workerStart,state.gen,beginning);
  });
  return()=>sub.remove();
 },[player]);
 async function play(){
  if(!ctx.current||!state.fonts||state.on)return;
  state.controller?.abort();state.controller=new AbortController();
  const gen=++state.gen;state.on=true;state.pending=undefined;state.ready=new Set();
  state.requested=new Set();state.wait=Math.floor(FIRST/STEP);
  setLabel('Preparing bounded stream');
  try{
    scheduleOnRuntime(worker.current,workerInit,gen,ctx.current,report);
    state.wire=await openWire(state.controller.signal);
    const first=state.wait;await request(first,gen);await request(first+1,gen);
  }catch(e){report(gen,'error',String(e));}
 }
 return <View style={{flex:1,backgroundColor:'#12201c',paddingTop:48,alignItems:'center'}}>
  <Text style={{color:'#eee4ce',fontWeight:'bold'}}>Word Open · dedicated render worker</Text>
  <Text style={{color:'#eee4ce'}}>{label}</Text>
  <SkiaGraphiteView ref={v} onLayout={onLayout} android={{backingView:'SurfaceView',opaque:false,fixedFrameRate:30}} style={{width:w,height:h,backgroundColor:'#101613',marginTop:8}}/>
  <Pressable accessibilityLabel="Trace 30 fps" onPress={play} style={{padding:12}}><Text style={{color:'#fff'}}>Trace 30 fps</Text></Pressable>
 </View>;
}
registerRootComponent(App);
