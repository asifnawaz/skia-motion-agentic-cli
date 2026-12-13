import assert from 'node:assert/strict';
import test from 'node:test';
import {planNativeClip} from './dot-native-plus-clip-plan-0830.mjs';
const ellipse={kind:'ellipse',x:1,y:0,width:10,height:10,fill:'#ff0033'};
const sample=(nodes)=>({artboard:{width:100,height:100,nodes},channels:{zoom:2},clips:{play:{ms:2000,tracks:{move:[[0,0],[2000,300,'inOut']]}}}});
test('retains actual immutable draws in source order; dynamic transforms bind once',()=>{
 const n={kind:'group',x:'move',scaleY:'zoom',children:[ellipse]};
 const q=planNativeClip(sample([ellipse,n,ellipse]),'play');
 assert.deepEqual(q.ops,[
   {op:'picture',index:0},{op:'save',values:[[0,0],[0,-1],[0,-1],[1,-1],[2,-1],[1,-1]]},
   {op:'picture',index:1},{op:'restore'},{op:'picture',index:2}]);
 assert.deepEqual(q.keys,[0,0,0,2000,300,3]);
 assert.deepEqual(q.offsets,[0,2]);
 assert.equal(q.pictures[0],ellipse);
});
test('reject rather than silently flatten animated alpha, filters or text semantics',()=>{
 for(const n of [
  {...ellipse,x:'move',feather:'move'},
  {kind:'group',x:'move',blur:1,children:[ellipse]},
  {kind:'group',x:'move',clip:[],children:[ellipse]},
  {kind:'text',text:{value:'title'}},
  {kind:'group',anchor:{x:'right'},children:[ellipse]},
 ])assert.ok(planNativeClip(sample([n]),'play').reason);
});
test('null/constant bindings and unknown ease',()=>{
 const q=planNativeClip(sample([{kind:'group',x:'move',rotation:'missing',children:[ellipse]}]),'play');
 assert.ok(q.reason);
 const a=sample([ellipse]);a.clips.play.tracks.move[1][2]='fast';
 assert.equal(planNativeClip(a,'play').reason,'invalid track');
});
test('nested opacity has a paired restore and uses the reference layer bounds',async()=>{
 const {attachLayerBounds}=await import('./dot-native-plus-clip-plan-0830.mjs');
 const group={kind:'group',opacity:'move',children:[ellipse]};
 const p=planNativeClip(sample([group]),'play');
 assert.deepEqual(p.ops[0],{op:'save',values:[[0,-1],[0,-1],[0,-1],[1,-1],[1,-1],[0,0]],end:2});
 attachLayerBounds(p,new Map([[group,{kind:'group',layerBounds:[0,1,11,12]}]]));
 assert.deepEqual(p.ops[0].bounds,[0,1,11,12]);
});
test('text fade keeps glyphs and glow together, without approximating glow',()=>{
 const text={kind:'text',text:'Test',opacity:'move',glow:{sigma:2,color:'#ffffff'}};
 const q=planNativeClip(sample([text]),'play');
 assert.deepEqual(q.unfade,[0]);
 assert.equal(q.ops[0].end,2);
 assert.equal(q.pictures[0],text);
 assert.ok(planNativeClip(sample([{...text,glow:{...text.glow,sigma:'move'}}]),'play').reason);
});

test('a solid primitive binds coordinates and exact paint components natively',()=>{
 const q=planNativeClip(sample([{...ellipse,opacity:'move',fill:'#AA9200AB'}]),'play');
 assert.deepEqual(q.ops,[{op:'shape',oval:true,color:[170,146,0,171],values:[[1,-1],[0,-1],[10,-1],[10,-1],[0,-1],[0,0]]}]);
 assert.equal(q.pictures.length,0);
});
test('hybrid stays inside the original parent transform and falls back whole for a dynamic clip',async()=>{
 const {planHybridTimeline}=await import('./dot-native-plus-clip-plan-0830.mjs');
 const one={kind:'path',fill:'#CCCCCC',blend:'plus',commands:[['M','move',0]]};
 const two={kind:'group',clip:[['M','move',0]],children:[ellipse]};
 const a=sample([{kind:'group',x:'move',children:[one,ellipse,two]}]);
 a.machine={layers:[{entry:'one',states:{one:{clip:'play'}}}]};
 const p=planHybridTimeline(a,2000);
 assert.deepEqual(p.ops.map(o=>o.op),['save','reference','shape','reference','restore']);
 assert.deepEqual(p.fallbacks,[one,two]);
});
test('path compiler preserves live geometry, stroke width and trim as scalars',()=>{
 const path={kind:'path',commands:[['M','move',0],['L',0,900]],stroke:{
  color:'#D2F0EBFF',width:'move',cap:'round',join:'bevel',trim:{end:'move'}
 }};
 const p=planNativeClip(sample([path]),'play');
 assert.equal(p.ops[0].op,'path');
 assert.deepEqual(p.ops[0].commands,[['M',[0,0],[0,-1]],['L',[0,-1],[900,-1]]]);
 assert.deepEqual(p.ops[0].stroke,{color:[210,240,235,255],width:[0,0],start:[0,-1],end:[0,0],cap:1,join:2});
 assert.ok(planNativeClip(sample([{...path,stroke:{...path.stroke,dash:{intervals:[3,2]}}}]),'play').reason);
});
test('hybrid retains the additive boundary and fixed descendant clip; dynamic clip stays reference',async()=>{
 const {planHybridTimeline}=await import('./dot-native-plus-clip-plan-0830.mjs');
 const clip=[['M',0,0],['L',32,0],['L',32,32],['Z']];
 const a=sample([{kind:'group',blend:'plus',children:[
  {kind:'group',rotation:'move',clip,children:[ellipse]},
  {kind:'group',rotation:'move',clip:[['M','move',0]],children:[ellipse]}
 ]}]);
 a.machine={layers:[{entry:'one',states:{one:{clip:'play'}}}]};
 const p=planHybridTimeline(a,2000);
 assert.deepEqual(p.ops.map(x=>x.op),['save','save','shape','restore','reference','restore']);
 assert.equal(p.ops[0].blend,'plus');
 assert.equal(p.ops[0].end,5);
 assert.deepEqual(p.ops[1].clip,clip);
 assert.equal(p.fallbacks.length,1);
});
