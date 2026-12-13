import assert from 'node:assert/strict';
import fs from 'node:fs';
import {indexedPlayer} from './indexed-player.mjs';
const [repo,fixtures]=process.argv.slice(2);
const {assetRuntime}=await import(repo+'/src/asset-runtime.js');
const {renderAssetPNG}=await import(repo+'/src/asset-canvaskit.js');
const runtime=assetRuntime(),p=indexedPlayer({load:n=>fs.readFileSync('wire/'+n),limit:192*1024});
const refs=new Map();let parity=0;
for(const t of [22466.667,22500,23000,27000,31533.333,22500,20000,44600]){
 const {i,asset}=p.seek(t);
 if(!refs.has(i))refs.set(i,runtime.parseAsset(fs.readFileSync(fixtures+'/chunk-'+i*4500+'.skmotion')));
 const parsed=runtime.parseAssetSource(JSON.stringify(asset)),ref=refs.get(i);
 async function png(a){const [row]=runtime.traceAsset(a,[t],[],false);return renderAssetPNG(a,row.channels,row.values??{},{width:270,height:480});}
 assert.ok((await png(parsed)).equals(await png(ref)),`render mismatch at ${t}`);parity++;
}
p.dispose();
console.log(JSON.stringify({parity,viewport:'270x480',renderer:'CanvasKit',reference:'independently decoded existing motion windows, not live Pixel'},null,2));
