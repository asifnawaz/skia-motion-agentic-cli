import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { bakeClip, bakeTrack } from '../../src/authoring.js';
import { assetRuntime } from '../../src/asset-runtime.js';
import { loadCanvasKit } from '../../src/asset-text-layout.js';
import { execute } from '../../src/cli.js';
import { tmp } from './helpers.js';

test('bakes a clipped spring-like curve and keeps endpoints, locks and additional sample checks', () => {
  const sample = (ms) => ms < 85 ? 0 : 1 - Math.cos((ms - 85) * 0.052) * Math.exp(-(ms - 85) * 0.013);
  const base = { durationMs: 1200, stepMs: 2, sample, tolerance: 0.0015, locks: [85, 421.3], sampleTimes: [85.005, 423.888, 1199.9] };
  const { track, receipt } = bakeTrack(base);
  assert.deepEqual(bakeTrack(base), { track, receipt });
  assert.ok(receipt.keys < receipt.samples / 2);
  assert.equal(receipt.lockedKeys, 4);
  assert.equal(receipt.scope, 'sample-grid-only');
  assert.ok(receipt.maxMeasuredError <= base.tolerance);
  assert.ok(track.some(([ms]) => ms === 85));
  assert.ok(track.some(([ms]) => ms === 421.3));
  assert.deepEqual(track.at(0), [0, 0]);
  assert.deepEqual(track.at(-1), [1200, sample(1200)]);
});

test('an explicit grid probe catches a narrow spike a regular grid can miss', () => {
  const sample = (ms) => Math.max(0, 1 - Math.abs(ms - 4.5));
  const options = { durationMs: 100, stepMs: 10, sample, tolerance: 0 };
  assert.deepEqual(bakeTrack(options).track, [[0, 0], [100, 0]]);
  assert.deepEqual(bakeTrack({ ...options, sampleTimes: [3.5, 4.5, 5.5] }).track,
    [[0, 0], [3.5, 0], [4.5, 1], [5.5, 0], [100, 0]]);
});

test('hold endpoints are exact, including consecutive holds', () => {
  const sample = (ms) => ms < 21.7 ? 0 : ms < 92.8 ? 1 : 2;
  const options = { durationMs: 100, stepMs: 14, sample, tolerance: 0,
    holds: [{ fromMs: 0, atMs: 21.7 }, { fromMs: 21.7, atMs: 92.8 }] };
  assert.deepEqual(bakeTrack(options).track, [[0, 0], [21.7, 1, 'hold'], [92.8, 2, 'hold'], [100, 2]]);
  assert.throws(() => bakeTrack({ ...options, sample: (ms) => ms }), /not constant within tolerance/);
  assert.throws(() => bakeTrack({ ...options, holds: [{ fromMs: 5, atMs: 20 }, { fromMs: 10, atMs: 25 }] }), /non-overlapping/);
  assert.throws(() => bakeTrack({ ...options, locks: [10] }), /locked key cannot sit inside/);
});

test('invalid samples, times, limits and channel names fail before an invalid asset is emitted', () => {
  const options = { durationMs: 100, sample: () => 1, tolerance: 0.001 };
  for (const value of [NaN, Infinity, -Infinity, '1', 1e8]) assert.throws(() => bakeTrack({ ...options, sample: () => value }), /sample at 0 ms/);
  for (const locks of [[2, 2], [3, 2], [NaN], [101], [-1]]) assert.throws(() => bakeTrack({ ...options, locks }), /strictly increasing/);
  assert.throws(() => bakeTrack({ ...options, sampleTimes: [0, Infinity] }), /sampleTimes/);
  assert.throws(() => bakeTrack({ ...options, durationMs: 60001 }), /durationMs/);
  assert.throws(() => bakeTrack({ ...options, tolerance: NaN }), /tolerance/);
  assert.throws(() => bakeTrack({ ...options, stepMs: 0 }), /stepMs/);
  assert.throws(() => bakeTrack({ ...options, stepMs: 1e-6 }), /sample grid exceeds/);
  assert.throws(() => bakeTrack({ ...options, maxKeys: 1025 }), /maxKeys/);
  assert.throws(() => bakeTrack({ ...options, sample: (ms) => Math.sin(ms), maxKeys: 2 }), /cannot meet sampled tolerance/);
  assert.throws(() => bakeClip({ ...options, tracks: { toString: { sample: () => 0 } } }), /invalid Skac channel name/);
  assert.deepEqual(bakeTrack({ ...options, durationMs: 0 }).track, [[0, 1]]);
});

test('baked tracks pack and drive actual browser C++ playback and PNG output', async () => {
  const cwd = tmp('bake-asset-');
  const sample = (ms) => 40 * Math.sin(Math.PI * ms / 640);
  const { clip, receipt } = bakeClip({ durationMs: 640, stepMs: 2, tolerance: 0.05, tracks: {
    x: { sample, locks: [320] },
    alpha: { sample: (ms) => ms < 147 ? 0 : 1, holds: [{ fromMs: 0, atMs: 147 }], tolerance: 0 },
  } });
  const asset = {
    schema: 'skac.asset/1', name: 'BakedClip', channels: { x: 0, alpha: 0 },
    artboard: { width: 80, height: 20, nodes: [
      { kind: 'roundRect', x: 'x', y: 0, width: 8, height: 8, radius: 0, fill: '#B06020', opacity: 'alpha' },
    ] },
    clips: { cue: clip }, machine: { schema: 'skac.machine/1', layers: [
      { name: 'main', entry: 'cue', states: { cue: { clip: 'cue', loop: 'once' } } },
    ] },
  };
  const source = join(cwd, 'scene.motion.json');
  writeFileSync(source, JSON.stringify(asset));
  const packed = await execute(['asset', 'pack', source, '--format=binary'], cwd);
  assert.equal(packed.ok, true);
  assert.equal((await execute(['asset', 'check', packed.file], cwd)).ok, true);
  const runtime = assetRuntime();
  const parsed = runtime.parseAssetFile(readFileSync(packed.file));
  const { outputFiles: [entry] } = buildSync({
    entryPoints: [fileURLToPath(new URL('../../runtime/asset-native.web.ts', import.meta.url))],
    bundle: true, format: 'cjs', platform: 'node', write: false,
  });
  const bundled = { exports: {} };
  new Function('module', entry.text)(bundled);
  const browser = bundled.exports.nativeAssetClips(parsed).cue;
  const offline = runtime.assetClips(parsed, 'typescript').cue;
  let delta = 0;
  for (let ms = 0; ms <= clip.ms; ms += 2) {
    const { channels } = browser.play(ms);
    assert.deepEqual(channels, offline.play(ms).channels);
    delta = Math.max(delta, Math.abs(sample(ms) - channels.x));
  }
  assert.equal(delta, receipt.x.maxMeasuredError);
  assert.equal(browser.play(146.999).channels.alpha, 0);
  assert.equal(browser.play(147).channels.alpha, 1);
  const blank = await execute(['asset', 'frame', packed.file, '--trace=146.999', '--out=blank.png'], cwd);
  const drawn = await execute(['asset', 'frame', packed.file, '--trace=147', '--out=drawn.png'], cwd);
  assert.equal(drawn.renderer, 'canvaskit');
  const skia = await loadCanvasKit();
  const samplePixel = (path, x, y) => {
    const image = skia.MakeImageFromEncoded(readFileSync(path));
    try {
      return Array.from(image.readPixels(x, y, { width: 1, height: 1, colorType: skia.ColorType.RGBA_8888,
        alphaType: skia.AlphaType.Unpremul, colorSpace: skia.ColorSpace.SRGB }));
    } finally {
      image.delete();
    }
  };
  const inside = Math.round(browser.play(147).channels.x) + 3;
  assert.deepEqual(samplePixel(blank.file, inside, 3), [0, 0, 0, 0]);
  assert.deepEqual(samplePixel(drawn.file, inside, 3), [176, 96, 32, 255]);
});
