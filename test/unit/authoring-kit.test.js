import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { composeScene, glow, rainLayer } from '../../src/authoring-kit.js';
import { execute } from '../../src/cli.js';
import { tmp, write } from './helpers.js';

test('kit effects are deterministic and reject duplicate names or unbounded tile expansion', () => {
  const dimensions = { width: 240, height: 360 };
  const one = rainLayer({ ...dimensions, seed: 7 });
  assert.deepEqual(one, rainLayer({ ...dimensions, seed: 7 }));
  assert.notDeepEqual(one, rainLayer({ ...dimensions, seed: 8 }));
  assert.throws(() => composeScene({ name: 'Collision', ...dimensions, fragments: [one, one] }), /duplicate or reserved channel/);
  assert.throws(() => rainLayer({ ...dimensions, tileHeight: 2 }), /tileHeight/);
  assert.throws(() => rainLayer({ ...dimensions, count: 50000 }), /count/);
  assert.throws(() => rainLayer({ ...dimensions, id: '__proto__' }), /non-reserved/);
  assert.throws(() => glow({ x: 0, y: 0, radius: 2500 }), /radius/);
  const tight = rainLayer({ ...dimensions, tileHeight: 90, length: 89, count: 128 });
  const commands = tight.nodes[0].children[0].children[0].commands;
  assert.ok(commands.every(([, _x, y]) => y === undefined || (y >= 0.25 && y <= 89.75)));

});

test('two independent authoring scripts pack and render the same alone or as selected artboards', async () => {
  const cwd = tmp('shared-kit-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const artboards = {};
  const separate = {};
  for (const name of ['street', 'observatory']) {
    const source = join(cwd, `${name}.motion.json`);
    const child = fileURLToPath(new URL(`../../templates/authoring-kit/${name}.mjs`, import.meta.url));
    execFileSync(process.execPath, [child, source]);
    artboards[name] = JSON.parse(readFileSync(source, 'utf8'));
    const listed = await run('sample', `kit-${name}`, `${name}-cli.motion.json`);
    assert.deepEqual(JSON.parse(readFileSync(listed.file, 'utf8')), artboards[name]);
    const packed = separate[name] = run('pack', source, '--format=binary');
    assert.ok(packed.bytes < 16000);
    assert.deepEqual(packed.sizeBreakdown, { scene: packed.bytes, images: 0, fonts: 0, audio: 0 });
    assert.equal(run('check', packed.file).name.toLowerCase(), name);
  }
  const bundleSource = join(cwd, 'kit.motion.json');
  write(bundleSource, JSON.stringify({ schema: 'skac.bundle/1', name: 'SharedKitDemo', defaultArtboard: 'street', artboards }));
  const bundle = run('pack', bundleSource, '--format=binary');
  // A bundle is not a vector-sharing container. Pure code artboards keep their own geometry.
  const separateTotal = separate.street.bytes + separate.observatory.bytes;
  assert.ok(Math.abs(bundle.bytes - separateTotal) < 1024);
  async function frame(file, time, dest, ...args) {
    const result = await run('frame', file, `--trace=${time}`, `--out=${dest}.png`, ...args);
    return readFileSync(result.file);
  }
  for (const name of ['street', 'observatory']) {
    const a = await frame(separate[name].file, 200, `${name}-separate`);
    const b = await frame(bundle.file, 200, `${name}-bundle`, `--artboard=${name}`);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, await frame(separate[name].file, 430, `${name}-moving`));
  }
});

test('a rain tile moves and loops seamlessly through packed Skia frames without extra keys at 60 seconds', async () => {
  const cwd = tmp('shared-kit-loop-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const dimensions = { width: 100, height: 180 };
  const scene = composeScene({ name: 'TiledRain', ...dimensions, fragments: [
    rainLayer({ ...dimensions, tileHeight: 90, periodMs: 1000, count: 8, seed: 42, length: 8, opacity: 1 }),
  ] });
  const { rain_fall } = scene.clips;
  assert.equal(rain_fall.tracks.rain_fall.length, 2);
  const source = join(cwd, 'rain.motion.json');
  write(source, JSON.stringify(scene));
  const packed = run('pack', source, '--format=binary');
  const trace = run('trace', packed.file, '--trace=0,250,999,1000,59250').trace;
  assert.deepEqual(trace.map(({ channels }) => channels.rain_fall), [0, 22.5, 89.91, 0, 22.5]);
  async function frame(time) {
    const result = await run('frame', packed.file, `--trace=${time}`, `--out=frame-${time}.png`);
    return readFileSync(result.file);
  }
  const first = await frame(0);
  assert.deepEqual(first, await frame(1000));
  assert.deepEqual(first, await frame(60000));
  assert.notDeepEqual(first, await frame(250));
});
