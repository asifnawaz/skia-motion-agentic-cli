import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { loadCanvasKit } from '../../src/asset-text-layout.js';
import { tmp } from './helpers.js';

const rect = (x, y, width, height, fill) => ({ kind: 'roundRect', x, y, width, height, radius: 0, fill });

function fixture(nodes, animation) {
  const cwd = tmp('asset-lighting-');
  const path = join(cwd, 'light.motion.json');
  const channels = animation ? { strength: 0 } : {};
  const clip = animation ? { ms: 200, tracks: { strength: [[0, 0], [200, 1]] } } : { ms: 0, tracks: {} };
  writeFileSync(path, JSON.stringify({
    schema: 'skac.asset/1', name: 'Light', artboard: { width: 180, height: 120, nodes },
    channels, clips: { light: clip },
    machine: { schema: 'skac.machine/1', layers: [{ name: 'main', entry: 'light', states: { light: { clip: 'light' } } }] },
  }));
  return { cwd, path };
}

async function png(cwd, path, time, file) {
  const frame = await execute(['asset', 'frame', path, `--trace=${time}`, `--out=${file}`], cwd);
  const kit = await loadCanvasKit();
  const image = kit.MakeImageFromEncoded(readFileSync(frame.file));
  const width = image.width(), height = image.height();
  const pixels = image.readPixels(0, 0, { width, height, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB });
  image.delete();
  return (x, y) => Array.from(pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 4));
}

test('the packed artboard composites screen, plus and multiply against the actual backdrop', async () => {
  const { cwd, path } = fixture([
    rect(0, 0, 180, 120, '#406080'),
    { ...rect(10, 20, 30, 30, '#804020'), blend: 'screen' },
    { ...rect(50, 20, 30, 30, '#804020'), blend: 'plus' },
    { ...rect(90, 20, 30, 30, '#804020'), blend: 'multiply' },
    { kind: 'group', blend: 'plus', x: 130, y: 20, children: [rect(0, 0, 30, 30, '#804020'), rect(5, 5, 20, 20, '#804020')] },
  ]);
  const packed = await execute(['asset', 'pack', path, '--out=light.skmotion'], cwd);
  const at = await png(cwd, packed.file, 0, 'blend.png');
  const close = (actual, expected) => assert.ok(actual.every((n, i) => Math.abs(n - expected[i]) <= 2), `${actual} vs ${expected}`);
  close(at(20, 25), [160, 136, 144, 255]);
  close(at(60, 25), [192, 160, 160, 255]);
  close(at(100, 25), [32, 24, 16, 255]);
  close(at(140, 35), [192, 160, 160, 255]);
  close(at(132, 22), [192, 160, 160, 255]);
});

test('PNG renders an animated offset behind-text glow and softens the whole group', async () => {
  const { cwd, path } = fixture([
    rect(0, 0, 180, 120, '#FFFFFF'),
    { kind: 'text', x: 20, y: 8, width: 140, fontSize: 34, fill: '#101010', text: 'H',
      glow: { color: '#FF2000', sigma: 4, opacity: 'strength', x: 26, y: 0 } },
    { kind: 'group', blur: 4, x: 105, y: 74, children: [rect(0, 0, 30, 24, '#0000FF')] },
  ], true);
  const off = await png(cwd, path, 0, 'off.png');
  const soft = await png(cwd, path, 200, 'on.png');
  let sharp = 0, halo = 0;
  for (let y = 8; y < 55; y++) for (let x = 16; x < 82; x++) {
    const a = off(x, y), b = soft(x, y);
    if (a[0] < 25 && b[0] < 25 && a[1] < 25 && b[1] < 25) sharp++;
    if (a[0] === 255 && a[1] === 255 && b[0] > 245 && b[1] < 228) halo++;
  }
  assert.ok(sharp > 30, `sharp central glyph: ${sharp}`);
  assert.ok(halo > 30, `halo outside untouched glyph: ${halo}`);
  const outside = soft(102, 85), centre = soft(120, 86);
  assert.ok(outside[1] > 120 && outside[1] < 250 && outside[2] > 250, outside);
  assert.ok(centre[1] < 30 && centre[2] > 250, centre);
});

test('asset check rejects unsupported blend names and a glow that would disappear on rolling text', async () => {
  const bad = fixture([{ ...rect(10, 20, 30, 30, '#804020'), blend: 'magic' }]);
  await assert.rejects(async () => execute(['asset', 'check', bad.path], bad.cwd), /expected screen, plus, multiply or overlay/);
  const rolled = fixture([{ kind: 'text', x: 20, y: 8, width: 140, fontSize: 34, fill: '#101010', text: '1',
    roll: { progress: 'strength', from: 'previous' }, glow: { color: '#F05000', sigma: 4 } }], true);
  await assert.rejects(async () => execute(['asset', 'check', rolled.path], rolled.cwd), /not supported on rolling numbers/);
});

test('a grain image in an overlay group uses its group alpha only once', async () => {
  const kit = await loadCanvasKit();
  const grain = kit.MakeImage({ width: 2, height: 2, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB },
    new Uint8Array([192, 64, 32, 255, 192, 64, 32, 255, 192, 64, 32, 255, 192, 64, 32, 255]), 8);
  const { cwd, path } = fixture([
    rect(0, 0, 180, 120, '#4060C0'),
    { kind: 'group', blend: 'overlay', opacity: 0.5, children: [{ kind: 'image', image: 'Grain', x: 20, y: 15, width: 80, height: 65 }] },
    { ...rect(110, 15, 55, 60, '#C04020'), blend: 'overlay' },
  ]);
  const source = JSON.parse(readFileSync(path, 'utf8'));
  source.images = { Grain: `data:image/png;base64,${Buffer.from(grain.encodeToBytes()).toString('base64')}` };
  grain.delete();
  writeFileSync(path, JSON.stringify(source));
  const packed = await execute(['asset', 'pack', path, '--out=grain.skmotion'], cwd);
  const at = await png(cwd, packed.file, 0, 'grain.png');
  const close = (actual, target) => assert.ok(actual.every((n, i) => Math.abs(n - target[i]) <= 2), `${actual} vs ${target}`);
  close(at(50, 40), [80, 72, 168, 255]);
  close(at(125, 40), [96, 48, 145, 255]);
  close(at(5, 5), [64, 96, 192, 255]);
  const svg = readFileSync((await execute(['asset', 'frame', packed.file, '--out=grain.svg'], cwd)).file, 'utf8');
  assert.match(svg, /<g style="mix-blend-mode:overlay">/);
});

test('tight offscreen bounds preserve an overlapping, blurred group under rotation and reflection', async () => {
  const art = (x) => [
    rect(0, 0, 180, 120, '#152440'),
    { kind: 'group', x: 94, y: 40, scaleX: -1.25, scaleY: 1.1, rotation: 26, opacity: 0.55, blur: 6, blend: 'screen',
      children: [
        rect(x, 3, 31, 19, '#E04020'),
        rect(17, 10, 29, 20, '#668AFF'),
        { kind: 'path', commands: [['M', -8, -3], ['L', 14, 4], ['L', -4, 12]], stroke: { color: '#FAEDBD', width: 5 } },
      ] },
  ];
  const tight = fixture(art(1), true);
  // A channel-dependent child conservatively falls back to unbounded composition.
  const fallback = fixture(art('strength'), true);
  const a = await png(tight.cwd, tight.path, 200, 'tight.png');
  const b = await png(fallback.cwd, fallback.path, 200, 'fallback.png');
  let maximum = 0;
  for (let y = 0; y < 120; y++) for (let x = 0; x < 180; x++) {
    const lhs = a(x, y), rhs = b(x, y);
    for (let c = 0; c < 4; c++) maximum = Math.max(maximum, Math.abs(lhs[c] - rhs[c]));
  }
  assert.ok(maximum <= 1, `largest per-channel difference: ${maximum}`);
});
