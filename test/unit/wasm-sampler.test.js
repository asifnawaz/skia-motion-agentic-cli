import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { readdirSync,readFileSync } from 'node:fs';
import { assetRuntime } from '../../src/asset-runtime.js';

test('browser C++ sampler matches exact keyframe boundaries and keeps separate assets isolated', () => {
  const {outputFiles:[bundle]}=buildSync({
    entryPoints:[fileURLToPath(new URL('../../runtime/asset-native.web.ts',import.meta.url))],
    bundle:true,format:'cjs',platform:'node',write:false,
  });
  const compiled={exports:{}};
  new Function('module',bundle.text)(compiled);
  const {nativeAssetClips}=compiled.exports;
  const root=new URL('../../templates/assets/',import.meta.url);
  const runtime=assetRuntime();
  for(const file of readdirSync(root).filter(v=>v.endsWith('.json'))) {
    const scene=runtime.parseAssetFile(readFileSync(new URL(file,root),'utf8'));
    for(const id of scene.schema==='skac.bundle/1'?Object.keys(scene.artboards):[undefined]) {
      const board=runtime.selectArtboard(scene,id);
      const expected=runtime.assetClips(board,'typescript');
      const first=nativeAssetClips(board);
      const second=nativeAssetClips(board);
      for(const [name,clip] of Object.entries(expected)) {
        const time=new Set([-1,0,clip.ms*.382,clip.ms,clip.ms+1]);
        for(const keys of Object.values(board.clips[name].tracks))
          for(const [ms] of keys) for(const delta of [-.001,0,.001]) time.add(ms+delta);
        for(const ms of time) {
          const pose=first[name].play(ms);
          second[name].play(clip.ms-ms);
          assert.deepEqual(pose,clip.play(ms),`${file}/${name} @ ${ms}`);
        }
      }
    }
  }
});
