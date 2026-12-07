import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { loadCanvasKit } from '../../src/asset-text-layout.js';
import { tmp } from './helpers.js';

const gradient = (x1, y1, x2, y2, colors = ['#FD0000', '#0000FD']) => ({ kind: 'linear', x1, y1, x2, y2, colors });
const artwork = {
  schema: 'skac.asset/1', name: 'Gradient',
  artboard: { width: 255, height: 126, nodes: [
    { kind: 'roundRect', x: 20, y: 10, width: 110, height: 35, radius: 0, fill: gradient(20, 0, 'edge', 0) },
    { kind: 'path', commands: [['M', 140, 10], ['L', 218, 10], ['L', 218, 45], ['L', 140, 45], ['Z']], fill: gradient(140, 0, 218, 0, ['#FD000000', '#0000FD']) },
    { kind: 'ellipse', x: 223, y: 10, width: 25, height: 35, fill: gradient(0, 0, 0, 0) },
    { kind: 'text', text: 'MMMMMM', x: 68, y: 67, width: 165, fontSize: 26, fill: '#111111', gradient: gradient(0, 0, 145, 0) },
  ] },
  channels: { edge: 130 },
  clips: { reveal: { ms: 150, tracks: { edge: [[0, 130], [150, 240]] } } },
  machine: { schema: 'skac.machine/1', layers: [{ name: 'main', entry: 'run', states: { run: { clip: 'reveal' } } }] },
};

async function pixels(file) {
  const kit = await loadCanvasKit();
  const image = kit.MakeImageFromEncoded(readFileSync(file));
  try {
    const width = image.width();
    const data = image.readPixels(0, 0, { width, height: image.height(), colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB });
    return (x, y) => Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4));
  } finally { image.delete(); }
}

test('linear gradient checks, survives pack, draws stops and shape channels, and shades a translated paragraph', async () => {
  const cwd = tmp('asset-gradients-');
  const source = join(cwd, 'linear.motion.json');
  writeFileSync(source, JSON.stringify(artwork));
  const check = await execute(['asset', 'check', source], cwd);
  assert.equal(check.ok, true);
  const packed = await execute(['asset', 'pack', source, '--out=linear.skmotion'], cwd);
  const board = packed.file;
  const frame = (at, ext) => execute(['asset', 'frame', board, `--trace=${at}`, `--out=gradient-${at}.${ext}`], cwd);
  const rest = await pixels((await frame(0, 'png')).file);
  assert.ok(rest(24, 22)[0] > 235, 'left shape edge is red');
  assert.ok(rest(126, 22)[2] > 235, 'right shape edge is blue');
  assert.ok(rest(147, 22)[3] < 35 && rest(214, 22)[3] > 235, 'RGBA stops interpolate on paths');
  assert.deepEqual(rest(235, 23), [0, 0, 253, 255], 'coincident ends are the final stop on ellipses');
  const end = await pixels((await frame(150, 'png')).file);
  assert.ok(end(126, 22)[0] > 110 && end(126, 22)[2] < 145, 'channel moves the shape gradient endpoint');
  const bins = { red: 0, blue: 0 };
  for (let y = 67; y < 111; y++) for (let x = 68; x < 231; x++) {
    const [r, , b, a] = rest(x,y);
    if (a < 200) continue;
    if (x < 109 && r - b > 70) bins.red++;
    if (x > 173 && b - r > 55) bins.blue++;
  }
  assert.ok(bins.red > 20 && bins.blue > 20, `text uses paragraph-local gradient at x=68: ${JSON.stringify(bins)}`);
  const svg = readFileSync((await frame(0, 'svg')).file, 'utf8');
  assert.match(svg, /<linearGradient [^>]*x1="20" y1="0" x2="130"/);
  assert.match(svg, /<linearGradient [^>]*x1="68" y1="67" x2="213"/);
  assert.match(svg, /<text [^>]*fill="url\(#light-\d+\)"/);
});

test('text refuses a gradient coordinate channel and says which field is invalid', () => {
  const cwd = tmp('asset-gradients-invalid-');
  const source = join(cwd, 'invalid.motion.json');
  const invalid = structuredClone(artwork);
  invalid.artboard.nodes.at(-1).gradient.x2 = 'edge';
  writeFileSync(source, JSON.stringify(invalid));
  assert.throws(() => execute(['asset', 'check', source], cwd), /gradient\.x2/);
});

test('packed linear and radial washes use an explicit, nonuniform third stop in PNG and SVG', async () => {
  const cwd = tmp('asset-more-stops-');
  const source = join(cwd, 'stops.motion.json');
  const three = ['#FF0000', '#00FF00', '#0000FF'];
  const asset = structuredClone(artwork);
  asset.artboard.nodes = [
    { kind: 'roundRect', x: 0, y: 0, width: 100, height: 12, radius: 0, fill: { ...gradient(0, 0, 100, 0, three), positions: [0, 0.2, 1] } },
    { kind: 'ellipse', x: 130, y: 5, width: 100, height: 100, fill: { kind: 'radial', x: 180, y: 55, radius: 50, colors: three, positions: [0, 0.2, 1] } },
    { kind: 'roundRect', x: 0, y: 20, width: 100, height: 12, radius: 0, fill: gradient(0, 0, 100, 0, three) },
  ];
  writeFileSync(source, JSON.stringify(asset));
  const packed = await execute(['asset', 'pack', source, '--out=stops.skmotion'], cwd);
  const at = await pixels((await execute(['asset', 'frame', packed.file, '--out=wash.png'], cwd)).file);
  assert.ok(at(19, 5)[1] > 240 && at(19, 5)[0] < 12, `linear at nonuniform middle: ${at(19, 5)}`);
  assert.ok(at(189, 55)[1] > 240 && at(189, 55)[0] < 20, `radial at nonuniform middle: ${at(189, 55)}`);
  assert.ok(at(49, 25)[1] > 245, `default stops are evenly spaced: ${at(49, 25)}`);
  const svg = readFileSync((await execute(['asset', 'frame', packed.file, '--out=wash.svg'], cwd)).file, 'utf8');
  assert.match(svg, /<linearGradient [^>]*>.*?<stop offset="0\.2" stop-color="#00FF00"/);
  assert.match(svg, /<radialGradient [^>]*>.*?<stop offset="0\.2" stop-color="#00FF00"/);
  assert.match(svg, /<stop offset="0\.5" stop-color="#00FF00"/);
});

test('gradient validation rejects missing, mismatched or unsorted stop values', () => {
  const cwd = tmp('asset-gradient-validation-');
  const source = join(cwd, 'invalid.motion.json');
  const bad = structuredClone(artwork);
  const fill = bad.artboard.nodes[0].fill;
  for (const [colors, positions, message] of [
    [['#000000'], undefined, /expected 2 to 16 colors/],
    [['#000000', '#888888', '#FFFFFF'], [0, 1], /expected one position per color/],
    [['#000000', '#888888', '#FFFFFF'], [0, 0.6, 0.5], /positions\[2\]/],
  ]) {
    fill.colors = colors;
    fill.positions = positions;
    writeFileSync(source, JSON.stringify(bad));
    assert.throws(() => execute(['asset', 'check', source], cwd), message);
  }
});
