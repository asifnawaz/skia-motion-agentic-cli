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
const FIRST=0, END=44600, LENGTH=44600;
const STARTS=[0,4500,9000,13500,18000,__SKAC_BOUNDARY__,27000,31500,36000,40500];
function windowAt(t){
 'worklet';
 let lo=0, hi=STARTS.length;
 while(lo+1<hi){
   const mid=(lo+hi)>>1;
   if(STARTS[mid]<=t)lo=mid;else hi=mid;
 }
 return lo;
}
const BG=Skia.Color('transparent');
const fonts={Bold:require('./assets/SourceSans3-Bold.ttf'),Semi:require('./assets/SourceSans3-Semibold.ttf'),Arabic:require('./assets/UthmanTahaNaskh.otf'),ArabicFb:require('./assets/NotoNaskhArabic-Regular.ttf')};
async function bytes(mod){const a=Asset.fromModule(mod);await a.downloadAsync();return new File(a.localUri).bytes();}
function workerPublish(gen,slot){
 'worklet';
 const s=globalThis.__skacTestWorker;
 if(s&&s.gen===gen){
  const mark=s.ctx.skacProbeBegin?.(5);
  const from=windowAt(s.target);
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
 if(s&&s.gen===gen){s.active=false;s.slots={};}
}
function pump(gen){
 'worklet';
 const s=globalThis.__skacTestWorker;
 if(!s||s.gen!==gen||!s.active)return;
 try{
  const now=performance.now();
  if(s.waitingInitialFrame){
    if(s.ctx.pendingFrames>0){
      if(now-s.primedAt>500)throw Error('First Skac frame did not drain');
      setTimeout(()=>pump(gen),4);
      return;
    }
    s.waitingInitialFrame=false;
    s.mediaAnchor=now;
    scheduleOnRN(s.report,gen,'start-audio',s.base);
  }
  const elapsed=now-s.anchor; // instrumentation clock, never re-anchored
  const mediaElapsed=now-s.mediaAnchor;
  const prime=__SKAC_PREROLL_CLOCK__ && s.base===FIRST && s.latest<0;
  const t=prime?s.base:Math.min(END,s.base+Math.floor((mediaElapsed+.65)*.03)*1000/30);
  const i=windowAt(t);
  const slot=s.slots[i];
  if(!slot){
    s.active=false;s.target=STARTS[i];
    for(const key in s.slots)if(+key<i)delete s.slots[key];
    scheduleOnRN(s.report,gen,'buffer',STARTS[i]);
    return;
  }
  const fresh=s.latest!==t;
  const pending=fresh?s.ctx.pendingFrames:0;
  s.framePolls++;
  if(fresh&&pending>=2)s.queueBlocked++;
  if(fresh&&pending<2){
    const probeAt=s.traceN*8;
    if(s.traceN<=1338){
     s.frameTrace[probeAt]=t;
     s.frameTrace[probeAt+1]=elapsed;
     s.frameTrace[probeAt+3]=pending;
     s.frameTrace[probeAt+4]=s.framePolls;
     s.frameTrace[probeAt+5]=s.queueBlocked;
     s.frameTrace[probeAt+6]=i;
     s.frameTrace[probeAt+7]=s.latest;
    }
    const switched=s.shown!==i;
    let mark=s.ctx.skacProbeBegin?.(1),sampled;
    try{sampled=sampleAudioMotionTimeline(slot.timeline,slot.asset.clips,t,switched?undefined:s.pose,false,slot.asset.drawing.channels);}
    finally{if(mark)s.ctx.skacProbeEnd();}
    const w=s.ctx.width,h=s.ctx.height;
    mark=s.ctx.skacProbeBegin?.(2);
    try {
      const canvas=s.ctx.beginRecording();
      canvas.clear(BG);
      drawMotionPose(canvas,slot.asset,sampled.channels,{width:w,height:h});
    }
    finally{if(mark)s.ctx.skacProbeEnd();}
    mark=s.ctx.skacProbeBegin?.(3);let recorded;
    try{recorded=s.ctx.finishRecording();}finally{if(mark)s.ctx.skacProbeEnd();}
    mark=s.ctx.skacProbeBegin?.(4);
    try{s.ctx.submit(recorded);}finally{if(mark)s.ctx.skacProbeEnd();}
    if(s.traceN<=1338){
      s.frameTrace[probeAt+2]=performance.now()-s.anchor;
      s.traceN++;
    }
    s.framePolls=0;s.queueBlocked=0;
    s.target=t;s.pose=sampled.state;s.latest=t;s.shown=i;
    if(switched)for(const key in s.slots)if(+key<i)delete s.slots[key];
    if(switched) scheduleOnRN(s.report,gen,'seam',i);
    if(prime){
      s.waitingInitialFrame=true;s.primedAt=performance.now();
      setTimeout(()=>pump(gen),4);
      return;
    }
    if(t>=END){
      s.active=false;s.slots={};
      // Pack only after the final frame has been submitted. Keep in this
      // worklet: a later-declared worklet helper can be captured as undefined.
      const packets=[];
      for(let i=0;i<s.traceN;i+=16){
        const rows=[];
        for(let j=i;j<Math.min(i+16,s.traceN);j++){
          const row=[];
          for(let k=0;k<8;k++)row.push(s.frameTrace[j*8+k]);
          rows.push(row);
        }
        packets.push(rows);
      }
      scheduleOnRN(s.report,gen,'end',t,JSON.stringify(packets));
      return;
    }
  }
  // Diagnostic clock only. Keep the target on the same 30 fps grid and cap
  // pending recordings. Do not claim this polled wake is a platform vsync.
  const wakeMs=Math.max(1,Math.min(8,33.3333-(performance.now()-s.mediaAnchor)%33.3333-1.0));
  setTimeout(()=>pump(gen),wakeMs);
 }catch(e){s.active=false;s.slots={};scheduleOnRN(s.report,gen,'error',String(e));}
}
function workerStart(gen,start){
 'worklet';
 const s=globalThis.__skacTestWorker;
 if(!s||s.gen!==gen||s.active)return;
 s.frameTrace=new Float64Array(8*1339);s.traceN=0;s.framePolls=0;s.queueBlocked=0;
 s.base=start;s.anchor=performance.now();s.mediaAnchor=s.anchor;s.waitingInitialFrame=false;s.active=true;s.latest=-1;s.target=start;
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
  if(gen!==state.gen||!state.on||state.requested.has(i)||i<0||i>=STARTS.length||STARTS[i]>=END)return;
  state.requested.add(i);
  try{
   const data=await state.wire.asset(i,'fast-'+gen,0);
   if(!state.on||state.gen!==gen)return;
   const prepAt=performance.now();
   let asset=loadMotionAsset(data,{fontSlots:state.fonts});

   if (__SKAC_RAIN_ONLY__) {
    let retained=0;
    const select = n => {
      if ([n.x,n.y,n.opacity].some(v=>typeof v==='string'&&v.startsWith('rain'))) {retained++;return n;}
      if (n.kind !== 'group') return null;
      const children=n.children.map(select).filter(Boolean);
      return children.length ? {...n,children} : null;
    };
    const nodes=asset.drawing.artboard.nodes.map(select).filter(Boolean);
    if ((i===4 || i===5) && retained===0) throw new Error('No original rain nodes in rain window '+i);
    asset={...asset,drawing:{...asset.drawing,artboard:{...asset.drawing.artboard,nodes}}};
    console.log('SKAC_RAIN_ONLY',i,retained,nodes.length);
   }
   const timeline=prepareAudioMotionTimeline(asset.machine,asset.clips,LENGTH);
   console.log('STREAM_PREP_MS', i, performance.now()-prepAt);
   scheduleOnRuntime(worker.current,workerPublish,gen,{i,asset,timeline});
  }catch(e){ report(gen,'error',String(e)); }
 }
 async function seek(gen,position){
  try{await player.seekTo(position/1000);if(gen!==state.gen||!state.on)return;
   if(__SKAC_PREROLL_CLOCK__ && position===FIRST){
     state.pending=undefined;state.primingAudio=true;
     console.log('DEADLINE_PROBE_ACTIVE',gen);
     console.log('STREAM_START','fast',gen,position);
     scheduleOnRuntime(worker.current,workerStart,gen,position);
   }else{state.pending=position;startAudio(gen);}
  }catch(e){report(gen,'error',String(e));}
 }
 function startAudio(gen){
  state.audioGen=gen;
  player.play();
 }
 function observeAudioEnd(x){
  if(!x.didJustFinish || state.audioGen!==state.gen || (!state.on&&!state.waitingForAudio))return;
  // Only an actual platform end event can resolve a successful visual EOF.
  if(!(x.duration>0) || !(x.currentTime>=x.duration-.020))return;
  state.audioGen=undefined;
  state.audioEnded=true;
  console.log('SKAC_AUDIO_NATURAL_END',state.gen,x.currentTime*1000,x.duration*1000);
  if(state.waitingForAudio){state.waitingForAudio=false;setLabel('Finished');}
 }
 function report(gen,kind,value,packets){
  if(!state.on||gen!==state.gen)return;
  if(kind==='tid'){console.log('WORKER_TID',value);return;}
  if(kind==='start-audio'){
    if(!state.primingAudio)return;
    state.primingAudio=false;
    console.log('SKAC_AUDIO_RELEASE',gen,value);
    try{startAudio(gen);}catch(e){report(gen,'error',String(e));}
    return;
  }
  if(kind==='ready'){
   state.ready.add(value);
   console.log('STREAM_READY','fast',value);
   if(state.ready.has(state.wait)&&state.ready.has(Math.min(windowAt(END),state.wait+1))){
    const position=state.wait===windowAt(FIRST)?FIRST:STARTS[state.wait];
    state.wait=-1;seek(gen,position);
   }
  }else if(kind==='seam'){
   console.log('STREAM_SEAM',value,STARTS[value],player.currentTime*1000);
   request(value+1,gen);
  }else if(kind==='buffer'){
   player.pause();state.wait=windowAt(value);
   console.log('STREAM_STALL',value,player.currentTime*1000);
   const wanted=state.wait;request(wanted,gen).then(()=>request(wanted+1,gen)).then(()=>{
     if(gen===state.gen&&state.wait>=0&&state.ready.has(state.wait)&&state.ready.has(Math.min(windowAt(END),state.wait+1))){
       state.wait=-1;seek(gen,value);
     }
   });
  }else{
   state.on=false;state.pending=undefined;
   if(kind==='end'){console.log('STREAM_END','fast',gen,value,player.currentTime*1000);
     state.waitingForAudio=!state.audioEnded;
     setLabel(state.waitingForAudio?'Finishing audio':'Finished');
     const groups=typeof packets==='string'?JSON.parse(packets):[];
     console.log('DEADLINE_COUNT',groups.length);
     for(const group of groups) console.log('DEADLINE_PROBE',JSON.stringify(group));}
   else{state.audioGen=undefined;state.waitingForAudio=false;player.pause();console.error('STREAM_ERROR',String(value));setLabel('Worker playback failed');}
  }
 }
 fn.current=report;
 useEffect(()=>{
  const sub=player.addListener('playbackStatusUpdate',x=>{
   observeAudioEnd(x);
   if(!state.on||state.pending===undefined||!x.playing)return;
   const beginning=state.pending;state.pending=undefined;
   console.log('DEADLINE_PROBE_ACTIVE',state.gen);
   console.log('STREAM_START','fast',state.gen,beginning);
   scheduleOnRuntime(worker.current,workerStart,state.gen,beginning);
  });
  return()=>sub.remove();
 },[player]);
 async function play(){
  if(!ctx.current||!state.fonts||state.on||state.waitingForAudio)return;
  state.controller?.abort();state.controller=new AbortController();
  const gen=++state.gen;state.on=true;state.pending=undefined;state.primingAudio=false;state.ready=new Set();
  state.audioGen=undefined;state.audioEnded=false;state.waitingForAudio=false;
  state.requested=new Set();state.wait=windowAt(FIRST);
  setLabel('Preparing bounded stream');
  try{
    scheduleOnRuntime(worker.current,workerInit,gen,ctx.current,report);
    state.wire=await openWire(state.controller.signal);
    const first=state.wait;await request(first,gen);await request(first+1,gen);
  }catch(e){report(gen,'error',String(e));}
 }
 useEffect(()=>{
   if(label!=='Ready to stream')return;
   const abort=new AbortController();
   fetch('http://127.0.0.1:8877/await-trigger',{signal:abort.signal}).then(r=>{
     if(r.status===204&&!abort.signal.aborted)play();
   }).catch(e=>{if(!abort.signal.aborted)console.error('SKAC_TRIGGER_FAILED',String(e));});
   return()=>abort.abort();
 },[label]);
 return <View style={{flex:1,backgroundColor:'#12201c',paddingTop:48,alignItems:'center'}}>
  <Text style={{color:'#eee4ce',fontWeight:'bold'}}>Word Open · dedicated render worker</Text>
  <Text style={{color:'#eee4ce'}}>{label}</Text>
  <SkiaGraphiteView ref={v} onLayout={onLayout} android={{backingView:'SurfaceView',opaque:false,fixedFrameRate:__SKAC_DISPLAY_VOTE__}} style={{width:w,height:h,backgroundColor:'#101613',marginTop:8}}/>
  <Pressable accessibilityLabel="Trace 30 fps" onPress={play} style={{padding:12}}><Text style={{color:'#fff'}}>Trace 30 fps</Text></Pressable>
 </View>;
}
registerRootComponent(App);
