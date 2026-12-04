// Original vector art. Reusable named parts, small path notation, and explicit pivots.
// The turnaround was a visual reference only; neither asset includes bitmap art.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const out=process.argv[2] ?? 'skia-motion-out/catu-benchmark';
mkdirSync(out,{recursive:true});
const c={ink:'#2E2528',fur:'#D88343',shadow:'#9C512F',cream:'#F6DDAD',g:'#164947',g2:'#286462',g3:'#103330',sand:'#D4B790',sandDark:'#A88766',green:'#9CBF67'};
const counts={M:2,L:2,Q:4,C:6,Z:0};
function path(d,fill,stroke,width=1.7) {
  const tokens=d.trim().split(/\s+/),commands=[];
  for(let i=0;i<tokens.length;){
    const op=tokens[i++],arity=counts[op];
    if(arity===undefined)throw new Error('Bad path op '+op);
    const values=tokens.slice(i,i+arity).map(Number);
    if(values.length!==arity||values.some(x=>!Number.isFinite(x)))throw new Error('Unbounded path op '+op);
    commands.push([op,...values]);i+=arity;
  }
  return {kind:'path',commands,...(fill?{fill}:{}),...(stroke?{stroke:{color:stroke,width,cap:'round',join:'round'}}:{})};
}
const P=(d,f,s=c.ink)=>path(d,f,s);
const L=(d,s,width=1.4)=>path(d,null,s,width);
const E=(x,y,w,h,fill)=>({kind:'ellipse',x,y,width:w,height:h,fill});
const R=(x,y,w,h,r,fill)=>({kind:'roundRect',x,y,width:w,height:h,radius:r,fill});
const G=(x,y,children,extra={})=>({kind:'group',x,y,children,...extra});
const glow=(x,y,r,a,b)=>({kind:'radial',x,y,radius:r,colors:[a,b]});
const bg=E(59,331,160,20,'#17343043');
const tail=(polished)=>G(177,239,[
  P('M 0 1 C 19 12 14 42 36 55 C 47 62 61 59 70 49 C 80 40 91 47 89 57 C 86 74 62 84 43 78 C 12 72 2 43 -7 23 Z',polished?glow(42,40,54,'#E69453',c.shadow):c.fur),
  ...(polished?[
    P('M 19 28 Q 29 36 29 43 Q 23 49 14 46 L 11 40 Z','#A75532',null),
    P('M 30 53 Q 36 56 42 57 L 40 68 Q 34 74 28 67 Z','#A85531',null),
    P('M 51 61 Q 61 60 68 54 Q 64 67 71 73 L 61 77 Q 54 71 51 61 Z','#A85531',null),
    P('M 71 50 Q 80 43 86 49 C 95 58 83 70 71 73 Q 69 68 68 61 Z',c.cream,null),
    L('M 17 37 C 24 58 43 70 61 67','#F4B379',1.3),
  ]:[]),
],{id:'tail',rotation:'tail'});
const legs=(p,recut)=>[
  P('M 105 226 Q 133 221 143 234 L 139 266 L 130 325 Q 114 334 99 326 L 96 278 Z',p?glow(111,255,76,'#ECD7AD',c.sandDark):c.sand),
  P('M 141 229 Q 165 224 182 230 L 177 273 L 181 326 Q 164 334 149 325 L 145 279 L 137 259 Z',p?glow(157,250,84,'#DFC69A',c.sandDark):c.sand),
  G(0,0,[P('M 98 319 Q 107 326 130 322 L 131 331 Q 126 343 98 344 C 86 343 85 338 92 331 Z',c.cream)],
    recut ? {id:'leftPawPaint',points:{leftPawGround:{x:106,y:343}}} : {}),
  G(0,0,[P('M 148 322 Q 165 327 179 322 L 184 331 C 195 344 178 346 160 345 Q 148 344 146 337 Z',c.cream)],
    recut ? {id:'rightPawPaint',points:{rightPawGround:{x:170,y:344}}} : {}),
  ...(p?[
    L('M 102 270 Q 109 276 118 273 M 104 279 Q 111 283 119 280 M 168 271 Q 173 282 173 296','#A78968'),
    R(101,276,20,30,4,'#C6A883'),R(157,277,16,25,4,'#C5A581'),
    L('M 103 279 L 117 279 M 159 280 L 171 280 M 101 324 Q 116 329 129 325 M 151 325 Q 166 330 179 324','#F2DCB3',1.2),
    L('M 99 338 L 101 342 M 107 337 L 109 342 M 165 338 L 167 343 M 173 337 L 176 342','#BB9A77',1.15),
  ]:[]),
];
const clipRect=(l,t,r,b)=>[['M',l,t],['L',r,t],['L',r,b],['L',l,b],['Z']];
function arm(right,p,recut,poseGreet,flex){
const children=[
  P(right?'M -3 -10 Q 15 -11 26 6 L 34 33 Q 35 49 28 65 L 25 79 Q 14 85 3 77 L 3 56 L 1 32 L -9 12 Z':'M 4 -10 Q -17 -6 -25 10 L -34 35 Q -38 55 -29 66 L -28 81 Q -17 88 -5 79 L -4 57 Q 2 49 4 36 L 12 14 Z',p?glow(right?8:-11,19,72,c.g2,c.g3):c.g),
  P(right?'M 4 76 Q 12 80 26 78 L 30 88 C 29 103 19 110 10 105 Q 6 103 7 97 Q 1 98 1 91 Z':'M -28 79 Q -18 84 -6 78 L -3 88 Q 2 97 -3 99 L -8 95 C -9 111 -23 110 -29 100 Z',c.cream),
  ...(p?[
    L(right?'M 10 -5 Q 24 4 26 19 L 31 38 Q 32 54 26 66':'M -9 -4 Q -24 6 -26 19 L -33 39 Q -35 54 -30 65',c.cream,3.2),
    L(right?'M 8 1 Q 19 7 21 20 L 26 39':'M -6 2 Q -20 9 -23 26 L -28 44','#87B6A5',1.0),
    L(right?'M 5 69 Q 15 74 26 70 M 5 74 Q 15 79 25 75':'M -28 69 Q -16 75 -6 70 M -28 74 Q -17 80 -6 75',c.cream,2.3),
  ]:[]),
];
const extra={id:right?'waveArm':'restArm',...(right?{rotation:'wave',points:{armPivot:{x:0,y:0}}}:{})};
if(!right||!recut)return G(right?178:104,right?157:154,children,extra);
const paw = children[1];
if(flex){
 const [silhouette,...trim] = children.filter((_, i) => i !== 1).map((part)=>({...part,commands:flex.curve(part.commands)}));
 return G(178,157,[
   G(19,47,[G(-3,32,[G(-16,-79,[paw,
     ...[E(11,91,11,8,'#C78778'),E(9,87,3.6,3.6,'#C78778'),E(15,85,3.6,3.8,'#C78778'),E(21,87,3.6,3.6,'#C78778')].map(mark=>({...mark,opacity:'pads'})),
   ])],{id:'wavePaw',rotation:'wrist',points:{wristJoint:{x:0,y:0},pawTip:{x:1,y:24}}})],{id:'forearmPivot',rotation:'elbow',points:{wristSocket:{x:-3,y:32}}}),
   G(0,0,[silhouette],{id:'continuousSleeve',points:{sleeveOutline:{x:19,y:47}}}),
   ...trim,
 ],{...extra,scaleX:'armDepth',scaleY:'armDepth'});
}
const sleeve = poseGreet ? children.filter((_, i) => i !== 1) : children;
return G(178,157,[
 G(0,0,sleeve,{id:'upperSleeve',clip:clipRect(-24,-20,45,56),points:{sleeveSocket:{x:19,y:47}}}),
 ...(poseGreet ? [G(19,47,[
   G(0,0,[G(-19,-47,sleeve,{clip:clipRect(-24,38,46,115)})],{id:'lowerSleeve',points:{sleeveJoint:{x:0,y:0}}}),
   G(-3,32,[G(-16,-79,[paw,
     G(16,92,[E(-5,-1,11,8,'#C78778'),E(-7,-5,3.6,3.6,'#C78778'),E(-1,-7,3.6,3.8,'#C78778'),E(5,-5,3.6,3.6,'#C78778')],{scaleX:'pads',scaleY:'pads'}),
   ])],{id:'wavePaw',rotation:'wrist',points:{wristJoint:{x:0,y:0},pawTip:{x:1,y:24}}}),
 ],{id:'forearmCut',rotation:'elbow',points:{wristSocket:{x:-3,y:32}}})]
 : [G(19,47,[G(-19,-47,sleeve,{clip:clipRect(-24,38,46,115)})],{id:'forearmCut',rotation:'elbow',points:{sleeveJoint:{x:0,y:0}}})]),
],extra);
}
const torso=p=>[
  P('M 114 137 Q 140 150 161 137 L 178 147 Q 187 166 186 183 L 181 231 Q 146 244 101 232 L 94 181 Q 93 151 114 137 Z',p?glow(124,172,82,'#35776A','#0E3738'):c.g),
  P('M 116 130 Q 140 151 160 130 L 167 142 Q 160 154 139 160 Q 124 155 110 142 Z','#173F3E'),
  ...(p?[
    L('M 116 136 Q 140 156 161 136 M 113 140 Q 137 160 165 140',c.cream,2.4),
    L('M 139 157 L 141 228','#D6B385',2),
    R(137.3,159,5,10,1.5,'#ECD7A3'),
    L('M 117 199 Q 112 206 108 214 M 164 196 Q 170 202 173 212',c.cream,2.65),
    P('M 101 226 Q 134 233 182 225 L 181 233 Q 140 243 101 233 Z','#173F3D'),
    L('M 104 228 Q 139 236 178 229','#E5D5AB',2.2),
    ...Array.from({length:6},(_,i)=>R(154+i%3*4.5,168+Math.floor(i/3)*4.5,4,4,0,(i+Math.floor(i/3))%2?'#103431':'#E4C99B')),
    L('M 108 174 Q 112 165 116 162 M 171 176 Q 168 163 165 160 M 106 221 Q 116 228 129 228','#4E8B79',1.25),
  ]:[]),
];
const face=p=>G(141,128,[
  P('M -41 -58 L -47 -94 Q -48 -108 -37 -102 L -14 -82 Q 3 -86 17 -81 Q 30 -96 40 -103 Q 47 -108 48 -98 L 44 -59 C 55 -47 54 -23 43 -11 Q 33 2 13 6 Q -11 10 -31 1 C -52 -7 -58 -29 -52 -45 Z',
    p?glow(-17,-68,108,'#F1AB64','#A95330'):c.fur),
  ...(p?[
    P('M -42 -94 Q -35 -91 -24 -79 Q -36 -75 -42 -66 Z','#D18068',null),
    P('M 41 -95 L 38 -67 Q 32 -75 24 -79 Z','#D48674',null),
    L('M -41 -92 Q -34 -88 -27 -79 M 40 -94 L 31 -79','#F5B894',1.45),
    P('M -17 -79 L -8 -77 L -6 -62 Q -10 -66 -17 -79 Z',c.shadow,null),
    P('M -4 -82 L 5 -82 L 3 -56 L -2 -65 Z',c.shadow,null),
    P('M 12 -80 Q 20 -80 25 -78 Q 16 -72 12 -63 Z',c.shadow,null),
    P('M -49 -49 Q -36 -52 -26 -39 Q -35 -44 -51 -42 Z',c.shadow,null),
    P('M -51 -33 Q -37 -38 -27 -25 Q -38 -30 -50 -27 Z',c.shadow,null),
    P('M 47 -49 Q 37 -53 29 -41 Q 40 -46 51 -44 Z',c.shadow,null),
    P('M 51 -33 Q 43 -37 31 -25 Q 42 -29 52 -27 Z',c.shadow,null),
  ]:[]),
  P('M -43 -23 Q -35 -39 -13 -30 Q -6 -25 3 -27 Q 15 -39 30 -32 Q 43 -30 45 -20 C 40 1 18 7 -2 6 Q -26 7 -38 -8 Z',p?glow(-15,-17,61,'#FFF1CF','#D1A478'):c.cream),
  G(-22,-43,[
    P('M -15 -1 Q -6 -12 11 -6 L 15 -2 Q 9 12 -4 12 Q -13 9 -15 -1 Z','#FFF0CF'),
    E(-7,-6,16,17,c.green),E(-2,-5,8,16,'#203330'),
    ...(p?[E(0,-2,4,4,'#FFF9DD'),L('M -15 -1 Q -6 -9 11 -6','#604132',2.7)]:[]),
  ],{scaleY:'blink'}),
  G(20,-48,[
    P('M -15 2 Q -4 -11 11 -6 L 16 -1 Q 10 12 -4 13 Q -13 10 -15 2 Z','#FFF0CF'),
    E(-6,-6,17,18,c.green),E(0,-4,8,15,'#203330'),
    ...(p?[E(1,-2,4,4,'#FFF9DD'),L('M -15 2 Q -3 -8 11 -6','#604132',2.7)]:[]),
  ],{scaleY:'blink'}),
  ...(p?[
    L('M -38 -55 Q -29 -60 -12 -54 M 7 -61 Q 18 -70 33 -65','#634033',4.6),
    E(-22,-24,2.2,2.1,'#A56B4F'),E(-17,-19,2.2,2.1,'#A56B4F'),E(20,-22,2.2,2.1,'#A56B4F'),
    L('M -22 -17 Q -37 -24 -62 -20 M -22 -13 Q -44 -15 -65 -8 M 24 -17 Q 42 -24 63 -19 M 24 -13 Q 43 -14 66 -7','#FAE3BC',1.1),
  ]:[]),
  P('M -8 -28 Q 2 -32 11 -28 Q 5 -19 2 -18 Q -2 -20 -8 -28 Z','#AC665C'),
  L('M 2 -18 L 2 -14 M -11 -12 Q -5 -7 2 -14 Q 10 -5 25 -16','#653A33',p?2.65:1.55),
  ...(p?[P('M 4 -11 Q 15 -7 26 -17 Q 21 -6 17 -5 Q 10 -4 4 -11 Z','#753F37',null),P('M 16 -11 L 24 -15 L 21 -9 Z','#FFEED2',null)]:[]),
],{id:'face',rotation:'head'});
const channels={wave:0,blink:1,head:0,tail:0};
const keyed=(rows)=>rows.map(([ms,v])=>[ms,v,'inOut']);
function smoothKeys(anchors){
 const keys=[anchors[0]];
 for(let i=1;i<anchors.length;i++){
  const [a,from]=anchors[i-1],[b,to]=anchors[i];
  const n=Math.ceil((b-a)/16);
  for(let j=1;j<=n;j++){const x=j/n,e=x*x*(3-2*x);keys.push([Math.round(a+(b-a)*x),+(from+(to-from)*e).toFixed(4)]);}
 }
 return keys;
}
function design(p,recut=false,poseGreet=false,continuous=false){
 const greet=p?{
  wave:smoothKeys([[0,0],[70,7],[270,-113],[350,-95],[444,-114],[535,-96],[770,3],[870,0]]),
  blink:keyed([[0,1],[151,1],[196,.06],[240,1],[870,1]]),
  head:smoothKeys([[0,0],[158,-5],[299,6],[490,3],[690,-2],[870,0]]),
  tail:smoothKeys([[0,0],[137,-5],[339,15],[548,-11],[731,3],[870,0]]),
 }:{wave:[[0,0],[210,-110],[450,-92],[650,-110],[870,0]],blink:[[0,1],[870,1]],head:[[0,0],[500,4],[870,0]],tail:[[0,0],[300,12],[870,0]]};
 const pose={...channels,...(recut?{elbow:0}:{}),...(poseGreet?{wrist:0,pads:0}:{})};
 if(recut)greet.elbow=smoothKeys([[0,0],[118,0],[268,-37],[355,-17],[440,-40],[535,-15],[720,7],[870,0]]);
 if(poseGreet) {
  greet.wave=smoothKeys([[0,0],[65,3],[255,-79],[330,-81],[420,-78],[510,-81],[765,2],[870,0]]);
  greet.elbow=smoothKeys([[0,0],[95,0],[255,-69],[530,-69],[770,0],[870,0]]);
  greet.wrist=smoothKeys([[0,0],[120,0],[255,-30],[320,-18],[405,-43],[490,-19],[550,-29],[770,0],[870,0]]);
  greet.pads=smoothKeys([[0,0],[170,0],[258,1],[525,1],[665,0],[870,0]]);
 }
 let flex;
 if(continuous){
  pose.armDepth=1;
  greet.armDepth=smoothKeys([[0,1],[220,1],[350,.91],[570,1],[1220,1],[1430,.91],[1650,1],[1830,1]]);
  greet.wave=smoothKeys([[0,0],[100,3],[685,-88],[1000,-86],[1130,-85],[1830,0]]);
  greet.elbow=smoothKeys([[0,0],[89,0],[470,-61],[685,-63],[815,-58],[950,-65],[1130,-62],[1430,-52],[1830,0]]);
  greet.wrist=smoothKeys([[0,0],[160,0],[500,-24],[685,-23],[815,-16],[950,-40],[1110,-24],[1550,-15],[1780,0],[1830,0]]);
  greet.pads=smoothKeys([[0,0],[500,0],[670,1],[1130,1],[1370,0],[1830,0]]);
  greet.blink=keyed([[0,1],[182,1],[231,.06],[282,1],[1830,1]]);
  greet.head=smoothKeys([[0,0],[215,-4],[536,5],[765,3],[1070,1],[1830,0]]);
  greet.tail=smoothKeys([[0,0],[151,-4],[546,13],[883,-7],[1140,3],[1830,0]]);
  const coords=new Map();
  flex={curve(commands){return commands.map(([op,...args])=>{
    const scalars=[];
    for(let i=0;i<args.length;i+=2){
      const [x,y]=args.slice(i,i+2);
      if(y<=22){scalars.push(x,y);continue;}
      const k=[x,y].join(',');
      if(!coords.has(k)){
        const n=coords.size;coords.set(k,[`sleeve${n}x`,`sleeve${n}y`]);
        const [xc,yc]=coords.get(k);
        pose[xc]=x;pose[yc]=y;
        const blend=Math.min(1,(y-22)/42);
        const weight=blend*blend*(3-2*blend);
        const values=greet.elbow.map(([t,a])=>{
          const angle=a*Math.PI/180, dx=x-19, dy=y-47;
          return [t, x+(19+dx*Math.cos(angle)-dy*Math.sin(angle)-x)*weight,
            y+(47+dx*Math.sin(angle)+dy*Math.cos(angle)-y)*weight];
        });
        greet[xc]=values.map(([t,v])=>[t,+v.toFixed(4)]);
        greet[yc]=values.map(([t,_,v])=>[t,+v.toFixed(4)]);
      }
      scalars.push(...coords.get(k));
    }
    return [op,...scalars];
  });}};
 }
 return {schema:'skac.asset/1',name:continuous?'CatuContinuousGreet':poseGreet?'CatuGreet':recut?'CatuRecut':p?'CatuRefined':'CatuBlocking',
  artboard:{width:280,height:366,nodes:[bg,tail(p),...legs(p,recut),arm(false,p,recut),...torso(p),arm(true,p,recut,poseGreet,flex),
    P('M 128 124 L 155 124 L 159 136 Q 143 150 123 137 Z',p?glow(130,126,34,'#F7DFAD','#BF865B'):c.cream),face(p),
    ...(poseGreet?[G(141,128,[],{rotation:'head',points:{cheekEdge:{x:51,y:-42}}})]:[]),
    G(178,157,[],{points:{shoulderMount:{x:0,y:0}}})]},
  channels:pose,clips:{idle:{ms:0,tracks:Object.fromEntries(Object.entries(pose).map(([k,v])=>[k,[[0,v]]]))},greet:{ms:continuous?1830:870,reducedAt:continuous?820:poseGreet?310:350,tracks:greet}},
  machine:{schema:'skac.machine/1',values:{greet:{type:'trigger'},skip:{type:'trigger'}},layers:[{name:'reaction',entry:'idle',
    states:{idle:{clip:'idle'},greet:{clip:'greet',loop:'once'}},transitions:[
      {from:'*',to:'idle',when:[['skip']]},{from:'idle',to:'greet',when:[['greet']]},
      ...(continuous?[]:[{from:'greet',to:'greet',when:[['greet']]}]),{from:'greet',to:'idle',exit_at:1}]}]},
  markers:[{name:'greetStart',layer:'reaction',state:'greet'}],
  attachments:[{from:'armPivot',to:'shoulderMount',maxDistance:.25},...(recut&&!continuous?[{from:'sleeveJoint',to:'sleeveSocket',maxDistance:.25}]:[]),...(poseGreet?[{from:'wristJoint',to:'wristSocket',maxDistance:.25}]:[])],
 };
}
for(const [name,p] of [['before',false],['after',true]]){
 writeFileSync(join(out,'catu-'+name+'.motion.json'),JSON.stringify(design(p),null,2)+'\n');
}

writeFileSync(join(out,'catu-recut.motion.json'),JSON.stringify(design(true,true),null,2)+'\n');
writeFileSync(join(out,'catu-rig.json'),JSON.stringify({
 schema:'skac.rig-contract/1',rest:{reference:'Catu-uncut-rest.png',pixelDelta:12,maxChangedFraction:.006},
 seams:[{id:'right-elbow',parent:'sleeveSocket',child:'sleeveJoint',clip:'greet',radius:6,minOverlap:.55,stepMs:32}],
 plants:[
  {id:'left-support',point:'leftPawGround',clip:'greet',fromMs:0,toMs:870,maxDrift:.5,groundY:343},
  {id:'right-support',point:'rightPawGround',clip:'greet',fromMs:0,toMs:870,maxDrift:.5,groundY:344}
 ],
},null,2)+'\n');

writeFileSync(join(out,'catu-greet.motion.json'),JSON.stringify(design(true,true,true),null,2)+'\n');
const changedGreet = design(true,true,true);
for(const c of ['wave','elbow'])changedGreet.clips.greet.tracks[c]=design(true,true).clips.greet.tracks[c];
changedGreet.clips.greet.tracks.wrist=[[0,0],[870,0]];
writeFileSync(join(out,'catu-greet-regression.motion.json'),JSON.stringify(changedGreet,null,2)+'\n');

const greetRig = JSON.parse(readFileSync(join(out,'catu-rig.json'),'utf8'));
greetRig.rest.referenceSha256 = '169b42fcf28de5b49867cc320901e3acd04e02beaad0d93fb06d4cc9cee8316e';
greetRig.poses = [
 {id:'paw-upright', point:'pawTip', relativeTo:'wristJoint', clip:'greet', fromMs:255,toMs:525, dx:[-8,8],dy:[-27,-21]},
 {id:'paw-beside-face', point:'pawTip',relativeTo:'cheekEdge',clip:'greet',fromMs:255,toMs:525,dx:[36,64],dy:[-7,18]},
];
writeFileSync(join(out,'catu-greet.rig.json'),JSON.stringify(greetRig,null,2)+'\n');

writeFileSync(join(out,'catu-continuous-greet.motion.json'),JSON.stringify(design(true,true,true,true),null,2)+'\n');
const continuousRig = structuredClone(greetRig);
delete continuousRig.seams;
continuousRig.plants.forEach(plant=>{plant.toMs=1830;});
continuousRig.poses.forEach(pose=>{pose.fromMs=685;pose.toMs=1080;});
continuousRig.poses.push({id:'paw-travel',point:'pawTip',relativeTo:'shoulderMount',clip:'greet',fromMs:0,toMs:1830,dx:[-20,96],maxSpeed:700});
continuousRig.contours = [{id:'one-sleeve-silhouette',part:'sleeveOutline'}];
continuousRig.replays = [{id:'repeat-tap-does-not-restart',baseline:[['greet',120]],candidate:[['greet',120],['greet',820]],
 throughMs:2200,requireState:{layer:'reaction',state:'greet',atMs:500}}];
writeFileSync(join(out,'catu-continuous-greet.rig.json'),JSON.stringify(continuousRig,null,2)+'\n');
