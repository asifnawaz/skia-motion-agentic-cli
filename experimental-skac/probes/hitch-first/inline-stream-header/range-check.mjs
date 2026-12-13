import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {prelude,parseHeader,verifyPacket} from './container.mjs';
const pack=fs.readFileSync(process.argv[2]);
const requested=[];
const s=http.createServer((req,res)=>{
 const m=/^bytes=(\d+)-(\d+)$/.exec(req.headers.range??'');
 if(!m){res.writeHead(416).end();return;}
 const [,a,b]=m.map(Number);
 if(b<a||b>=pack.length){res.writeHead(416).end();return;}
 requested.push([a,b]);res.writeHead(206,{'Content-Type':'application/octet-stream',
   'Content-Range':`bytes ${a}-${b}/${pack.length}`,'Content-Length':b-a+1,
   'Accept-Ranges':'bytes',ETag:'"skms-test-fixture"'}).end(pack.subarray(a,b+1));
});
await new Promise(ok=>s.listen(0,'127.0.0.1',ok));
try{
 const root='http://127.0.0.1:'+s.address().port+'/example-scene.skms';
 let bytes=0;
 async function range(a,b){
  const res=await fetch(root,{headers:{Range:`bytes=${a}-${b}`, 'If-Range':'"skms-test-fixture"'}});
  assert.equal(res.status,206);assert.equal(res.headers.get('content-range'),`bytes ${a}-${b}/${pack.length}`);
  const v=Buffer.from(await res.arrayBuffer());assert.equal(v.length,b-a+1);bytes+=v.length;return v;
 }
 const initial=await range(0,15), p=prelude(initial);
 const startup=await range(16,p.startupBytes-1);
 const ix=parseHeader(Buffer.concat([initial,startup]));
 assert.equal(ix.totalBytes,pack.length);
 verifyPacket(ix.windows[0],startup.subarray(p.indexBytes));
 assert.equal(bytes,p.startupBytes);
 const target=ix.windows[5];
 for(const id of [...new Set([...target.requires,5])].filter(n=>n!==0)){
  const w=ix.windows[id];verifyPacket(w,await range(w.offset,w.last));
 }
 assert.ok(bytes<pack.length);assert.equal(new Set(requested.map(JSON.stringify)).size,requested.length);
 console.log(JSON.stringify({prefixFirst:16,header:p.headerBytes,startupBytes:p.startupBytes,whole:pack.length,bytesAfterDirectSeek:bytes,rangeRequests:requested},null,2));
}finally{s.close();}
