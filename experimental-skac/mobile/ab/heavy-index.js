import {openWire} from './indexed-wire';
import {registerRootComponent,requireNativeModule} from 'expo';
import React,{useEffect,useRef,useState} from 'react';
import {Pressable,View,Text,useWindowDimensions} from 'react-native';
import {Canvas,Skia,Group,Picture,createPicture} from 'react-native-skia';
import {useDerivedValue,useSharedValue,useFrameCallback,runOnJS} from 'react-native-reanimated';
import {Asset} from 'expo-asset';
import {File} from 'expo-file-system';
import {useAudioPlayer} from 'expo-audio';
import {loadMotionAsset,MotionTimelinePicture,drawMotionPose} from './new/runtime/mobile';
import {setStableTestKeys} from './new/runtime/asset-draw';
import {scheduleOnUI} from 'react-native-worklets';
import {prepareAudioMotionTimeline,sampleAudioMotionTimeline} from './new/runtime/audio-timeline';
requireNativeModule('SkacExampleTrackSampler').install();
const STOP=44600, STEP=4500, N=10;
const control=require('./assets/control.skmotion');
const fonts={Bold:require('./assets/SourceSans3-Bold.ttf'),Semi:require('./assets/SourceSans3-Semibold.ttf'),Arabic:require('./assets/UthmanTahaNaskh.otf'),ArabicFb:require('./assets/NotoNaskhArabic-Regular.ttf')};
async function bytes(mod){const v=Asset.fromModule(mod);await v.downloadAsync();return new File(v.localUri).bytes();}
const Window=React.memo(function Window({entry,t,shown,width,height}){
 const hi=entry.i<0?STOP:Math.min(STOP,(entry.i+1)*STEP),lo=Math.max(0,entry.i*STEP);
 const clamped=useDerivedValue(()=>Math.max(lo,Math.min(hi,t.value)));
 const alpha=useDerivedValue(()=>Number(entry.i<0||shown.value===lo));
 return <Group opacity={alpha}><MotionTimelinePicture asset={entry.asset} timeMs={clamped} durationMs={STOP} frameRate={30} width={width} height={height}/></Group>;
});
function RetainedPicture({slots,clock,position,width,height,profile}){
 const picture=useDerivedValue(()=>{
  const requested=position.value;
  const entries=slots.value;
  const entry=entries.find(x=>x.lo===requested)??entries[0];
  if(!entry){if(!globalThis.__skacStreamBlank)globalThis.__skacStreamBlank=createPicture(()=>{},Skia.XYWHRect(0,0,1,1));return globalThis.__skacStreamBlank;}
  const target=Math.max(entry.lo,Math.min(entry.hi,Math.floor(Math.max(0,clock.value)*30/1000+1e-9)*1000/30));
  const old=globalThis.__skacStreamPicture;
  const same=old?.id===entry.id && old.w===width && old.h===height;
  if(same&&old.t===target)return old.picture;
  const began=profile?performance.now():0;
  const newRun=Math.floor(entry.id/32);
  if(globalThis.__skacKeyRun!==newRun){globalThis.__skacKeyRun=newRun;globalThis.__skiaMotionCache=new Map();}
  const counts=globalThis.__skacKeyCounts??(globalThis.__skacKeyCounts=[0,0,0]);
  counts[0]=counts[1]=counts[2]=0;
  const sampled=sampleAudioMotionTimeline(entry.timeline,entry.asset.clips,target,same?old.state:undefined,false,entry.asset.drawing.channels);
  const sampleEnd=profile?performance.now():0;
  const nativeMark=profile&&typeof globalThis.nativeTraceBeginSection==='function'&&typeof globalThis.nativeTraceEndSection==='function';
  if(nativeMark)globalThis.nativeTraceBeginSection(1 << 17, 'skac.record');
  const drawing=createPicture(canvas=>drawMotionPose(canvas,entry.asset,sampled.channels,{width,height}),Skia.XYWHRect(0,0,width,height));
  if(profile){
   if(nativeMark)globalThis.nativeTraceEndSection(1 << 17);
   const times=globalThis.__skacProfile||(globalThis.__skacProfile=[]);
   if(times.length<500)times.push([target,sampleEnd-began,performance.now()-sampleEnd,Number(!same),Date.now(),Number(nativeMark),counts[0],counts[1],counts[2]]);
  }
  globalThis.__skacStreamPicture={id:entry.id,w:width,h:height,t:target,state:sampled.state,picture:drawing};
  return drawing;
 });
 return <Picture picture={picture}/>;
}
function App(){
 const player=useAudioPlayer(require('./assets/example.m4a'),{updateInterval:100});
 const {width,height}=useWindowDimensions(),w=Math.min(width-12,(height-208)*9/16),h=w*16/9;
 const t=useSharedValue(0), shown=useSharedValue(0), ready=useSharedValue(0), active=useSharedValue(false);
 const anchor=useSharedValue(-1),base=useSharedValue(0),end=useSharedValue(STOP),controlMode=useSharedValue(false),phase=useSharedValue(0);
 const uiGeneration=useSharedValue(0);const slots=useSharedValue([]); const [retained,setRetained]=useState(false);
 const [rateHint,setRateHint]=useState(0); const [items,setItems]=useState([]),[label,setLabel]=useState('Preparing fonts…'),[fontsOK,setFontsOK]=useState(false);
 const ref=useRef({gen:0,fonts:null,entries:[],on:false,pending:false,stalled:false,started:false,netAt:0,controller:null,requests:new Set()});
 const S=ref.current;
 useEffect(()=>{Promise.all(Object.entries(fonts).map(async ([k,v])=>[k,Skia.Typeface.MakeFromData(Skia.Data.fromBytes(await bytes(v)))])).then(xs=>{
  S.fonts=Object.fromEntries(xs);setFontsOK(true);setLabel('Ready to stream');
 }).catch(e=>setLabel(String(e)));return()=>S.controller?.abort();},[]);
 async function fetchSlot(i,gen){
  if(i>=N||S.requests.has(i)||gen!==S.gen)return;
  S.requests.add(i);
  const begin=performance.now(),signal=S.controller.signal;
  try {
   let data;
   for(let attempt=0;attempt<3;attempt++){
    try{data=await S.wire.asset(i,S.mode+'-'+gen,attempt);break;}
    catch(e){
     if(signal.aborted||gen!==S.gen)return;
     console.log('STREAM_PACKET_ERROR',S.mode,i,attempt,e.code??e.message,JSON.stringify(e.context??{}));
     if(attempt===2)throw e;
     // Fault harness intentionally makes the first retry miss its handoff deadline.
     await new Promise(r=>setTimeout(r,S.mode==='fault'&&i===1?4900:180*(attempt+1)));
     if(signal.aborted||gen!==S.gen)return;
    }
   }
   if(gen!==S.gen||!S.on||signal.aborted)return;
   const asset=loadMotionAsset(data,{fontSlots:S.fonts});
   const lo=i*STEP,hi=Math.min(STOP,lo+STEP);
   const timeline=prepareAudioMotionTimeline(asset.machine,asset.clips,STOP);
   scheduleOnUI(next=>{
    'worklet';
    if(uiGeneration.value!==next.gen)return;
    slots.value=[...slots.value.filter(x=>x.lo>=shown.value&&x.lo!==next.lo),next];
    ready.value=next.hi;
   },{id:gen*32+i,gen,lo,hi,asset,timeline});
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(gen!==S.gen||!S.on||signal.aborted)return;
    console.log('STREAM_READY',S.mode,i,Math.round(performance.now()-begin),Math.round(t.value));
    if(i===S.first||S.stalled){
      startAudio(gen,i===S.first?S.from:ready.value===hi?lo:t.value);
    }
   }));
  }catch(e){if(gen===S.gen&&S.on){setLabel('Stream error: '+String(e));console.error('STREAM_ERROR',String(e));setRateHint(0);active.value=false;player.pause();S.on=false;}}
 }
 async function startAudio(gen,ms){
  try{
   await player.seekTo(ms/1000);
   if(gen!==S.gen||!S.on)return;
   t.value=ms;
   shown.value=Math.floor(ms/STEP)*STEP;
   S.pending=true;
   player.play();
  }catch(e){if(gen===S.gen){console.error('STREAM_ERROR',String(e));setLabel(String(e));}}
 }
 function afterFrame(kind,ms,gen){
  if(!S.on||gen!==S.gen)return;
  if(kind==='profile'){
   console.log('STREAM_PROFILE',JSON.stringify(ms));return;
  }
  if(kind==='buffer'){
   S.stalled=true;setRateHint(0);player.pause();setLabel('Buffering at '+(ms/1000).toFixed(1)+'s');
   console.log('STREAM_STALL',ms,player.currentTime*1000);
   setTimeout(()=>{if(S.stalled&&S.on)console.log('STREAM_HELD',t.value,player.currentTime*1000,player.playing);},260);
   // A chunk may already have finished between the UI callback and JS callback.
   if(ready.value>ms)startAudio(S.gen,ms);
  }else if(kind==='end'){
   setRateHint(0);player.pause();S.on=false;setLabel((S.mode==='demo'||S.mode==='single-full')?'Finished · 44.6 s · 10 chunks · tap to replay':'Comparison done');
   console.log('STREAM_END',S.mode,S.gen,ms,player.currentTime*1000,JSON.stringify(S.wire.stats()));
  }else{
   const i=Math.round(ms/STEP);
   S.entries=S.entries.filter(x=>x.i>=i);setItems(S.entries);
   setLabel('Playing · chunk '+(i+1)+'/10');
   console.log('STREAM_SEAM',i,t.value,player.currentTime*1000);
   fetchSlot(i+1,S.gen);

  }
 }
 useEffect(()=>{
  const sub=player.addListener('playbackStatusUpdate',x=>{
   if(!S.on||!S.pending||!x.playing)return;
   S.pending=false;S.stalled=false;setRateHint(S.mode==='fast'?30:0);
   base.value=t.value;anchor.value=-1;active.value=true;
   if(S.started){console.log('STREAM_RESUME',t.value,player.currentTime*1000);fetchSlot(Math.floor(t.value/STEP)+1,S.gen);}
   setLabel('Playing · chunk '+(Math.floor(t.value/STEP)+1)+'/10');
   if(!S.started){S.started=true;console.log('STREAM_START',S.mode,S.gen,Math.round(performance.now()-S.netAt));fetchSlot(S.first+1,S.gen);}
  });
  return()=>sub.remove();
 },[player]);
 useFrameCallback(f=>{'worklet';
  if(!active.value)return;
  if(anchor.value<0)anchor.value=f.timestamp;
  const next=Math.min(end.value,base.value+f.timestamp-anchor.value+phase.value);
  if(next>=end.value){
   t.value=end.value;active.value=false;
   if(globalThis.__skacProfile?.length){
     runOnJS(afterFrame)('profile',globalThis.__skacProfile.slice(),uiGeneration.value);
     globalThis.__skacProfile=[];
   }
   runOnJS(afterFrame)('end',end.value,uiGeneration.value);return;
  }
  if(next>=ready.value){active.value=false;runOnJS(afterFrame)('buffer',ready.value,uiGeneration.value);return;}
  t.value=next;
  const lo=Math.floor(next/STEP)*STEP;
  if(!controlMode.value&&lo!==shown.value){shown.value=lo;runOnJS(afterFrame)('seam',lo,uiGeneration.value);}
 });
 async function play(mode='clean',from=0){
  if(!S.fonts)return;
  S.controller?.abort();
  setRateHint(0);active.value=false;player.pause();
  const gen=++S.gen;
  uiGeneration.value=gen;
  scheduleOnUI((skip)=>{'worklet';globalThis.__skacSkipIdentityTransforms=skip;},false);
  setStableTestKeys(String(gen));
  S.on=true;S.mode=mode;S.from=from;S.first=Math.floor(from/STEP);
  S.started=false;S.pending=false;S.stalled=false;S.requests=new Set();S.controller=new AbortController();S.netAt=performance.now();
  t.value=from;shown.value=S.first*STEP;ready.value=from;end.value=Math.min(STOP,mode==='fault'?12000:mode==='seek'?from+4800:(mode==='original'||mode==='fast')?32000:STOP);controlMode.value=false;phase.value=0;
  setItems([]);setRetained(true);slots.value=[];setLabel('Preparing '+mode+'…');
  try{const wire=await openWire(S.controller.signal);if(gen!==S.gen)return;S.wire=wire;fetchSlot(S.first,gen);}
  catch(e){if(gen===S.gen){S.on=false;setLabel(String(e));console.error('STREAM_ERROR',String(e));}}
 }
 return <View style={{flex:1,backgroundColor:'#12201c',paddingTop:48,alignItems:'center'}}>
  <Text style={{color:'#eee4ce',fontWeight:'bold'}}>Word Open · streamed Skia motion</Text>
  <Text style={{color:'#eee4ce'}}>{label}</Text>
  <Canvas android={{backingView:'SurfaceView',opaque:false,fixedFrameRate:rateHint}} style={{width:w,height:h,backgroundColor:'#101613',marginTop:8}}>{retained?<RetainedPicture slots={slots} clock={t} position={shown} profile={false} width={w} height={h}/>:items.map(entry=><Window width={w} height={h} key={entry.i} entry={entry} shown={shown} t={t}/>)}</Canvas>
  <Pressable accessibilityLabel="Play streamed Word Open" onPress={()=>play('clean')} style={{paddingHorizontal:26,paddingVertical:12,marginTop:6,backgroundColor:'#354f44',borderRadius:12}}><Text style={{color:'#fff'}}>{fontsOK?'Play streamed Word Open':'Loading…'}</Text></Pressable>
  <View style={{flexDirection:'row'}}>{['original','fast'].map(m=><Pressable key={m} accessibilityLabel={m} onPress={()=>play(m,20000)} style={{padding:10,margin:3}}><Text style={{color:'#fff'}}>{m==='original'?'Inline 20–32':'30 Hz hint 20–32'}</Text></Pressable>)}</View>
 </View>;
}
registerRootComponent(App);
