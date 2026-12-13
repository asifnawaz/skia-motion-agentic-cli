import {test} from 'node:test';import assert from 'node:assert/strict';
import {flattenStaticGroups} from './flatten.mjs';
const leaf=n=>({kind:'path',name:n});
const group=(children,x)=>({kind:'group',children,...x});
const pass=(...nodes)=>flattenStaticGroups({artboard:{nodes}});
test('removes nested exact identity only and preserves order',()=>{
 const a=leaf('a'),b=leaf('b'),c=leaf('c');
 const r=pass(group([a,group([b],{x:0,scaleX:1}),c],{opacity:1}));
 assert.deepEqual(r.asset.artboard.nodes,[a,b,c]);assert.equal(r.elided,2);
});
test('does not remove dynamic, effect, authored-data, or anchored wrappers',()=>{
 for(const fields of [{opacity:'alpha'},{rotation:'live'},{x:2},{blur:1},{blend:'plus'},{clip:[]},{points:[]},{anchor:{x:'left'}}]){
  const source=group([leaf('a')],fields);
  assert.deepEqual(pass(source).asset.artboard.nodes,[source]);
 }
 const outer=group([group([leaf('x')],{anchor:{x:'left'}})]);
 assert.deepEqual(pass(outer).asset.artboard.nodes,[outer]);
});
test('row and repeat slots, and semantic assets, stay untouched',()=>{
 for(const attrs of [{row:{}},{repeat:{}}]){
  const nested=group([group([leaf('a')])],attrs);
  assert.equal(pass(nested).asset.artboard.nodes[0],nested);
 }
 const a={artboard:{nodes:[group([leaf('a')])]},semantics:{mode:'example'}};
 assert.equal(flattenStaticGroups(a).asset,a);
});
