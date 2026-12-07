import assert from 'node:assert/strict';
import test from 'node:test';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execute } from '../../src/cli.js';
import { tmp } from './helpers.js';
import { assetRuntime } from '../../src/asset-runtime.js';

const encode = (asset, compact) => assetRuntime().encodeBinaryAsset(asset, (text) => Buffer.from(text), 1024 * 1024, compact);
const decode = (bytes) => assetRuntime().decodeBinaryAsset(bytes, JSON.parse);
const binary = (manifest) => {
  const text = Buffer.from(JSON.stringify(manifest));
  const header = Buffer.alloc(12);
  header.write('SKMO');
  header[4] = 1;
  header[5] = 1;
  header.writeUInt32LE(text.length, 8);
  return Buffer.concat([header, text]);
};

test('compact packs preserve every timestamp, decimal value, ease and audio byte', () => {
  const keys = Array.from({ length: 300 }, (_, i) => [i * 2.375, ((i * 431) % 2000 - 1000) / 100]);
  for (const [i, ease] of ['linear', 'in', 'out', 'inOut', 'hold'].entries()) keys[i + 1].push(ease);
  const awkward = [[0, Math.PI], [20, -1 / 3], [40, 0.123456789012345]];
  const scene = {
    schema: 'skac.asset/1', name: 'Compact', artboard: { width: 16, height: 16, nodes: [{ kind: 'ellipse', x: 'x', y: 0, width: 8, height: 8, fill: '#FFFFFF' }] },
    channels: { x: 0, awkward: 0 }, clips: { test: { ms: 800, tracks: { x: keys, awkward } } },
    machine: { schema: 'skac.machine/1', layers: [{ name: 'main', entry: 'go', states: { go: { clip: 'test' } } }] },
    audio: { cue: 'data:audio/mpeg;base64,AQIDBA==' },
  };
  const before = encode(scene, false);
  const after = encode(scene, true);
  assert.equal(before.data[5], 0);
  assert.equal(after.data[5], 1);
  assert.ok(after.data.length < before.data.length * 0.6);
  assert.deepEqual(decode(before.data), decode(after.data));
  const runtime = assetRuntime();
  const one = runtime.parseAssetFile(before.data);
  const two = runtime.parseAssetFile(after.data);
  assert.deepEqual(one, two);
  const a = runtime.assetClips(one).test;
  const b = runtime.assetClips(two).test;
  for (let ms = 0; ms <= 800; ms += 0.375) assert.deepEqual(a.play(ms), b.play(ms));
});

test('compact decoder rejects malformed, truncated and oversized declared tracks', () => {
  for (const k of [[0, 0, 1025, 0, 'AA=='], [0, 0, 3, 0, 'AA=='], [0, 0, 3, 1, '%%%%']]) {
    const data = binary({ asset: { clips: { run: { tracks: { x: { k } } } } }, resources: [] });
    assert.throws(() => decode(data), /compact track|track payload/);
  }
});

test('automatic packing picks compact where useful and preserves explicit compatibility formats', async () => {
  const cwd = tmp('automatic-compact-');
  const path = join(cwd, 'dense.motion.json');
  const data = {
    schema: 'skac.asset/1', name: 'DenseTrack',
    artboard: { width: 16, height: 16, nodes: [{ kind: 'ellipse', x: 'x', y: 0, width: 8, height: 8, fill: '#FFFFFF' }] },
    channels: { x: 0 },
    clips: { go: { ms: 300, tracks: { x: Array.from({ length: 300 }, (_, i) => [i, (i % 20) / 10]) } } },
    machine: { schema: 'skac.machine/1', layers: [{ name: 'main', entry: 'go', states: { go: { clip: 'go' } } }] },
  };
  writeFileSync(path, JSON.stringify(data));
  const pack = (...args) => execute(['asset', 'pack', path, ...args], cwd);
  const auto = await pack('--out=auto.skmotion');
  const legacy = await pack('--format=binary', '--out=legacy.skmotion');
  const json = await pack('--format=json', '--out=literal.skmotion');
  assert.equal(auto.format, 'compact');
  assert.equal(auto.requiresCompactReader, true);
  assert.equal(auto.trackSavingsBytes, legacy.bytes - auto.bytes);
  assert.equal(legacy.format, 'binary');
  assert.equal(readFileSync(legacy.file)[5], 0);
  assert.equal(json.format, 'json');
  assert.deepEqual(decode(readFileSync(auto.file)), decode(readFileSync(legacy.file)));
  const built = await execute(['asset', 'build', path, '--trace=0,100', '--out=verified'], cwd);
  const receipt = JSON.parse(readFileSync(built.receipt, 'utf8'));
  assert.equal(receipt.artifacts.pack.format, 'compact');
  assert.equal(receipt.artifacts.pack.requiresCompactReader, true);
  data.clips.go.tracks.x = [[0, 0], [300, 1]];
  writeFileSync(path, JSON.stringify(data));
  assert.equal((await pack('--out=tiny.skmotion')).format, 'json');
});
