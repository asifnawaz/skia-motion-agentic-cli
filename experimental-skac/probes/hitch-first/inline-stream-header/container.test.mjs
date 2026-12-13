import {test} from 'node:test';import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {parseHeader,prelude,verifyPacket,wrap} from './container.mjs';
const packets=[Buffer.from('opening'),Buffer.from('continuation')];
const gzip=x=>gzipSync(Buffer.from(JSON.stringify(x)));
const windows=packets.map((b,i)=>({i,ms:i*1000,end:(i+1)*1000,b:b.length,requires:i?[0]:[],sha256:createHash('sha256').update(b).digest('hex')}));
const index={schema:'skac.stream-probe/1',base:0,fps:30,windows};
test('can read only first block before seeking and verify independently',()=>{
 const b=wrap(gzip(index),packets);
 const p=prelude(b.subarray(0,16)), x=parseHeader(b.subarray(0,p.startupBytes));
 assert.equal(x.totalBytes,b.length);
 for(const w of x.windows) assert.deepEqual(verifyPacket(w,b.subarray(w.offset,w.last+1)),packets[w.i]);
 assert.equal(x.windows[0].last+1,p.startupBytes);
});
test('rejects truncation, mismatched metadata, forward dependencies and corrupt byte ranges',()=>{
 const b=wrap(gzip(index),packets);
 assert.throws(()=>parseHeader(b.subarray(0,20)),/truncated/);
 const c=Buffer.from(b);c.writeUInt32LE(0x7fffffff,8);
 assert.throws(()=>parseHeader(c),/invalid lengths/);
 assert.throws(()=>wrap(gzip({...index,windows:[{...windows[0],requires:[1]},windows[1]]}),packets),/invalid window/);
 assert.throws(()=>wrap(gzip(index),[Buffer.from('badData'),packets[1]]),/packet integrity/);
});
