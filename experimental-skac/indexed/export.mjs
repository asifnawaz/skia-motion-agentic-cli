import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
const [repo,dir]=process.argv.slice(2);
const {assetRuntime}=await import(pathToFileURL(join(repo,'src/asset-runtime.js')));
const rt=assetRuntime();
const names=fs.readdirSync(dir).filter(f=>/^chunk-\d+\.skmotion$/.test(f)).sort((a,b)=>+a.slice(6,-9)- +b.slice(6,-9));
const objects=[], indexes=new Map();
function intern(value){
 const raw=JSON.stringify(value);
 if(indexes.has(raw))return indexes.get(raw);
 const id=objects.length;indexes.set(raw,id);objects.push(value);return id;
}
function nodeToIds(n,needed){
 if(n.kind==='group'){
  n={...n,children:n.children.map(c=>nodeToIds(c,needed))};
 }
 const id=intern(n);needed.add(id);return id;
}
function toNode(id){
 const n=objects[id];
 assert.ok(n);
 return n.kind==='group'?{...n,children:n.children.map(toNode)}:n;
}
const win=names.map((f,i)=>{
 const bytes=fs.readFileSync(join(dir,f)), asset=rt.parseAsset(bytes);
 const {clips,artboard,machine,channels,...global}=asset;
 const needed=new Set();
 const data={n:artboard.nodes.map(n=>nodeToIds(n,needed)),c:channels,
  layers:machine.layers.map(l=>intern(l)),
  clips:Object.fromEntries(Object.entries(clips).map(([name,c])=>[name,[intern({...c,tracks:undefined}),Object.fromEntries(Object.entries(c.tracks).map(([k,v])=>[k,intern(v)]))]]))};
 for(const id of data.layers)needed.add(id);
 for(const [id,tracks] of Object.values(data.clips)){needed.add(id);for(const id of Object.values(tracks))needed.add(id);}
 // Prove that indexes recover the exact validated source (no sampling, rounding, or recomputed easing).
 const restored={...global,artboard:{...artboard,nodes:data.n.map(toNode)},channels:data.c,machine:{...machine,layers:data.layers.map(id=>objects[id])},
  clips:Object.fromEntries(Object.entries(data.clips).map(([name,[id,tracks]])=>[name,{...objects[id],tracks:Object.fromEntries(Object.entries(tracks).map(([k,j])=>[k,objects[j]]))}]))};
 assert.deepEqual(JSON.parse(JSON.stringify(restored)),asset);rt.parseAssetSource(JSON.stringify(restored));
 return {i,source:bytes,data,needed,base:[{...global},artboard.width,artboard.height,{...machine,layers:undefined}]};
});
for(const w of win)assert.deepEqual(w.base,win[0].base);
const gzip=b=>gzipSync(b,{level:6});
const seen=new Set(), packets=[];
function packet(body){const raw=Buffer.from(JSON.stringify(body));const gz=gzip(raw);const sha256=createHash('sha256').update(gz).digest('hex');return {body,gz,sha256};}
for(const w of win){
 const fresh=[...w.needed].filter(id=>!seen.has(id)).sort((a,b)=>a-b);
 const deps=[...new Set([...w.needed].filter(id=>seen.has(id)).map(id=>packets.findIndex(p=>Object.hasOwn(p.body.add,id))))].sort((a,b)=>a-b);
 assert.ok(deps.every(i=>i>=0&&i<w.i));
 const base=w.i===0?{base:w.base}:{};
 const p=packet({...base,...w.data,add:Object.fromEntries(fresh.map(id=>[id,objects[id]]))});
 packets.push({...p,deps}); for(const id of fresh)seen.add(id);
}
const data=packets.map((p,i)=>({i,ms:i*4500,end:Math.min((i+1)*4500,44600),b:p.gz.length,requires:p.deps,sha256:p.sha256}));
const index=packet({schema:'skac.stream-probe/1',base:0,fps:30,windows:data});
const total=packets.reduce((a,p)=>a+p.gz.length,index.gz.length);
const original=win.reduce((a,w)=>a+gzip(w.source).length,0);
const baseline=Number(process.env.BASELINE);
const ceiling=(4500-600)*(1e6/8-61000/8)/1000;
console.log(JSON.stringify({exactRoundTrips:win.length,index:index.gz.length,opening:packets[0].gz.length+index.gz.length,originalIndexedCandidate:total,standalone:original,wholePack:baseline,biggestContinuation:Math.max(...data.slice(1).map(p=>p.b)),perWindowCeilingAt1Mbps:ceiling,segments:data.map(({sha256,...p})=>p)},null,2));
const {gunzipSync}=await import('node:zlib');
function restore(i,store){
 const decode=j=>JSON.parse(gunzipSync(packets[j].gz,'utf8').toString('utf8'));
 const packet=decode(i);
 for(const j of [...new Set([0,...packets[i].deps,i])]){
   for(const [k,v] of Object.entries(decode(j).add))store.set(+k,v);
 }
 function deref(id){assert.ok(store.has(id), 'missing '+id);return store.get(id);}
 const unfold=id=>{
  const n=deref(id);
  return n.kind==='group'?{...n,children:n.children.map(unfold)}:n;
 };
 const [meta,width,height,machine]=decode(0).base;
 return {...meta,artboard:{width,height,nodes:packet.n.map(unfold)},channels:packet.c,
   machine:{...machine,layers:packet.layers.map(deref)},
   clips:Object.fromEntries(Object.entries(packet.clips).map(([k,[id,t]])=>[k,{...deref(id),tracks:Object.fromEntries(Object.entries(t).map(([n,r])=>[n,deref(r)]))}]))};
}
for(let i=packets.length-1;i>=0;i--){
 const restored=restore(i,new Map());
 assert.deepEqual(rt.parseAssetSource(JSON.stringify(restored)),rt.parseAsset(win[i].source));
}
console.error('All ten decoded packets independently reconstructed from declared dependencies.');
const target=process.argv[4];
if(target){
 fs.mkdirSync(target,{recursive:true});
 packets.forEach((packet,i)=>fs.writeFileSync(join(target,`chunk-${i}.json.gz`),packet.gz));
 fs.writeFileSync(join(target,'index.json.gz'),index.gz);
}
