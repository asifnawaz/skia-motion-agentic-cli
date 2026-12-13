import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

export function byteWindowStore({limit, load}) {
 if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('invalid byte limit');
 const retained=new Map(), backing=new Map(); let held=0,peak=0;
 function evict(key){
  const bytes=retained.get(key);if(!bytes)return;retained.delete(key);
  const n=backing.get(bytes.buffer);
  if(n===1){backing.delete(bytes.buffer);held-=bytes.buffer.byteLength;}else backing.set(bytes.buffer,n-1);
 }
 return {
  get(key){
   if(retained.has(key)){const b=retained.get(key);retained.delete(key);retained.set(key,b);return b;}
   // Guarantee a tight immutable snapshot under this cache's ownership rather than pinning an external backing view.
   const b=Uint8Array.from(load(key));const charge=b.buffer.byteLength;
   if(charge>limit)return b;
   while(held+charge>limit&&retained.size)evict(retained.keys().next().value);
   retained.set(key,b);backing.set(b.buffer,1);held+=charge;peak=Math.max(peak,held);return b;
  },
  clear(){for(const key of retained.keys())evict(key);},
  stats(){return {retained:held,peak,entries:retained.size};},
 };
}
let nextSession=0;
export function preparedScope() {
 const session=++nextSession;
 // One session and one immutable binding owner. Logical IDs are not cache keys alone.
 // A rebind (even equivalent inputs) deliberately invalidates for correctness.
 let owner=null, namespace=0, disposed=false;
 return {
  bind(binding){
   if(disposed)throw Error('scope disposed');
   if(owner!==binding){owner=binding;namespace++;}
  },
  identity(id,kind){
   if(disposed||owner===null)throw Error('scope not bound');
   // No native image, shader or vertex references are retained by this identity layer.
   if(kind==='image'||kind==='mesh')return null;
   return session+':'+namespace+':'+id;
  },
  dispose(){owner=null;disposed=true;},
 };
}
export function indexedPlayer({load,limit}){
 const index=JSON.parse(gunzipSync(load('index.json.gz'),{maxOutputLength:1<<20}));
 if(index.schema!=='skac.stream-probe/1')throw Error('unsupported index');
 const byTime=index.windows;
 for(let i=0;i<byTime.length;i++){
  const w=byTime[i];if(w.i!==i||w.ms!==(i===0?0:byTime[i-1].end)||!(w.end>w.ms)
   ||!w.requires.every(p=>Number.isInteger(p)&&p>=0&&p<i))throw Error('invalid window '+i);
 }
 const store=byteWindowStore({limit,load(key){
  const bytes=load(`chunk-${key}.json.gz`),spec=byTime[key];
  if(bytes.length!==spec.b||createHash('sha256').update(bytes).digest('hex')!==spec.sha256)throw Error('bad chunk '+key);
  return bytes;
 }});
 let disposed=false;
 function seek(time){
  if(disposed)throw Error('player disposed');
  if(!Number.isFinite(time)||time<0||time>byTime.at(-1).end)throw RangeError('seek outside timeline');
  const w=byTime.find(x=>time<x.end)||byTime.at(-1);
  const objects=new Map(); let base,chunk;
  // Keep decoded dependency objects local to this window, not in the persistent wire cache.
  for(const i of new Set([0,...w.requires,w.i])){
   const p=JSON.parse(gunzipSync(store.get(i),{maxOutputLength:8<<20}));
   if(i===0)base=p.base;
   for(const [id,value] of Object.entries(p.add))objects.set(+id,value);
   if(i===w.i)chunk=p;
  }
  function deref(id){if(!objects.has(id))throw Error('missing stream object '+id);return objects.get(id);}
  const drawingIds=new WeakMap();
  function node(id){
   const n=deref(id);
   const out=n.kind==='group'?{...n,children:n.children.map(node)}:{...n};
   drawingIds.set(out,id);return out;
  }
  const [meta,width,height,machine]=base;
  return {i:w.i,drawingIds,asset:{...meta, artboard:{width,height,nodes:chunk.n.map(node)},channels:chunk.c,
   machine:{...machine,layers:chunk.layers.map(deref)},
   clips:Object.fromEntries(Object.entries(chunk.clips).map(([k,[id,t]])=>[k,{...deref(id),tracks:Object.fromEntries(Object.entries(t).map(([n,r])=>[n,deref(r)]))}]))}};
 }
 return {seek,stats:store.stats,dispose(){disposed=true;store.clear();}};
}
