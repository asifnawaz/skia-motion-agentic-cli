// Self-contained smoke test for the archived algorithms. No app, media, or network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {wrap,parseHeader} from './probes/hitch-first/inline-stream-header/container.mjs';
import {indexedPlayer,preparedScope,byteWindowStore} from './indexed/indexed-player.mjs';
import {requestPacket,latestSeek} from './indexed/packet-request.mjs';

const src=import.meta.dirname;
const root=mkdtempSync(join(tmpdir(),'skac-synthetic-'));
const wire=join(root,'wire'), hints=join(src,'probes/hitch-first/inline-stream-header');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const gzip=x=>gzipSync(JSON.stringify(x));
function run(...args) {
  const r=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit'});
  assert.equal(r.status,0,'failed: '+args.join(' '));
}
try {
  mkdirSync(wire);
  const node={kind:'ellipse',x:2,y:3,width:4,height:6,fill:'#4499BB'};
  const frames=Array.from({length:10},(_,i)=>({
    schema:'skac.asset/1',name:'Synthetic',artboard:{width:100,height:100,nodes:[node,{...node,x:i+10}]},
    channels:{offset:i},clips:{idle:{ms:44600,tracks:{}}},
    machine:{schema:'skac.machine/1',layers:[{name:'base',entry:'idle',states:{idle:{clip:'idle'}}}]}
  }));
  const parts=frames.map((f,i)=>gzip({
    ...(i===0?{base:[{schema:f.schema,name:f.name},100,100,{schema:f.machine.schema}]}:{}),
    add:{...(i===0?{0:node,1:f.machine.layers[0],2:{ms:44600}}:{}),[3+i]:f.artboard.nodes[1]},
    n:[0,3+i],c:f.channels,layers:[1],clips:{idle:[2,{}]}
  }));
  const windows=parts.map((b,i)=>({i,ms:4500*i,end:Math.min((i+1)*4500,44600),
    b:b.length,sha256:hash(b),requires:i?[0]:[]}));
  const index={schema:'skac.stream-probe/1',base:0,fps:30,windows};
  const data=new Map([['index.json.gz',gzip(index)],...parts.map((b,i)=>['chunk-'+i+'.json.gz',b])]);
  for (const [name,bytes] of data) writeFileSync(join(wire,name),bytes);
  const player=indexedPlayer({load:name=>data.get(name),limit:400});
  for (const ms of [0,4499.99,4500,9000,22433,22500,44600,44599,0,...windows.map(w=>w.ms)]) {
    const n=Math.min(9,Math.floor(ms/4500));
    const item=player.seek(ms);
    assert.equal(item.i,n);assert.deepEqual(item.asset,frames[n]);
    assert.equal(item.drawingIds.get(item.asset.artboard.nodes[0]),0);
    assert.ok(player.stats().peak<=400);
  }
  assert.throws(()=>player.seek(44601),/outside timeline/);
  player.dispose();assert.equal(player.stats().retained,0);assert.throws(()=>player.seek(1),/disposed/);
  const corrupt=indexedPlayer({load:name=>name==='chunk-5.json.gz'?Buffer.alloc(parts[5].length):data.get(name),limit:400});
  assert.throws(()=>corrupt.seek(22500),/bad chunk/);corrupt.dispose();
  const bytes=new Uint8Array(1<<20).subarray(0,32);
  const store=byteWindowStore({limit:32,load:()=>bytes});
  assert.equal(store.get(0).buffer.byteLength,32);
  store.get(1);assert.equal(store.stats().entries,1);
  const s=preparedScope();s.bind({});const id=s.identity(17,'text');s.bind({});
  assert.notEqual(s.identity(17,'text'),id);assert.equal(s.identity(17,'mesh'),null);s.dispose();
  assert.deepEqual(readFileSync(join(src,'indexed/packet-request.mjs')),readFileSync(join(src,'mobile/packet-request.js')));
  const seek=latestSeek(), old=seek.begin(), current=seek.begin();
  const call=(body,expected=windows[1],signal=current.signal)=>requestPacket({
    url:'fixture',signal,expected,hash,limit:65536,fetcher:async()=>new Response(body)
  });
  assert.deepEqual(Buffer.from(await call(parts[1])),parts[1]);
  await assert.rejects(call(parts[1].subarray(1)),{code:'packet-short'});
  await assert.rejects(call(Buffer.alloc(parts[1].length)),{code:'packet-hash'});
  await assert.rejects(call(parts[1],{b:65537}),{code:'packet-budget'});
  await assert.rejects(call(parts[1],windows[1],old.signal),{code:'seek-abandoned'});
  assert.equal(seek.commit(old,()=>assert.fail('obsolete seek')),false);
  assert.equal(seek.commit(current,()=>{}),true);seek.close();
  // The historical lookahead tests expect specific filenames and an event time.
  // Supply that shape with made-up counts, not original captured packets.
  const workload=windows.map(({i})=>i===4?[[20,16,2,0,0],[4433,16,2]]:[[1,0,0,0,0]]);
  for(const n of ['container.mjs','lookahead.mjs','lookahead.test.mjs'])copyFileSync(join(hints,n),join(root,n));
  const original=wrap(gzip(index),parts),hinted=wrap(gzip({...index,workload}),parts);
  assert.equal(parseHeader(original).totalBytes,original.byteLength);
  writeFileSync(join(root,'example-scene.skms'),original);
  writeFileSync(join(root,'example-scene-hints.skms'),hinted);
  const tests=readdirSync(join(src,'probes/hitch-first'),{recursive:true})
    .filter(f=>/\.test\.[mc]js$/.test(f)&&!f.endsWith('lookahead.test.mjs')).sort()
    .map(f=>join(src,'probes/hitch-first',f));
  run('--test','--test-concurrency=2',...tests,join(root,'lookahead.test.mjs'));
  for(const module of ['ui-handoff-probe/test.mjs','ui-handoff-probe/minimal-test.mjs','stream-decode-probe/test.mjs'])
    run(join(src,'probes',module),wire);
  if(process.argv[2]){
    const repo=resolve(process.argv[2]), fixtures=join(root,'motion');
    mkdirSync(fixtures);
    frames.forEach((f,i)=>writeFileSync(join(fixtures,'chunk-'+i*4500+'.skmotion'),JSON.stringify(f)));
    run(join(src,'indexed/export.mjs'),repo,fixtures,wire);
    run(join(src,'indexed/indexed.test.mjs'),repo,fixtures);
  }
  console.log('PASS: synthetic index, bounded seek, independent ownership, integrity and cancellation');
} finally {
  rmSync(root,{recursive:true,force:true});
}
