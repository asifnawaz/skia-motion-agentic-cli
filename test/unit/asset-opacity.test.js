import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { loadCanvasKit } from '../../src/asset-text-layout.js';
import { assetRuntime } from '../../src/asset-runtime.js';
import { tmp } from './helpers.js';

const square = (x, y = 0) => ({ kind: 'roundRect', x, y, width: 20, height: 20, radius: 0, fill: '#FF0000' });
const label = (x, y, text = 'Fade') => ({ kind: 'text', x, y, width: 76, fontSize: 18, fill: '#000000', text });
const fixture = {
  schema: 'skac.asset/1', name: 'Opacity',
  artboard: { width: 180, height: 70, nodes: [
    { kind: 'group', x: 4, y: 4, opacity: 'reveal', children: [square(0), square(12)] },
    { ...label(45, 4), opacity: 'reveal' },
    { kind: 'group', opacity: 'reveal', x: 4, y: 33, children: [
      { kind: 'group', opacity: 0.5, children: [square(0), square(12)] },
    ] },
    { kind: 'group', opacity: 'reveal', x: 126, y: 46,
      row: { gap: 8, plate: { padding: [2, 2], fill: '#F0D080' } }, children: [{ ...label(0, 0), opacity: 'reveal' }] },
  ] },
  channels: { reveal: 0 },
  clips: { fade: { ms: 190, tracks: { reveal: [[0, 0], [190, 1]] } } },
  machine: { schema: 'skac.machine/1', layers: [{ name: 'labels', entry: 'fade', states: { fade: { clip: 'fade', loop: 'once' } } }] },
};

async function framePixels(file) {
  const kit = await loadCanvasKit();
  const image = kit.MakeImageFromEncoded(readFileSync(file));
  try {
    const width = image.width();
    const bytes = image.readPixels(0, 0, { width, height: image.height(), colorType: kit.ColorType.RGBA_8888,
      alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB });
    return (x, y) => Array.from(bytes.slice((y * width + x) * 4, (y * width + x) * 4 + 4));
  } finally {
    image.delete();
  }
}

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 2, `expected alpha ${expected}, got ${actual}`);

test('text and group opacity survive binary pack and composite exactly once in real PNG frames', async () => {
  const cwd = tmp('asset-opacity-');
  const source = join(cwd, 'scene.motion.json');
  writeFileSync(source, JSON.stringify(fixture));
  const check = await execute(['asset', 'check', source, '--trace=0,95,190'], cwd);
  assert.equal(check.ok, true);
  const pack = await execute(['asset', 'pack', source, '--format=binary', '--out=scene.skmotion'], cwd);
  assert.equal(pack.ok, true);
  const file = join(cwd, 'scene.skmotion');
  assert.equal((await execute(['asset', 'check', file, '--trace=0,95,190'], cwd)).ok, true);

  const frames = await Promise.all([0, 95, 190].map(async (ms) => {
    const rendered = await execute(['asset', 'frame', file, `--trace=${ms}`, `--out=fade-${ms}.png`], cwd);
    assert.equal(rendered.renderer, 'canvaskit');
    assert.ok(!rendered.warnings?.some(({ code }) => code === 'svg-text-approximate'));
    return framePixels(rendered.file);
  }));
  for (const [index, expected] of [0, 128, 255].entries()) {
    const pixel = frames[index];
    close(pixel(9, 9)[3], expected);
    close(pixel(19, 9)[3], expected); // overlapping children do not double-apply alpha
    close(pixel(19, 42)[3], expected / 2); // nested composited groups multiply
    let maxText = 0;
    for (let y = 4; y < 30; y++) for (let x = 45; x < 122; x++) maxText = Math.max(maxText, pixel(x, y)[3]);
    close(maxText, expected); // glyphs really fade, not just the data behind them
  }
  // At half group opacity the row plate is visible. The child's extra opacity tapers the black ink inside the plate.
  let midRowInk = 255;
  let solidRowInk = 255;
  for (let y = 33; y < 65; y++) for (let x = 126; x < 178; x++) {
    const middle = frames[1](x, y);
    const solid = frames[2](x, y);
    if (middle[3] > 100) midRowInk = Math.min(midRowInk, middle[0]);
    if (solid[3] > 200) solidRowInk = Math.min(solidRowInk, solid[0]);
  }
  assert.ok(midRowInk > 80 && midRowInk < 170, `row child paints at half alpha on its plate (${midRowInk})`);
  assert.ok(solidRowInk < 4, `solid row child paints at full alpha (${solidRowInk})`);

  const svg = await execute(['asset', 'frame', file, '--trace=95', '--out=quick.svg'], cwd);
  assert.equal(svg.renderer, 'svg');
  assert.ok(svg.warnings.some(({ code }) => code === 'svg-text-approximate'));
  const markup = readFileSync(svg.file, 'utf8');
  assert.match(markup, /<g [^>]*opacity="0\.5">/);
  assert.match(markup, /<text [^>]*opacity="0\.5">Fade<\/text>/);
  const preview = await execute(['asset', 'preview', file, '--out=quick.html'], cwd);
  assert.ok(preview.warnings.some(({ code }) => code === 'svg-text-approximate'));
});

test('opacity validates declared channels and omits hidden ink from checks without reflow', () => {
  const runtime = assetRuntime();
  const parsed = runtime.parseAsset(JSON.stringify(fixture));
  const group = 'artboard.nodes[0]';
  const child = `${group}.children[0]`;
  const text = 'artboard.nodes[1]';
  const hidden = runtime.assetInkBoxes(parsed, { reveal: 0 }, {}, runtime.declaredText);
  assert.equal(hidden.get(group).box, undefined);
  assert.equal(hidden.get(child).alpha, 0);
  assert.equal(hidden.get(text).box, undefined);
  assert.deepEqual(runtime.assetInkBoxes(parsed, { reveal: 0.5 }, {}, runtime.declaredText).get(child).box, [4, 4, 24, 24]);
  for (const [index, opacity] of [[0, 'unknown'], [1, 1.1]]) {
    const bad = structuredClone(fixture);
    bad.artboard.nodes[index].opacity = opacity;
    assert.throws(() => runtime.parseAsset(JSON.stringify(bad)), /opacity:/);
  }
});
