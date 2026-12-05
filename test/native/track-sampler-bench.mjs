// Developer microbenchmark only: not a pass/fail wall-time test or a device benchmark.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetRuntime } from '../../src/asset-runtime.js';

const [file, boardName, clipName] = process.argv.slice(2);
if (!file || !clipName) {
  console.error('Usage: node test/native/track-sampler-bench.mjs <pack.skmotion> <board-or-dash> <clip>');
  process.exit(2);
}
const directory = mkdtempSync(join(tmpdir(), 'skac-bench-'));
try {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const headers = join(dirname(dirname(process.execPath)), 'include', 'node');
  const addon = join(directory, 'sampler.node');
  execFileSync(process.env.CXX ?? 'c++', ['-std=c++17', '-O2', '-ffp-contract=off', '-shared', '-fPIC',
    '-I' + (process.env.SKAC_NODE_HEADERS ?? (existsSync(join(headers, 'node_api.h')) ? headers : '/usr/include/node')),
    ...(process.platform === 'darwin' ? ['-undefined', 'dynamic_lookup'] : []),
    join(root, 'runtime/native/track_sampler.cc'), join(root, 'test/native/node_sampler.cc'), '-o', addon]);
  const { make } = createRequire(import.meta.url)(addon);
  globalThis.__skacCreateTrackSamplerV1 = make;
  const runtime = assetRuntime();
  const bytes = readFileSync(file);
  const input = runtime.parseAssetFile(runtime.isBinaryAsset(bytes) ? bytes : bytes.toString('utf8'));
  const board = runtime.selectArtboard(input, boardName === '-' ? undefined : boardName);
  assert.ok(Object.hasOwn(board.clips, clipName), 'unknown clip');
  const paths = Object.fromEntries(['typescript', 'native', 'native-buffer'].map(
    (backend) => [backend, runtime.assetClips(board, backend)[clipName]],
  ));
  const track = board.clips[clipName];
  const names = Object.keys(track.tracks);
  assert.ok(names.length > 0, 'choose a clip with animated channels');
  const grid = Array.from({ length: 2049 }, (_, i) => track.ms * i / 2048);
  const boundary = Object.values(track.tracks).flatMap(keys => keys.flatMap(([t]) => [t - .001, t, t + .001]));
  const verify = new Set([...grid, ...boundary]);
  for (const t of verify) {
    const pose = paths.typescript.play(t).channels;
    assert.deepEqual(paths.native.play(t).channels, pose);
    assert.deepEqual(paths['native-buffer'].play(t).channels, pose);
  }
  const cases = { 'typescript-a': paths.typescript, 'typescript-b': paths.typescript,
    'native-object': paths.native, 'native-buffer': paths['native-buffer'] };
  let reference;
  const batch = clip => {
    let checksum = 0;
    const start = performance.now();
    for (let i = 0; i < 8192; i++) {
      const p = clip.play(grid[i % grid.length]).channels;
      checksum += p[names[i % names.length]];
    }
    const elapsed = (performance.now() - start) * 1000 / 8192;
    if (reference === undefined) reference = checksum;
    assert.equal(checksum, reference);
    return elapsed;
  };
  const labels = Object.keys(cases);
  for (const k of labels) { batch(cases[k]); batch(cases[k]); }
  const rows = [];
  for (let i = 0; i < 12; i++) {
    const row = {};
    for (let j = 0; j < labels.length; j++) {
      const k = labels[(i + j) % labels.length];
      row[k] = batch(cases[k]);
    }
    rows.push(row);
  }
  const median = a => {
    const s = a.toSorted((x, y) => x - y), m = s.length / 2;
    return (s[m - 1] + s[m]) / 2;
  };
  const medianUs = Object.fromEntries(labels.map(k => [k, median(rows.map(r => r[k]))]));
  console.log(JSON.stringify({ engine: 'desktop Node/N-API; not Hermes or displayed frames', pack: basename(file),
    board: boardName, clip: clipName, channels: names.length, parityTimes: verify.size, medianUs,
    medianPairedNoisePercent: median(rows.map(r => Math.abs(r['typescript-a'] / r['typescript-b'] - 1))) * 100, rows }, null, 2));
} finally {
  delete globalThis.__skacCreateTrackSamplerV1;
  rmSync(directory, { recursive: true, force: true });
}
