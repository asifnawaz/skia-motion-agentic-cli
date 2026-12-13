import {gunzipSync,strFromU8} from './fflate';
import {fetch as expoFetch} from 'expo/fetch';
import {digest,CryptoDigestAlgorithm} from 'expo-crypto';
import {requestPacket} from './packet-request';
const ROOT='http://127.0.0.1:8877/';
const CAP=192*1024;
const hash=async b=>Array.from(new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256,b)),x=>x.toString(16).padStart(2,'0')).join('');
function decode(b,limit){
 if(b.length<18)throw Error('gzip header');
 const n=new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(b.length-4,true);
 if(n<1||n>limit)throw Error('decoded packet limit '+n);
 return JSON.parse(strFromU8(gunzipSync(b,{out:new Uint8Array(n)})));
}
export async function openWire(signal){
 const r=await expoFetch(ROOT+'index.gz',{signal});if(!r.ok)throw Error('index HTTP '+r.status);
 const b=new Uint8Array(await r.arrayBuffer());
 if(b.length>8192)throw Error('index limit');
 const ix=decode(b,128*1024);
 if(ix.schema!=='skac.stream-probe/1'||ix.windows.length!==10)throw Error('Unsupported index');
 // Fixture version is on loopback. Production still needs a trusted manifest or HTTPS distribution.
 const cache=new Map();let used=0,peak=0,wireBytes=b.length;
 async function packet(i,flag,seq){
  if(cache.has(i)){const b=cache.get(i);cache.delete(i);cache.set(i,b);return b;}
  const ctl=new AbortController(),stop=()=>ctl.abort();
  signal.addEventListener('abort',stop,{once:true});
  if(signal.aborted)ctl.abort();
  const timer=setTimeout(stop,4200);
  try{
   const expected=ix.windows[i];
   const b=await requestPacket({url:ROOT+'chunk-'+i+'.gz?run='+flag+'&seq='+seq,expected,signal:ctl.signal,hash,fetcher:expoFetch,limit:64*1024,context:{packet:i,attempt:seq}});
   wireBytes+=b.length;
   while(used+b.length>CAP&&cache.size){const k=cache.keys().next().value;used-=cache.get(k).length;cache.delete(k);}
   cache.set(i,b);used+=b.length;peak=Math.max(peak,used);
   console.log('WIRE',flag,i,b.length,used,peak);
   return b;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',stop);}
 }
 return {stats:()=>({wireBytes,retained:used,peak}),async asset(i,flag,seq){
  const part=ix.windows[i], objects=new Map();let base,chunk;
  for(const id of new Set([0,...part.requires,i])){
   const p=decode(await packet(id,flag,seq),8*1024*1024);
   if(id===0)base=p.base;
   for(const [id,obj] of Object.entries(p.add))objects.set(+id,obj);
   if(id===i)chunk=p;
  }
  function get(id){if(!objects.has(id))throw Error('missing object '+id);return objects.get(id);}
  function node(id){const n=get(id);return n.kind==='group'?{...n,children:n.children.map(node)}:n;}
  const [meta,width,height,machine]=base;
  return JSON.stringify({...meta,artboard:{width,height,nodes:chunk.n.map(node)},channels:chunk.c,
   machine:{...machine,layers:chunk.layers.map(get)},
   clips:Object.fromEntries(Object.entries(chunk.clips).map(([k,[id,t]])=>[k,{...get(id),tracks:Object.fromEntries(Object.entries(t).map(([n,r])=>[n,get(r)]))}]))});
 }};
}
