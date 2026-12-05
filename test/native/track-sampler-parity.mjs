// Run with npm run test:native-sampler (see the runtime README for compiler prerequisites).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetRuntime } from '../../src/asset-runtime.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'skac-native-parity-'));
const relativeHeaders = join(dirname(dirname(process.execPath)), 'include', 'node');
const nodeHeaders = process.env.SKAC_NODE_HEADERS ?? (existsSync(join(relativeHeaders, 'node_api.h'))
  ? relativeHeaders : '/usr/include/node');
try {
  const addon = join(cwd, 'sampler.node');
  const extension = process.platform === 'darwin' ? ['-undefined', 'dynamic_lookup'] : [];
  execFileSync(process.env.CXX ?? 'c++', ['-std=c++17', '-O2', '-ffp-contract=off', '-shared', '-fPIC',
    `-I${nodeHeaders}`, ...extension, join(root, 'runtime/native/track_sampler.cc'),
    join(root, 'test/native/node_sampler.cc'), '-o', addon], { stdio: 'inherit' });
  const runtime = assetRuntime();
  const key = '__skacCreateTrackSamplerV1';
  const fixtures = resolve(root, 'templates/assets');
  const names = readdirSync(fixtures).filter(name => name.endsWith('.json'));
  const requested = process.argv[2];
  const assets = names.map(name => ({ name, bytes: readFileSync(join(fixtures, name)) }));
  if (requested) assets.push({ name: 'supplied pack', bytes: readFileSync(requested) });

  assert.throws(() => runtime.assetClips({ clips: {} }, 'native'), /not installed/);
  const emptyWithTrack = { clips: { clip: { ms: 10, tracks: { x: [[0, 1], [10, 2]] } } } };
  assert.equal(runtime.assetClips(emptyWithTrack).clip.play(0).channels.x, 1);
  let created = 0;
  const { make } = createRequire(import.meta.url)(addon);
  globalThis[key] = (...args) => { created++; return make(...args); };
  assert.throws(() => make(['x'], [10, 1, 0, 0, 2, 0], [0, 2]), /key order/);
  assert.throws(() => make(['x'], [0, 1, 9], [0, 1]), /easing/);

  let channels = 0, clipCount = 0, maxError = 0;
  for (const { name, bytes } of assets) {
    const f = runtime.parseAssetFile(runtime.isBinaryAsset(bytes) ? bytes : bytes.toString('utf8'));
    const boards = f.schema === 'skac.bundle/1' ? Object.keys(f.artboards) : [undefined];
    for (const id of boards) {
      const board = runtime.selectArtboard(f, id);
      const prior = created;
      const js = runtime.assetClips(board, 'typescript');
      assert.equal(created, prior, 'explicit TypeScript must not initialise native samplers');
      const cpp = runtime.assetClips(board, 'native');
      assert.equal(created - prior, Object.keys(js).length);
      const indexed = runtime.assetClips(board, 'native-buffer');
      for (const [clipName, reference] of Object.entries(js)) {
        clipCount++;
        const track = board.clips[clipName];
        const times = new Set([-1, 0, reference.ms, reference.ms + 1]);
        for (const keys of Object.values(track.tracks))
          for (const [time] of keys) for (const delta of [-.001, 0, .001]) times.add(time + delta);
        for (let i = 0; i <= 256; i++) times.add(reference.ms * i / 256);
        for (const time of times) {
          const expected = reference.play(time).channels;
          const actual = cpp[clipName].play(time).channels;
          assert.deepEqual(Object.keys(actual), Object.keys(expected));
          const fromBuffer = indexed[clipName].play(time).channels;
          assert.deepEqual(Object.keys(fromBuffer), Object.keys(expected));
          for (const k of Object.keys(expected)) {
            assert.ok(Object.is(fromBuffer[k], expected[k]), `${name}/${clipName}/${k} at ${time}: indexed sample differs`);
            const diff = Math.abs(actual[k] - expected[k]);
            assert.ok(diff <= 1e-9, `${name}/${clipName}/${k} at ${time}: ${diff}`);
            maxError = Math.max(maxError, diff);
            channels++;
          }
        }
      }
    }
  }
  const explicitNative = runtime.assetClips(emptyWithTrack, 'native');
  assert.equal(explicitNative.clip.play(10).channels.x, 2);
  const indexedNative = runtime.assetClips(emptyWithTrack, 'native-buffer');
  const old = indexedNative.clip.play(0);
  indexedNative.clip.play(10);
  assert.equal(old.channels.x, 1, 'later playback must not mutate a previously returned pose');
  assert.ok(channels > 0);
  console.log(JSON.stringify({ files: assets.length, clips: clipCount, channelComparisons: channels, maxError }));
} finally {
  delete globalThis.__skacCreateTrackSamplerV1;
  rmSync(cwd, { recursive: true, force: true });
}
