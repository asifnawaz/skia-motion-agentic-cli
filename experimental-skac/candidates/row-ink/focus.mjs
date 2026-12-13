import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {compileFunction} from 'node:vm';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const [mode,root] = process.argv.slice(2);
const dir=join(process.cwd(),mode);
const {buildSync}=createRequire(dir+'/package.json')('esbuild');
const runtime=(await import(dir+'/src/asset-runtime.js')).assetRuntime();
const {skiaShim}=await import(dir+'/src/asset-canvaskit.js');
const ck=await (await import(dir+'/src/asset-text-layout.js')).loadCanvasKit();
const shim=skiaShim(ck,fs.readFileSync(join(dir,'templates/fonts/allo-1.0.3/Allo-Regular.otf')));
const labels=['Baseline','Candidate'];
let reads=0; const old=ck.Paragraph.prototype.getLineMetrics;
ck.Paragraph.prototype.getLineMetrics=function(){ reads++;return old.call(this); };
function compile(file){
 const contents=fs.readFileSync(file,'utf8');
 const b=buildSync({stdin:{contents,resolveDir:dir+'/runtime',loader:'ts',sourcefile:'asset-draw.ts'},bundle:true,write:false,platform:'node',format:'cjs',external:['react-native-skia']});
 const m={exports:{}};
 compileFunction(b.outputFiles[0].text,['module','exports','require'])(m,m.exports,n=>{assert.equal(n,'react-native-skia');return shim;});
 return m.exports;
}
const both=[compile(mode+'.ts'),compile(dir+'/runtime/asset-draw.ts')];
const slots={Bold:'SourceSans3-Bold.ttf',Semi:'SourceSans3-Semibold.ttf',Arabic:'UthmanTahaNaskh.otf',ArabicFb:'NotoNaskhArabic-Regular.ttf'};
const fonts = Object.fromEntries(Object.entries(slots).map(([name,path])=>[name,shim.Skia.Typeface.MakeFreeTypeFaceFromData(new Uint8Array(fs.readFileSync(root+'/assets/'+path)))]));
const report={mode,scenes:[]};
function run(a,rows,width,height){
 const digest=createHash('sha256');
 const prepared=both.map((m,i)=>{
  const store=new Map();globalThis.__skiaMotionCache=store;
  const images=m.decodeAssetImages(a);
  reads=0; const drawing=m.prepareAssetDrawing(a,images,a.fontSlots?fonts:{});
  const prepReads=reads; const surface=ck.MakeSurface(width,height);
  return {drawing,images,surface,canvas:surface.getCanvas(),store,prepReads,totalReads:0,peakReads:0,peakCache:0,hitchReads:0};
 });
 for(let i=0;i<rows.length;i++){
  const row=rows[i];
  const pixels=prepared.map((p,k)=>{
   globalThis.__skiaMotionCache=p.store;
   reads=0;p.canvas.clear(ck.TRANSPARENT);
   both[k].drawAsset(p.canvas,p.drawing,row.channels,width,height,p.images,row.values);
   p.surface.flush();
   p.totalReads+=reads;p.peakReads=Math.max(p.peakReads,reads);p.peakCache=Math.max(p.peakCache,p.store.size);
   if (Math.abs(row.t_ms-22433.33)<1)p.hitchReads=reads;
   return p.canvas.readPixels(0,0,{width,height,colorType:ck.ColorType.RGBA_8888,alphaType:ck.AlphaType.Premul,colorSpace:ck.ColorSpace.SRGB});
  });assert.ok(pixels[0]?.length===width*height*4&&pixels[1]?.length===width*height*4);
  assert.equal(Buffer.compare(pixels[0],pixels[1]),0,'mismatch '+a.name+' '+row.t_ms);digest.update(pixels[0]);
 }
 for(const p of prepared)p.surface.delete();
 const result={scene:a.name,width,height,frames:rows.length,sha256:digest.digest('hex'),...Object.fromEntries(prepared.map(({prepReads,totalReads,peakReads,peakCache,hitchReads},i)=>[labels[i],{prepReads,totalReads,peakReads,peakCache,hitchReads}]))};
 console.log(JSON.stringify(result)); report.scenes.push(result);
}
if(mode==='qa'){
 const a=runtime.parseAsset(fs.readFileSync(root+'/assets/control.skmotion'));
 const times=Array.from({length:Math.ceil(a.clips.main.ms*30/1000)+1},(_,n)=>n*1000/30);
 const rows=runtime.traceAsset(a,times,[],false);
 run(a,[0,210,344,457,555,628,671,672,673,674,675,686,741,831,866,884,953,1095,1288,1338].map(i=>rows[i]),270,480);
 const detailed=[672,673,674];
 run(a,detailed.map(i=>rows[i]),1080,1920);
}else{
 assert.throws(()=>runtime.parseAsset(fs.readFileSync(root+'/assets/control.skmotion')),/unsupported header flags/);
 const style={kind:'text',x:0,y:0,width:100,fontSize:18,fill:'#FA8732',fonts:['Bold']};
 const a=runtime.parseAsset(JSON.stringify({
 schema:'skac.asset/1',name:'MovingCaptions',artboard:{width:300,height:200,nodes:[
 {kind:'group',row:{gap:5,align:'center',plate:{padding:[4,6],fill:'#FFFFFF',widest:'888'}},x:'pos',y:80,children:[{...style,text:'Points'}, {...style,text:{value:'label'}},{...style,text:' '}]},
 {kind:'group',row:{gap:9,align:'center',direction:'rtl'},x:150,y:130,children:[{...style,fonts:['Arabic'],text:'الحمدُ',direction:'rtl'},{...style,fonts:['Arabic'],text:'لله',direction:'rtl',x:'dx'}]}]},
 fontSlots:Object.fromEntries(Object.keys(fonts).map(n=>[n,{}])),channels:{pos:150,dx:0},clips:{idle:{ms:0,tracks:{}}},machine:{schema:'skac.machine/1',values:{label:{type:'string',default:'1'}},layers:[{name:'active',entry:'idle',states:{idle:{clip:'idle'}}}]}
 }));
 run(a,Array.from({length:180},(_,n)=>({channels:{pos:150+Math.sin(n/10)*45,dx:n%12},values:{label:String(Math.floor(n/12))},t_ms:n*1000/30})),600,400);
}
fs.writeFileSync(mode+'-focus.json',JSON.stringify(report,null,2));
