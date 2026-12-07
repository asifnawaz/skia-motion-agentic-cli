import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { loadCanvasKit } from '../../src/asset-text-layout.js';
import { assetRuntime } from '../../src/asset-runtime.js';
import { tmp } from './helpers.js';

const shape = (fill) => ({ kind: 'roundRect', x: 0, y: 0, width: 12, height: 10, radius: 0, fill });
const fixture = (node) => ({
  schema: 'skac.asset/1', name: 'LayoutProof',
  artboard: { width: 100, height: 100, nodes: [node] },
  channels: {}, clips: { idle: { ms: 0, tracks: {} } },
  machine: { schema: 'skac.machine/1', values: { count: { type: 'number', default: 0 } },
    layers: [{ name: 'proof', entry: 'idle', states: { idle: { clip: 'idle' } } }] },
});
const save = (asset) => {
  const cwd = tmp('asset-wrap-repeat-');
  const file = join(cwd, 'source.motion.json');
  writeFileSync(file, JSON.stringify(asset));
  return { file, run: (...args) => execute(['asset', ...args], cwd) };
};
async function pixels(file) {
  const kit = await loadCanvasKit();
  const img = kit.MakeImageFromEncoded(readFileSync(file));
  try {
    const rgba = img.readPixels(0, 0, { width: 100, height: 100, colorType: kit.ColorType.RGBA_8888,
      alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB });
    return (x, y) => [...rgba.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 4)];
  } finally { img.delete(); }
}

test('wrapped RTL row stays in reading order and puts the next line on the same right edge in the packed PNG', async () => {
  const asset = fixture({ kind: 'group', x: 84, y: 20, row: { gap: 4, direction: 'rtl', wrap: { width: 30, lineGap: 6, maxLines: 1 } },
    children: [shape('#FF0000'), shape('#00FF00'), shape('#0000FF')] });
  const { file, run } = save(asset);
  const check = await run('check', file);
  assert.equal(check.ok, true);
  assert.deepEqual(check.rowWrap, [{ where: 'artboard.nodes[0]', t_ms: 0, lines: 2, maxLines: 1, overflow: true }]);
  assert.ok(check.warnings.some((finding) => finding.code === 'row-wrap-line-budget'));
  await assert.rejects(async () => run('check', file, '--strict'), /wrapped row needs 2 lines/);
  const { file: packed } = await run('pack', file);
  const { file: frame } = await run('frame', packed, '--trace=0', '--out=rtl.png');
  const at = await pixels(frame);
  assert.deepEqual(at(77, 20), [255, 0, 0, 255], 'first child at the right edge');
  assert.deepEqual(at(61, 20), [0, 255, 0, 255], 'second child is to the left');
  assert.deepEqual(at(77, 36), [0, 0, 255, 255], 'third child starts the next line at the right edge');
  assert.equal(at(77, 28)[3], 0, 'line gap has no ink');
  const runtime = assetRuntime();
  const selected = runtime.selectArtboard(runtime.parseAssetFile(JSON.stringify(asset)));
  const bounds = runtime.assetInkBoxes(selected, {}, {}, runtime.declaredText);
  assert.deepEqual(bounds.get('artboard.nodes[0].children[2]').box, [72, 31, 84, 41]);
});

test('a packed repeat reacts to numeric state updates, fills cells in grid order and clamps', async () => {
  const { file, run } = save(fixture({ kind: 'group', x: 8, y: 8,
    repeat: { count: { value: 'count' }, max: 5, columns: 2, stepX: 20, stepY: 20 }, children: [shape('#FF0000')] }));
  const { file: packed } = await run('pack', file, '--format=binary');
  const commands = '--commands=count=3.8@0.1 count=-5@0.2 count=400@0.3';
  assert.equal((await run('check', packed, commands)).ok, true);
  const frame = async (ms) => pixels((await run('frame', packed, commands, `--trace=${ms}`, `--out=count-${ms}.png`)).file);
  const zero = await frame(0);
  assert.equal(zero(13, 13)[3], 0, 'default 0 draws no copies');
  const three = await frame(150);
  assert.equal(three(13, 13)[3], 255);
  assert.equal(three(33, 13)[3], 255);
  assert.equal(three(13, 33)[3], 255);
  assert.equal(three(33, 33)[3], 0, '3.8 rounds down to 3');
  const negative = await frame(250);
  assert.equal(negative(13, 13)[3], 0);
  const clamped = await frame(350);
  assert.equal(clamped(13, 53)[3], 255, 'cell 5');
  assert.equal(clamped(33, 53)[3], 0, 'cell 6 does not exist');
  const svg = (await run('frame', packed, commands, '--trace=350', '--out=clamped.svg')).file;
  assert.equal((readFileSync(svg, 'utf8').match(/<rect/g) ?? []).length, 5);
});

test('repeat rejects overflowing artboard budget and non-numeric input bindings', async () => {
  const group = { kind: 'group', repeat: { count: { value: 'count' }, max: 8192, columns: 2, stepX: 20, stepY: 20 }, children: [shape('#FF0000')] };
  const over = fixture(group);
  over.artboard.nodes.push(group);
  const badCount = fixture(group);
  badCount.machine.values.count = { type: 'string', default: '0' };
  for (const [asset, expected] of [[over, /artboard can repeat at most 8192/], [badCount, /number value from machine.values/]]) {
    const { run, file } = save(asset);
    await assert.rejects(async () => run('check', file), expected);
  }
});


test('repeat drift sends copies along distinct deterministic paths and shares coordinates across trace, SVG and PNG', async () => {
  const graph = fixture({ kind: 'group', x: 30, y: 30,
    repeat: { count: { value: 'count' }, max: 4, columns: 2, stepX: 24, stepY: 24, drift: { x: 'spread', y: 'spread', seed: 12 } },
    children: [shape('#AABBCC')] });
  graph.channels.spread = 0;
  graph.machine.values.count.default = 4;
  graph.machine.values.go = { type: 'trigger' };
  graph.clips.drift = { ms: 100, tracks: { spread: [[0, 0], [100, 8]] } };
  graph.machine.layers[0].states.drift = { clip: 'drift', loop: 'once' };
  graph.machine.layers[0].transitions = [{ from: 'idle', to: 'drift', when: [['go']] }];
  const { file, run } = save(graph);
  const { file: packed } = await run('pack', file, '--format=binary');
  const cmd = '--commands=go@0';
  const svg = (await run('frame', packed, '--trace=100', cmd, '--out=drift.svg')).file;
  const png = (await run('frame', packed, '--trace=100', cmd, '--out=drift.png')).file;
  const at = await pixels(png);
  const runtime = assetRuntime();
  const selected = runtime.selectArtboard(runtime.parseAssetFile(JSON.stringify(graph)));
  const extents = runtime.assetInkBoxes(selected, { spread: 8 }, { count: 4 }, runtime.declaredText);
  const content = readFileSync(svg, 'utf8');
  const translations = [...content.matchAll(/translate\(([-\d.]+) ([-\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]).slice(1);
  const offsets = new Set();
  for (let i = 0; i < 4; i++) {
    const { box, centre } = extents.get(`artboard.nodes[0].repeat[${i}].children[0]`);
    assert.deepEqual(at(Math.round(centre.x), Math.round(centre.y)), [170, 187, 204, 255]);
    assert.ok(Math.abs(translations[i][0] - (box[0] - 30)) < 1e-8 && Math.abs(translations[i][1] - (box[1] - 30)) < 1e-8,
      'SVG and checker agree on the moved cell');
    offsets.add(`${Math.round(box[0] - 30 - i % 2 * 24)},${Math.round(box[1] - 30 - Math.floor(i / 2) * 24)}`);
  }
  assert.equal(offsets.size, 4);
});

test('packed dense repeat draws exactly the configured number of visible cells beyond the per-cell diagnostic budget', async () => {
  const many = fixture({ kind: 'group', x: 2, y: 2, repeat: { count: { value: 'count' }, max: 500, columns: 20, stepX: 4, stepY: 4 },
    children: [{ kind: 'roundRect', x: 0, y: 0, width: 3, height: 3, radius: 0.4, fill: '#D2B064' }] });
  many.machine.values.count.default = 463;
  const { run, file } = save(many);
  const check = await run('check', file);
  assert.ok(check.warnings.some((finding) => finding.code === 'repeat-envelope'), 'a dense grid explicitly declares aggregate checking');
  const { file: packed } = await run('pack', file, '--format=binary');
  const { file: frame } = await run('frame', packed, '--out=dense.png', '--trace=0');
  const at = await pixels(frame);
  let cells = 0;
  for (let i = 0; i < 500 && Math.floor(i / 20) < 24; i++) {
    if (at(3 + i % 20 * 4, 3 + Math.floor(i / 20) * 4)[3]) cells++;
  }
  assert.equal(cells, 463);
});
