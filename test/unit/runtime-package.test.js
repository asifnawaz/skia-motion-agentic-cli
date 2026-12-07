import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { prepare } from '../../scripts/pack-runtime.js';

const cli = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const definition = JSON.parse(readFileSync(new URL('../../packages/runtime/package.json', import.meta.url), 'utf8'));

test('the released player installs without CLI dependencies and plays CLI packs in its web sampler', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'skac-runtime-test-'));
  try {
    const release = { cwd: directory, logger: { log() {} }, nextRelease: { version: '999.0.0' } };
    assert.throws(() => prepare({}, release), /differs from the release version/);
    prepare({}, { ...release, nextRelease: { version: cli.version } });
    const app = join(directory, 'app');
    mkdirSync(app);
    writeFileSync(join(app, 'package.json'), '{"private":true}\n');
    const userconfig = join(directory, 'npmrc');
    writeFileSync(userconfig, '');
    const npmArgs = [
      'install', '--offline', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund',
      '--userconfig', userconfig,
      join(directory, '.release', 'skia-motion-runtime.tgz'),
    ];
    const npm = process.env.npm_execpath;
    // npm run forwards its own configuration as env variables. Use only the fixture's config.
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^npm_config_/i.test(key)));
    execFileSync(npm ? process.execPath : 'npm', npm ? [npm, ...npmArgs] : npmArgs, { cwd: app, env });

    const readJson = (file) => JSON.parse(readFileSync(join(app, file), 'utf8'));
    const readme = readFileSync(new URL('../../packages/runtime/README.md', import.meta.url), 'utf8');
    assert.equal(readFileSync(join(app, 'node_modules/skia-motion-runtime/README.md'), 'utf8'), readme);
    const lock = readJson('package-lock.json');
    assert.deepEqual(Object.keys(lock.packages).sort(), ['', 'node_modules/skia-motion-runtime']);
    const manifest = readJson('node_modules/skia-motion-runtime/package.json');
    assert.equal(manifest.name, definition.name);
    assert.equal(manifest.version, cli.version);
    assert.deepEqual(manifest.exports, definition.exports);
    assert.equal(manifest.private, undefined);
    assert.deepEqual(manifest.skacRuntime, {
      trackSampler: 'cpp-indexed',
      nativeBinding: 'manual-jsi',
      webBinding: 'wasm-indexed',
      typescriptSamplerFallback: false,
      assetContainers: ["json", "skmo-v1", "skmo-v1-compact-tracks"],
    });
    assert.ok(lock.packages['node_modules/skia-motion-runtime'].integrity);
    assert.ok(!manifest.files.some((file) => file.includes('asset-reference')));
    assert.deepEqual(manifest.peerDependencies, { ...cli.peerDependencies, ...definition.peerDependencies });
    assert.equal(manifest.bin, undefined);
    for (const field of ['dependencies', 'optionalDependencies']) {
      assert.deepEqual(manifest[field] ?? {}, {}, 'the player must not install browser or CLI dependencies');
    }
    const browserFiles = ['asset-native.web.ts', 'expo.web.ts', 'track-wasm-bytes.ts'];
    const browserBytes = browserFiles.reduce((total, file) =>
      total + readFileSync(join(app, 'node_modules/skia-motion-runtime/runtime', file)).length, 0);
    assert.ok(browserBytes <= 8 * 1024, `browser adapters add ${browserBytes} unpacked bytes; budget 8 KiB`);

    const bundled = buildSync({
      stdin: {
        contents: `
          export { MotionPlayer, loadMotionAsset, preloadMotionAsset, useMotionAsset } from 'skia-motion-runtime';
          export { useMachine, runtimeVersion } from 'skia-motion-runtime/machine';
          export { useExpoMotionAsset } from 'skia-motion-runtime/expo';
          export { useExpoMotionAudio } from 'skia-motion-runtime/expo-audio';
        `,
        resolveDir: app,
      },
      jsx: 'automatic',
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      metafile: true,
      external: Object.keys(manifest.peerDependencies),
      write: false,
    });
    assert.match(bundled.outputFiles[0].text, /function loadMotionAsset\(/);
    assert.match(bundled.outputFiles[0].text, /__skacCreateTrackSamplerV1/);
    assert.doesNotMatch(bundled.outputFiles[0].text, /Skac browser sampler memory limit exceeded/);
    const nativeInputs = Object.keys(bundled.metafile.inputs);
    for (const file of browserFiles) {
      assert.ok(!nativeInputs.some((entry) => entry.endsWith(`/${file}`)), `native resolved ${file}`);
    }
    const web = buildSync({
      stdin: {
        contents: `export { loadMotionAsset } from 'skia-motion-runtime';
          export { useExpoMotionAsset } from 'skia-motion-runtime/expo';`,
        resolveDir: app,
      },
      resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.js'],
      jsx: 'automatic', bundle: true, format: 'esm', platform: 'browser',
      external: Object.keys(manifest.peerDependencies), write: false,
    }).outputFiles[0].text;
    assert.match(web, /Skac browser sampler memory limit exceeded/);
    assert.doesNotMatch(web, /__skacCreateTrackSamplerV1/);

    // Bundle from the installed tarball, not the CLI's reference sampler.
    const runtimeDir = join(app, 'node_modules/skia-motion-runtime/runtime');
    const playback = buildSync({
      stdin: {
        contents: `import { parseAsset } from './asset';
          import { nativeAssetClips } from './asset-native';
          export const loadClip = (bytes) => nativeAssetClips(parseAsset(bytes)).slide;`,
        resolveDir: runtimeDir,
      },
      resolveExtensions: ['.web.ts', '.ts', '.js'],
      bundle: true, format: 'esm', platform: 'browser', write: false,
    });
    const { loadClip } = await import(`data:text/javascript;base64,${Buffer.from(playback.outputFiles[0].text).toString('base64')}`);
    const scene = {
      schema: 'skac.asset/1', name: 'Slide',
      artboard: { width: 64, height: 64, nodes: [{ kind: 'ellipse', x: 'x', y: 2, width: 8, height: 8, fill: '#FFFFFF' }] },
      channels: { x: 0 },
      clips: { slide: { ms: 3000, tracks: { x: Array.from({ length: 301 }, (_, i) => [i * 10, i <= 150 ? i / 10 : (300 - i) / 10]) } } },
      machine: { schema: 'skac.machine/1', layers: [{ name: 'main', entry: 'slide', states: { slide: { clip: 'slide' } } }] },
    };
    writeFileSync(join(app, 'slide.motion.json'), JSON.stringify(scene));
    for (const [format, expectedFlag] of [['compact', 1], ['binary', 0], ['json', null]]) {
      const flags = format === 'compact' ? [] : [`--format=${format}`];
      const bin = new URL('../../bin/skac.js', import.meta.url);
      const receipt = JSON.parse(execFileSync(process.execPath, [
        fileURLToPath(bin), 'asset', 'pack', 'slide.motion.json', `--out=slide-${format}.skmotion`, ...flags,
      ], { cwd: app, encoding: 'utf8' }));
      assert.equal(receipt.format, format);
      const bytes = readFileSync(join(app, `slide-${format}.skmotion`));
      if (expectedFlag !== null) assert.equal(bytes[5], expectedFlag);
      const clip = loadClip(bytes);
      assert.equal(clip.ms, 3000);
      // Include fractional frames, reverse seeks, and replay after the end.
      for (const [ms, x] of [[0, 0], [105, 1.05], [1500, 15], [2045, 9.55], [3000, 0], [105, 1.05]]) {
        const actual = clip.play(ms).channels.x;
        assert.ok(Math.abs(actual - x) < 1e-12, `${format} at ${ms} ms: expected ${x}, got ${actual}`);
      }
    }

  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
