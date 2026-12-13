import {compilePassiveClockPlan} from '../native-scene/clock-plan.mjs';
// Prototype: an exact, deliberately narrow native draw plan. A named clip
// owns time and channels. Use the current renderer for every admitted static
// draw, so it never approximates a path, filter, text, or blend.
const LIMIT=2048;
const ease={linear:0,in:1,out:2,inOut:3,hold:4};
const TRANSFORMS=['x','y','rotation','scaleX','scaleY','opacity'];
const base=[0,0,0,1,1,1];
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const safeGroup=new Set(['kind','children','points',...TRANSFORMS]);
const simpleShape=new Set(['kind','x','y','width','height','radius','opacity','fill','feather']);
const simplePath=new Set(['kind','commands','opacity','fill','stroke','feather']);
const strokeFields=new Set(['color','width','cap','join','trim']);
const pathArgs={M:2,L:2,Q:4,C:6,Z:0};
const capTypes={butt:0,round:1,square:2};
const joinTypes={miter:0,round:1,bevel:2};
const rgba=value=>typeof value==='string'&&/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value)?
 [1,3,5,7].map(i=>i===7&&value.length===7?255:parseInt(value.slice(i,i+2),16)):null;

export function planNativeTimeline(asset,ms){
 const clocks=compilePassiveClockPlan(asset);
 if(clocks.reason)return clocks;
 return planScene(asset,{ms},clocks);
}
export function planHybridTimeline(asset,ms){
 const clocks=compilePassiveClockPlan(asset);
 if(clocks.reason)return clocks;
 return planScene(asset,{ms},clocks,true);
}
export function planNativeClip(asset,name){
 return planScene(asset,asset.clips[name]);
}
function planScene(asset,clip,clockPlan,allowFallback=false){
 const board=asset.artboard;
 if(!clip||!finite(clip.ms)||clip.ms<=0||clip.ms>120000||!finite(board.width)||
    !finite(board.height)||board.width<=0||board.height<=0) return {reason:'unsupported clip or artboard'};
 if(board.nodes.some(n=>n.kind==='group'&&n.anchor))return {reason:'artboard anchors require host layout'};
 const channels=new Map((clockPlan?.names??Object.keys(clip.tracks)).map((key,i)=>[key,i]));
 const keys=[],offsets=[0],ops=[],pictures=[],groups=[],unfade=[],paints=[],fallbacks=[];
 const scalar=(v,d)=>v===undefined?[d,-1]:finite(v)?[v,-1]:
  typeof v==='string'&&channels.has(v)?[0,channels.get(v)]:
  typeof v==='string'&&finite(asset.channels[v])?[asset.channels[v],-1]:null;
 const dynamic=(v)=>{
  if(typeof v==='string') return channels.has(v);
  if(!v||typeof v!=='object') return false;
  if(Object.hasOwn(v,'value'))return true; // text binding, repeat count, and other host inputs
  return Object.entries(v).some(([k,x])=>k!=='points'&&dynamic(x));
 };
 function visit(node,depth){
  const collections=[ops,pictures,groups,unfade,paints,fallbacks];
  const before=collections.map(x=>x.length);
  if(visitNative(node,depth))return true;
  collections.forEach((x,i)=>{x.length=before[i];});
  // Unsupported branches are kept whole and drawn by the reference renderer
  // with exactly the same surrounding transform, layer and clip.
  if(!allowFallback||depth>64||ops.length>=LIMIT)return false;
  ops.push({op:'reference',index:fallbacks.length});fallbacks.push(node);return true;
 }
 function visitNative(node,depth){
  if(depth>64||ops.length>=LIMIT)return false;
  const moving=dynamic(node);
  const directStatic=allowFallback&&(
    (node.kind==='group'&&Object.keys(node).every(k=>safeGroup.has(k)))||
    ((node.kind==='ellipse'||node.kind==='roundRect')&&Object.keys(node).every(k=>simpleShape.has(k)))||
    (node.kind==='path'&&Object.keys(node).every(k=>simplePath.has(k))&&
      (!node.stroke||Object.keys(node.stroke).every(k=>strokeFields.has(k))))
  );
  if(!moving&&!directStatic){
   ops.push({op:'picture',index:pictures.length});pictures.push(node);
   return true;
  }
  // Reference draw wraps the complete glyph/wordmark/glow stack in one
  // alpha layer (no supplied bounds). Retain that complete stack as-is.
  if(moving&&node.kind==='text'&&typeof node.text==='string'&&!node.roll){
   const {opacity,...rest}=node;
   const alpha=scalar(opacity,1);
   if(!alpha||alpha[1]===-1||dynamic(rest))return false;
   ops.push({op:'save',values:[[0,-1],[0,-1],[0,-1],[1,-1],[1,-1],alpha],end:ops.length+2});
   unfade.push(pictures.length);
   ops.push({op:'picture',index:pictures.length});pictures.push(node);
   ops.push({op:'restore'});return true;
  }
  if((node.kind==='ellipse'||node.kind==='roundRect')&&Object.keys(node).every(k=>simpleShape.has(k))){
   if(!node.fill||dynamic(node.fill)||dynamic(node.feather))return false;
   const fill=typeof node.fill==='string'?node.fill:asset.palette?.[node.fill?.palette];
   const values=['x','y','width','height','radius','opacity'].map((k,i)=>scalar(node[k],i===5?1:0));
   if(values.includes(null))return false;
   const op={op:'shape',oval:node.kind==='ellipse',values};
   if(!node.feather&&typeof fill==='string'&&/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(fill)){
    op.color=[1,3,5,7].map(i=>i===7&&fill.length===7?255:parseInt(fill.slice(i,i+2),16));
   }else{
    op.paint=paints.length;paints.push(node);
   }
   ops.push(op);return true;
  }
  if(node.kind==='path'&&Object.keys(node).every(k=>simplePath.has(k))){
   if(dynamic(node.fill)||dynamic(node.feather)||node.commands.length>16384)return false;
   const commands=node.commands.map(([tag,...values])=>{
    if(pathArgs[tag]!==values.length)return null;
    const coords=values.map(v=>scalar(v,0));
    return coords.includes(null)?null:[tag,...coords];
   });
   const opacity=scalar(node.opacity,1), sigma=scalar(node.feather,0);
   if(!opacity||!sigma||sigma[1]>=0||commands.includes(null))return false;
   const op={op:'path',commands,values:[[0,-1],[0,-1],[0,-1],[0,-1],[0,-1],opacity],sigma:sigma[0]};
   if(node.stroke){
    const st=node.stroke;
    if(!Object.keys(st).every(k=>strokeFields.has(k)))return false;
    const color=rgba(typeof st.color==='string'?st.color:asset.palette?.[st.color?.palette]);
    const width=scalar(st.width,0),start=scalar(st.trim?.start,0),end=scalar(st.trim?.end,1);
    const cap=capTypes[st.cap??'butt'],join=joinTypes[st.join??'miter'];
    if(!color||!width||!start||!end||cap===undefined||join===undefined)return false;
    op.stroke={color,width,start,end,cap,join};
   }
   if(node.fill){op.paint=paints.length;paints.push(node);}
   ops.push(op);return true;
  }
  const plus=allowFallback&&node.blend==='plus';
  const clipped=allowFallback&&Array.isArray(node.clip);
  if(node.kind!=='group'||Object.keys(node).some(k=>!safeGroup.has(k)&&!(plus&&k==='blend')&&!(clipped&&k==='clip')))return false;
  const values=TRANSFORMS.map((key,i)=>scalar(node[key],base[i]));
  if(values.includes(null))return false;
  const op=plus?{op:'save',values,blend:'plus'}:{op:'save',values};
  if(clipped){
   if(node.clip.length===0||node.clip.length>16384)return false;
   const commands=node.clip.map(([tag,...coords])=>{
    if(!Object.hasOwn(pathArgs,tag)||pathArgs[tag]!==coords.length)return null;
    const fixed=coords.map(v=>scalar(v,0));
    return fixed.some(v=>!v||v[1]!==-1)?null:[tag,...fixed.map(v=>v[0])];
   });
   if(commands.includes(null))return false;
   op.clip=commands;
  }
  if(plus||values[5][1]!==-1||values[5][0]!==1){
   groups.push([ops.length,node]);
   op.end=-1;
  }
  ops.push(op);
  for(const child of node.children)if(!visit(child,depth+1))return false;
  if(op.end===-1)op.end=ops.length;
  ops.push({op:'restore'});
  return true;
 }
 if(!board.nodes.every(n=>visit(n,0))||ops.length>LIMIT)return {reason:'dynamic feature requires reference renderer'};
 if(!clockPlan)for(const [name] of channels){
  const track=clip.tracks[name];
  if(!track.length)return {reason:'empty track'};
  for(const [t,v,e] of track){
   if(!finite(t)||!finite(v)||(e!==undefined&&!Object.hasOwn(ease,e))) return {reason:'invalid track'};
   keys.push(t,v,e===undefined?0:ease[e]);
  }
  offsets.push(keys.length/3);
 }
 return {width:board.width,height:board.height,ms:clip.ms,ops,pictures,groups,unfade,paints,fallbacks,keys,offsets,...clockPlan};
}

// Copy only the renderer's actual group layer hint, not measured guesses.
export function attachLayerBounds(plan, sourceToDrawable){
 for(const [i,node] of plan.groups){
  const drawn=sourceToDrawable.get(node);
  if(!drawn||drawn.kind!=='group')throw Error('Skac native bounds source is missing');
  if(drawn.layerBounds)plan.ops[i].bounds=drawn.layerBounds;
 }
}
