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
 const arms=[];
 const pct=(a,p)=>+a.slice().sort((x,y)=>x-y)[Math.floor(a.length*p)].toFixed(4);
 for(const idx of [1,0,0,1,1,0,0,1,1,0]){
  const m=both[idx];
  const images=m.decodeAssetImages(a);globalThis.__skiaMotionCache=new Map();
  reads=0;
  const start=performance.now(),drawing=m.prepareAssetDrawing(a,images,fonts),prep=performance.now()-start,prepReads=reads;
  const rect=ck.XYWHRect(0,0,width,height);
  const timings=[];reads=0;let special;
  for(const row of rows){
    const initial=reads;
    const at=performance.now();
    const recorder=new ck.PictureRecorder();
    const c=recorder.beginRecording(rect);
    m.drawAsset(c,drawing,row.channels,width,height,images,row.values);
    const picture=recorder.finishRecordingAsPicture();
    const elapsed=performance.now()-at;
    if(Math.abs(row.t_ms-22433.33)<1)special={elapsed,reads:reads-initial};
    timings.push(elapsed);picture.delete();recorder.delete();
  }
  arms.push({arm:labels[idx],prepReads,drawReads:reads,prep,p50:pct(timings,0.5),p95:pct(timings,0.95),p99:pct(timings,0.99),special});
 }
 console.log(JSON.stringify(arms,null,2)); report.scenes.push({name:a.name,totalFrames:rows.length,arms});
}
if(mode==='qa'){
 const a=runtime.parseAsset(fs.readFileSync(root+'/assets/control.skmotion'));
 const times=Array.from({length:Math.ceil(a.clips.main.ms*30/1000)+1},(_,n)=>n*1000/30);
 const rows=runtime.traceAsset(a,times,[],false);
 run(a,rows.filter(r=>r.t_ms>=20000&&r.t_ms<=32000),1080,1920);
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
fs.writeFileSync(mode+'-record.json',JSON.stringify(report,null,2));
