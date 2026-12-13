import assert from 'node:assert/strict';
import { encodeHandoffArtboard, decodeHandoffArtboard } from './geometry-wire-minimal.mjs';
const path=Object.freeze({label:'prepared path'});
const commands=Object.freeze(Array.from({length:24},(_,i)=>Object.freeze(['L',i,4])));
const scene={nodes:[{kind:'group',clip:commands,preparedClip:path,children:[
  {kind:'path',preparedPath:path,commands},
  {kind:'path',commands},
  {kind:'path',commands:[['L',-0,2],...commands]},
]}]};
const out=encodeHandoffArtboard(scene);
assert.equal(out.nodes[0].preparedClip,path);
assert(out.nodes[0].clip);
assert.deepEqual(out.nodes[0].clip,[]);
assert.deepEqual(out.nodes[0].children[0].commands,[]);
assert.equal(out.nodes[0].children[0].preparedPath,path);
assert.equal(typeof out.nodes[0].children[1].commands,'string');
assert(Array.isArray(out.nodes[0].children[2].commands));
decodeHandoffArtboard(out);
assert.deepEqual(out.nodes[0].children[1].commands,commands);
assert.equal(scene.nodes[0].clip,commands);
assert.equal(scene.nodes[0].children[0].commands,commands);
console.log('Prepared handles retained, redundant commands omitted, dynamic and signed-zero paths exact.');
