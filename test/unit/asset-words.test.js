import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { loadCanvasKit } from '../../src/asset-text-layout.js';
import { tmp } from './helpers.js';

const font = new URL('../../templates/fonts/allo-1.0.3/Allo-Regular.otf', import.meta.url).pathname;

function setup(text, direction, face, word) {
  const cwd = tmp('skac-words-');
  const asset = {
    schema: 'skac.asset/1', name: 'WordTarget', fontSlots: { Face: {} },
    artboard: { width: 240, height: 135, nodes: [
      { kind: 'text', id: 'sentence', text, direction, x: 30, y: 10, width: 140, fontSize: 24, maxLines: 3, fill: '#121212', fonts: ['Face'],
        wordAnchors: true, wordMark: { word, fill: '#FFD660', opacity: 'glow' } },
      { kind: 'ellipse', id: 'fly', x: 'x', y: 'y', width: 6, height: 6, fill: '#DB2449' },
    ] },
    landings: [{ node: 'fly', target: 'sentence', word, aim: true }],
    channels: { glow: 0, x: 0, y: 125 },
    clips: { run: { ms: 190, tracks: { glow: [[0, 0], [190, 1]], x: [[0, 0], [190, 20]], y: [[0, 125], [190, 90]] } } },
    machine: { schema: 'skac.machine/1', layers: [{ name: 'main', entry: 'run', states: { run: { clip: 'run' } } }] },
  };
  const file = join(cwd, 'word.motion.json');
  writeFileSync(file, JSON.stringify(asset));
  const run = (action, ...args) => execute(['asset', action, file, `--font=Face=${face}`, ...args], cwd);
  return { asset, file, run };
}

test('CLI measures a word on a wrapped line, aims the landing, and draws the highlight in the same place', async () => {
  const { run } = setup('three words\nfind this one', 'ltr', font, 3);
  const checked = await run('check', '--strict', '--text-layout');
  const { targetBox, distance } = checked.landings[0];
  assert.equal(distance, 0);
  assert.ok(targetBox[1] > 31 && targetBox[2] - targetBox[0] < 70, JSON.stringify(targetBox));
  const frame = await run('frame', '--trace=190', '--out=highlight.png', '--background=#FFFFFF');
  const kit = await loadCanvasKit();
  const image = kit.MakeImageFromEncoded(readFileSync(frame.file));
  try {
    const { width, height } = { width: image.width(), height: image.height() };
    const data = image.readPixels(0, 0, { width, height, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB });
    let gold = 0;
    for (let y = Math.ceil(targetBox[1]); y < targetBox[3]; y++) for (let x = Math.ceil(targetBox[0]); x < targetBox[2]; x++) {
      const i = (y * width + x) * 4;
      if (data[i] > 240 && data[i + 1] > 175 && data[i + 1] < 225 && data[i + 2] < 125) gold++;
    }
    assert.ok(gold > 30, `gold actually rendered inside measured box: ${gold} pixels`);
  } finally { image.delete(); }
});

test('aim cannot silently substitute the whole paragraph for a missing target word', async () => {
  const { run } = setup('one word', 'ltr', font, 6);
  await assert.rejects(() => run('check'), /word 6 has no visible measured bounds/);
});

test('shrink-to-fit reports the actual readable size and the PNG matches rendering directly at that size', async () => {
  const { asset, file, run } = setup('Three little words', 'ltr', font, 0);
  asset.landings = [];
  asset.artboard.nodes = [asset.artboard.nodes[0]];
  const node = asset.artboard.nodes[0];
  node.width = 106;
  node.maxLines = 1;
  node.minFontSize = 11;
  writeFileSync(file, JSON.stringify(asset));
  const checked = await run('check', '--text-layout');
  const fit = checked.textLayout.fit[0];
  assert.ok(fit.fits && fit.fontSize < 24 && fit.fontSize >= 11, JSON.stringify(fit));
  const auto = await run('frame', '--trace=190', '--out=auto.png');
  node.fontSize = fit.fontSize;
  delete node.minFontSize;
  writeFileSync(file, JSON.stringify(asset));
  const fixed = await run('frame', '--trace=190', '--out=fixed.png');
  assert.deepEqual(readFileSync(auto.file), readFileSync(fixed.file));
  node.fontSize = 24;
  node.minFontSize = 21;
  writeFileSync(file, JSON.stringify(asset));
  const overflow = await run('check', '--text-layout');
  assert.equal(overflow.textLayout.fit[0].fontSize, 21);
  assert.equal(overflow.textLayout.fit[0].fits, false);
  assert.equal(overflow.textLayout.overflow, 1);
});
