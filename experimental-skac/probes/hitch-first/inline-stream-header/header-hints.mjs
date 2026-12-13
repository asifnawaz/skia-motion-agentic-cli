import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync,gzipSync} from 'node:zlib';
import {parseHeader,wrap} from './container.mjs';
const [repo,source,out]=process.argv.slice(2);
const {assetRuntime}=await import(pathToFileURL(join(repo,'src/asset-runtime.js')));
const {indexedPlayer}=await import(pathToFileURL(join(source,'indexed-player.mjs')));
const rt=assetRuntime();
const p=indexedPlayer({load:n=>fs.readFileSync(join(source,'wire',n)),limit:192*1024});
const header=fs.readFileSync(join(source,'wire/index.json.gz'));
const index=JSON.parse(gunzipSync(header));
const parts=index.windows.map(({i})=>fs.readFileSync(join(source,'wire','chunk-'+i+'.json.gz')));
function active(nodes, channels){
 const pri=[0,0,0,0,0]; // visible draw leaves, glows, layers, clips, paths
 function scalar(x, fallback){
  return typeof x==='string' ? channels[x]??fallback : x??fallback;
 }
 function mark(xs){
  for(const n of xs){
   const alpha=scalar(n.opacity,1);
   if(alpha<=0)continue;
   if(n.kind==='group'){
    if(n.clip)pri[3]++;
    if(alpha<1||n.blend||scalar(n.blur,0)>0)pri[2]++;
    mark(n.children);
   }else{
    pri[0]++;
    if(n.kind==='path')pri[4]++;
    if(n.kind==='text'&&n.glow&&scalar(n.glow.opacity,1)>0&&scalar(n.glow.sigma,0)>0)pri[1]++;
   }
  }
 }
 mark(nodes);return pri;
}
const checkpoints=[];
const workload=index.windows.map(w=>{
 const packed=p.seek(w.ms);
 const a=rt.parseAssetSource(JSON.stringify(packed.asset));
 const times=Array.from({length:Math.ceil((w.end-w.ms)*.03)},(_,i)=>w.ms+i*1000/30).filter(t=>t<w.end);
 const traces=rt.traceAsset(a,times,[],false);
 const peak=[0,0,0,0,0], events=[];
 let last=[];
 for(let i=0;i<times.length;i++){
  const x=active(a.artboard.nodes,traces[i].channels);
  x.forEach((v,k)=>peak[k]=Math.max(peak[k],v));
  // Carry only meaningful upward steps after opening, with a small explicit cap.
  if(i&&events.length<4&&(x[1]-last[1]>=4||x[2]-last[2]>=12)){
    const t=Math.round(times[i]-w.ms);
    events.push([t,x[1],x[2]]);
  }
  last=x;
 }
 checkpoints.push({window:w.i,from:w.ms,to:w.end,peak,events});
 return [peak,...events];
});
p.dispose();
const gz=gzipSync(Buffer.from(JSON.stringify({...index,workload})),{level:6});
const pack=wrap(gz,parts), after=parseHeader(pack);
assert.equal(after.windows.length,parts.length);
fs.writeFileSync(out,pack);
console.log(JSON.stringify({indexBefore:header.length,indexWithHints:gz.length,extraBytes:gz.length-header.length,
 headerWithHints:after.headerBytes,startupWithHints:after.startupBytes,workloadFields:['drawLeaves','activeBlurredTextGlows','compositingGroups','clips','pathDraws'],
 limitations:'Conservative source counts; does not expand repeats and is not a GPU timing model; runtime may ignore all hints.',
 checkpoints},null,2));
