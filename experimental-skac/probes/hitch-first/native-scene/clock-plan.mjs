// Compile an authored passive timeline into per-track clock metadata, not
// sampled frames. Later layers own shared channels just as runtime pose does.
// Transitions, mixes, named clocks and state/host actions are a separate path.
const loopCodes={once:0,loop:1,pingpong:2};
const codes={linear:0,in:1,out:2,inOut:3,hold:4};
export function compilePassiveClockPlan(asset) {
 const {machine}=asset;
 if(machine.hits?.length||!Array.isArray(machine.layers)||!machine.layers.length) return {reason:'interactive or empty timeline'};
 const byChannel=new Map();
 for(const l of machine.layers){
  if(l.clock||l.transitions?.length||typeof l.entry!=='string'||Object.keys(l.states).length!==1)
    return {reason:'transition or named clock requires state runtime'};
  const s=l.states[l.entry], rate=s?.speed??1, mode=s?.loop??'once', clip=asset.clips[s?.clip];
  if(!s||s.blend||s.on_enter?.length||s.on_exit?.length||!clip||!Number.isFinite(rate)||rate<=0||
     !Number.isFinite(clip.ms)||clip.ms<0||!Object.hasOwn(loopCodes,mode))
   return {reason:'unsupported state or clip'};
  for(const [name,track] of Object.entries(clip.tracks))
   byChannel.set(name,{track,rate,mode:loopCodes[mode],span:clip.ms});
 }
 const names=[],keys=[],offsets=[0],spans=[],rates=[],modes=[];
 for(const [name, {track,rate,mode,span}] of byChannel){
  if(!track.length) return {reason:'empty track'};
  let prev=-Infinity;
  for(const [t,v,e] of track){
   if(!Number.isFinite(t)||t<0||t>span||t<=prev||!Number.isFinite(v)||(e!==undefined&&!Object.hasOwn(codes,e)))return {reason:'invalid track'};
   keys.push(t,v,e===undefined?0:codes[e]);prev=t;
  }
  names.push(name);offsets.push(keys.length/3);
  rates.push(rate);modes.push(mode);spans.push(span);
 }
 return {keys,offsets,names,rates,modes,spans};
}
export function passiveLocalMs(t,span,rate,mode){
 if(!span)return 0;
 const local=Math.max(0,t)*rate;
 if(mode===0)return Math.min(local,span);
 if(mode===1)return local%span;
 const p=local%(2*span);return p<=span?p:2*span-p;
}
