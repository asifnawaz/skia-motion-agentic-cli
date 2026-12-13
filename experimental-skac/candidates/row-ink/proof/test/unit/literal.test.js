import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { transformFileSync } = require('@babel/core');
const ts = require('typescript');

const load = (path, imports = {}, envName = 'development') => {
  const filename = fileURLToPath(new URL(`../../${path}`, import.meta.url));
  const { code } = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: [require.resolve('@babel/preset-typescript')],
    plugins: [require.resolve('react-native-worklets/plugin')],
    envName,
  });
  // Evaluate CommonJS in Node and mirror Metro's var bindings for factory initializers.
  const { outputText } = ts.transpileModule(code, {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES5, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  runInNewContext(outputText, {
    __DEV__: envName === 'development',
    console,
    exports,
    global: { Error },
    require(specifier) {
      assert.ok(Object.hasOwn(imports, specifier), `unexpected import ${specifier}`);
      return imports[specifier];
    },
  }, { filename, displayErrors: false });
  return exports;
};

test('literal text without extendedVisit falls back to advances and cap height', async () => {
  const validator = await import('../../runtime/machine-schema.js');
  const motion = load('templates/motion/motion.ts', {}, 'production');
  const base64 = load('runtime/base64.ts', {}, 'production');
  const binary = load('runtime/asset-binary.ts', { './base64': base64 }, 'production');
  const runtime = load('runtime/asset.ts', {
    './machine-schema.js': validator, '../templates/motion/motion': motion,
    './asset-image': load('runtime/asset-image.ts', { './base64': base64, './asset-binary': binary }, 'production'),
    './base64': base64, './asset-binary': binary,
  }, 'production');
  const asset = runtime.parseAsset(JSON.stringify({
    schema: 'skac.asset/1', name: 'Row',
    artboard: { width: 180, height: 120, nodes: [{ kind: 'group', x: 90, y: 60,
      row: { gap: 4, align: 'center', plate: { padding: [10, 6], fill: '#FFF6DC', widest: '+88' } },
      children: [
        { kind: 'ellipse', x: 0, y: 0, width: 18, height: 18, fill: '#E6B43C' },
        { kind: 'text', text: '+3', x: 0, y: 0, width: 80, fontSize: 20, fill: '#1D2B2A' },
      ] }] },
    channels: {}, clips: { show: { ms: 0, tracks: {} } },
    machine: { schema: 'skac.machine/1', values: { count: { type: 'string', default: '+3' } },
      layers: [{ name: 'counter', entry: 'show', states: { show: { clip: 'show' } } }] },
  }));
  const calls = [];
  let web = false; let metrics = 0;
  // Every character is 10 wide on a baseline at 18, its glyph drawn 1..9 across and 14 tall above the baseline (a cap height of 14).
  const font = { measureText: (text) => ({ x: 0, y: text === 'x' ? -10 : -14, width: 10, height: text === 'x' ? 10 : 14 }) };
  const skia = {
    Data: { fromBase64: (data) => data },
    Typeface: { MakeFreeTypeFaceFromData: (data) => data },
    TypefaceFontProvider: { Make: () => ({ registerFont() {}, matchFamilyStyle: (name) => ({ name }) }) },
    Font: (face, size) => ({ measureText: (text) => ({ x: 0, y: text === 'x' ? -size / 2 : -size * 0.6, width: 10, height: size }) }),
    ParagraphBuilder: { Make() {
      let text = '';
      return {
        pushStyle() {}, pop() {}, addText(value) { text += value; },
        build: () => ({
          layout() {}, getLongestLine: () => text.length * 10, getHeight: () => 24, getLineMetrics: () => { metrics++; return [{ baseline: 18 }]; },
          getRectsForRange: (start, end) => [{ x: start * 10, y: 0, width: (end - start) * 10, height: 24 }],
          ...(web && { extendedVisit() { throw new Error('Not implemented on React Native Web'); } }),
          paint(_canvas, x, y) { calls.push(['paint', text, x, y]); },
        }),
      };
    } },
    Paint: () => ({ setAntiAlias() {}, setColor() {}, setStyle() {}, setStrokeWidth() {}, setAlphaf() {}, setBlendMode() {} }),
    RRectXY: (rect, rx, ry) => ({ rect, rx, ry }),
    Color: (hex) => hex,
    XYWHRect: (...xywh) => xywh,
  };
  const canvas = {
    save() {}, restore() {}, scale() {}, rotate() {}, clipRect() {},
    translate(x, y) { calls.push(['translate', x, y]); },
    drawRRect(rrect) { calls.push(['plate', ...rrect.rect, rrect.rx]); },
    drawOval(rect) { calls.push(['oval', ...rect]); },
  };
  const unicode = load('runtime/asset-unicode.ts', {}, 'production');
  const { drawAsset, prepareAssetDrawing } = load('runtime/asset-draw.ts', {
    './asset': runtime,
    './asset-layout': load('runtime/asset-layout.ts', {}, 'production'),
    './asset-mesh': load('runtime/asset-mesh.ts', {}, 'production'),
    './asset-roll': load('runtime/asset-roll.ts', { './asset-unicode': unicode }, 'production'),
    './asset-ink': load('runtime/asset-ink.ts', { './asset-unicode': unicode }, 'production'),
    'react-native-skia': {
      Skia: skia, ClipOp: { Intersect: 1 }, PaintStyle: { Fill: 0, Stroke: 1 }, TextDirection: { RTL: 0, LTR: 1 },
      TextAlign: { Start: 4, End: 5, Center: 2 },
    },
  }, 'production');
  {
    const before = metrics;
    const drawing = prepareAssetDrawing(asset, {});
    assert.equal(metrics, before+1);
    for (let i=0;i<20;i++) {
      calls.length = 0;
      drawAsset(canvas, drawing, {}, 180, 120, {}, { count: '+3' });
    }
    assert.equal(metrics, before+1);
  }
  // No extendedVisit: "+3" is its advance box, 0..20, from the cap height above the baseline at 18 down to it. The text has no font of
  // its own here, so the cap height is 0.7 of the 20 pt size, 14: the band is 4..18 (centre 11), as the measured glyphs gave. The disc is
  // 0..18. The pair is 42 wide: the disc moves to -21 and up 9, the text to 1 and up 11; the plate is sized for "+88" (30 + 4 + 18 = 52,
  // padded to 72).
  const after = calls.slice(calls.findIndex(([kind]) => kind === 'plate'));
  assert.deepEqual(after, [
    ['plate', -31, -15, 62, 30, 15],
    ['translate', -21, -9], ['oval', 0, 0, 18, 18],
    ['translate', 1, -11], ['paint', '+3', 0, 0],
  ]);
  // React Native Web has the method and throws: the same fallback.
  web = true;
  calls.length = 0;
  {
    const before = metrics;
    const drawing = prepareAssetDrawing(asset, {});
    assert.equal(metrics, before+1);
    for (let i=0;i<20;i++) {
      calls.length = 0;
      drawAsset(canvas, drawing, {}, 180, 120, {}, { count: '+3' });
    }
    assert.equal(metrics, before+1);
  }
  assert.deepEqual(calls.slice(calls.findIndex(([kind]) => kind === 'plate')), after);
});