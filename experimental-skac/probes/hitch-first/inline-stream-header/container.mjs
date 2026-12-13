import {parseWorkload} from './lookahead.mjs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const MAGIC='SKMS', VERSION=1, FIXED=16;
const MAX_INDEX=8192, MAX_PACKET=65536, MAX_PACKETS=128, INDEX_UNZIPPED=128*1024;
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=message=>{throw new Error('SKMS: '+message);};
export function prelude(bytes){
 if(bytes.length<FIXED||bytes.toString('ascii',0,4)!==MAGIC) fail('missing prelude');
 if(bytes[4]!==VERSION||bytes.subarray(5,8).some(v=>v!==0)) fail('unsupported version or flags');
 const indexBytes=bytes.readUInt32LE(8), openBytes=bytes.readUInt32LE(12);
 if(!indexBytes||indexBytes>MAX_INDEX||!openBytes||openBytes>MAX_PACKET)fail('invalid lengths');
 return {indexBytes,openBytes,headerBytes:FIXED+indexBytes,startupBytes:FIXED+indexBytes+openBytes};
}
export function parseHeader(bytes){
 const a=prelude(bytes);
 if(bytes.length<a.headerBytes)fail('truncated index');
 const index=JSON.parse(gunzipSync(bytes.subarray(FIXED,a.headerBytes),{maxOutputLength:INDEX_UNZIPPED}).toString('utf8'));
 if(index?.schema!=='skac.stream-probe/1'||index.base!==0||index.fps!==30||
    !Array.isArray(index.windows)||!index.windows.length||index.windows.length>MAX_PACKETS)fail('invalid index');
 let offset=a.headerBytes,end=0;
 const windows=index.windows.map((w,i)=>{
   if(!w||w.i!==i||!Number.isSafeInteger(w.ms)||w.ms!==end||!Number.isSafeInteger(w.end)||
      w.end<=w.ms||!Number.isSafeInteger(w.b)||w.b<1||w.b>MAX_PACKET||
      !/^[0-9a-f]{64}$/.test(w.sha256)||!Array.isArray(w.requires)||
      w.requires.some(n=>!Number.isInteger(n)||n<0||n>=i)||new Set(w.requires).size!==w.requires.length)fail('invalid window '+i);
   const p={...w,offset,last:offset+w.b-1};
   offset+=w.b;end=w.end;
   return p;
 });
 if(windows[0].b!==a.openBytes)fail('opening mismatch');
 return {...a,windows,totalBytes:offset,workload:parseWorkload(windows,index.workload)};
}
export function wrap(indexGz,parts){
 const prefix=Buffer.alloc(FIXED);
 prefix.write(MAGIC,0,'ascii');prefix[4]=VERSION;
 prefix.writeUInt32LE(indexGz.length,8);prefix.writeUInt32LE(parts[0]?.length??0,12);
 const header=Buffer.concat([prefix,indexGz]), ix=parseHeader(header);
 if(ix.windows.length!==parts.length)fail('wrong number of chunks');
 for(const w of ix.windows) verifyPacket(w,parts[w.i]);
 return Buffer.concat([header,...parts]);
}
export function verifyPacket(packet,bytes){
 if(bytes.length!==packet.b||sha(bytes)!==packet.sha256)fail('packet integrity '+packet.i);
 return bytes;
}
