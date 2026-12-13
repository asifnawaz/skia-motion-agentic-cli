// Authoring-side candidate. Preserve draw order and every non-identity effect.
// Legacy SKMO readers consume the same schema, with fewer wrapper commands.
const IDENTITY = new Map([
 ['x',0], ['y',0], ['rotation',0], ['scaleX',1], ['scaleY',1], ['opacity',1], ['blur',0],
]);
const safeGroupKey = new Set(['kind','children',...IDENTITY.keys()]);
const passthrough = n => n.kind === 'group' &&
 Object.keys(n).every(k=>safeGroupKey.has(k)) &&
 [...IDENTITY].every(([k,v])=>n[k]===undefined||n[k]===v) &&
 n.children.every(child=>child.kind!=='group'||!child.anchor);
export function flattenStaticGroups(asset){
 // Do not disturb assets with semantic mappings or alternate board APIs.
 if(!asset?.artboard?.nodes||asset.semantics||asset.artboards) return {asset,elided:0};
 let elided=0;
 function walk(list){
  const out=[];
  for(const n of list){
   // Row and repeat keep their own child slots. Preserve them untouched.
   if(n.kind!=='group'||n.row||n.repeat){
    out.push(n); continue;
   }
   const children=walk(n.children);
   const group={...n,children};
   if(passthrough(group)){elided++;out.push(...children);}
   else out.push(group);
  }
  return out;
 }
 const nodes=walk(asset.artboard.nodes);
 return {asset:elided?{...asset,artboard:{...asset.artboard,nodes}}:asset,elided};
}
