import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { videoTiming } from '../../src/asset-video.js';
import { tmp, write } from './helpers.js';

const ready = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8', maxBuffer: 1 << 20 }).stdout ?? '';
const haveVideo = ready.includes('libx264') && /\baac\b/.test(ready) && spawnSync('ffprobe', ['-version']).status === 0;

function tone() {
  const b = Buffer.alloc(3244);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(b.length - 44, 40);
  for (let i = 0; i < 1600; i++) b.writeInt16LE(Math.round(12000 * Math.sin(i * 0.3456)), 44 + 2 * i);
  return b;
}

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-threads', '1', '-filter_threads', '1', ...args], { maxBuffer: 1 << 20 });
  assert.equal(r.status, 0, r.stderr.toString());
  return r.stdout;
}

function fixture() {
  const cwd = tmp('asset-video-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const path = join(cwd, 'scene.motion.json');
  const wav = tone();
  const asset = {
    schema: 'skac.asset/1', name: 'CueVideo',
    artboard: { width: 32, height: 32, nodes: [{ kind: 'roundRect', x: 0, y: 0, width: 32, height: 32,
      radius: 0, opacity: 'alpha', fill: '#FF0000' }] },
    channels: { alpha: 0 },
    clips: { hide: { ms: 0, tracks: { alpha: [[0, 0]] } }, show: { ms: 400, tracks: { alpha: [[0, 1]] } } },
    machine: { schema: 'skac.machine/1', values: { reveal: { type: 'trigger' } }, layers: [
      { name: 'main', entry: 'before', states: { before: { clip: 'hide' }, after: { clip: 'show' } },
        transitions: [{ from: 'before', to: 'after', when: [['reveal']] }] },
    ] },
    audio: { tone: 'data:audio/wav;base64,' + wav.toString('base64') },
  };
  write(path, JSON.stringify(asset));
  write(join(cwd, 'voice.wav'), wav);
  const { file } = run('pack', path, '--format=binary');
  const cueFile = join(cwd, 'cues.json');
  write(cueFile, JSON.stringify({ resource: 'tone', cues: [{ name: 'reveal', ms: 100 }] }));
  return { run, cwd, asset, file, path, cueFile, wav };
}

test('video clock uses evenly spaced samples and bounds fps, dimensions, frames and total pixels', () => {
  const t = videoTiming({ duration: 101, fps: 20, width: 32, height: 32 });
  assert.deepEqual(t.times, [0, 50, 100]);
  assert.equal(t.durationMs, 150);
  assert.throws(() => videoTiming({ duration: 1, fps: 61, width: 32, height: 32 }), /fps/);
  assert.throws(() => videoTiming({ duration: 1, fps: 30, width: 31, height: 32 }), /size/);
  assert.throws(() => videoTiming({ duration: 60001, fps: 30, width: 32, height: 32 }), /duration/);
  assert.throws(() => videoTiming({ duration: 60000, fps: 60, width: 32, height: 32 }), /render budget/);
  assert.throws(() => videoTiming({ duration: 60000, fps: 30, width: 1920, height: 1920 }), /render budget/);
});

test('packed video renders actual cue frames and preserves audio with both source modes', { skip: !haveVideo }, async () => {
  const { run, cwd, file, cueFile, wav } = fixture();
  const result = await run('video', file, '--duration-ms=400', '--fps=20', '--background=#000000', `--audio-timeline=${cueFile}`);
  assert.equal(result.frames, 8);
  assert.deepEqual(result.rendering, { rasterizedFrames: 2, reusedFrames: 6 });
  assert.equal(result.width, 32);
  assert.equal(result.height, 32);
  assert.deepEqual(result.audio, { name: 'tone', source: 'embedded', codec: 'aac', sourceMs: 200 });
  const pixels = ffmpeg(['-i', result.file, '-map', '0:v:0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  const centre = (frame) => pixels.subarray((32 * 32 * frame + 16 * 32 + 16) * 3, (32 * 32 * frame + 16 * 32 + 16) * 3 + 3);
  assert.equal(pixels.length, 32 * 32 * 3 * 8);
  for (const n of [0, 1]) assert.ok(centre(n).every((component) => component < 10), `frame ${n}: ${[...centre(n)]}`);
  for (const n of [2, 7]) {
    const [r, g, b] = centre(n);
    assert.ok(r > 220 && g < 30 && b < 30, `frame ${n}: ${[r,g,b]}`);
  }
  const sound = ffmpeg(['-i', result.file, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  let peak = 0;
  for (let i = 0; i < 1600; i += 2) peak = Math.max(peak, Math.abs(sound.readInt16LE(i)));
  assert.ok(peak > 4000, 'the muxed AAC contains the original tone, not just silent padding');
  const local = await run('video', file, '--clip=show', '--fps=20', '--audio-file=voice.wav', '--out=local.mp4');
  assert.equal(local.frames, 8);
  assert.deepEqual(local.rendering, { rasterizedFrames: 1, reusedFrames: 7 });
  assert.deepEqual(readFileSync(join(cwd, 'voice.wav')), wav);
  assert.equal(local.audio.source, 'file');
  const silent = await run('video', file, '--clip=show', '--fps=10', '--out=silent.mp4');
  assert.equal(silent.audio, null);
  assert.equal(silent.frames, 4);
});

test('the Canvas port is discoverable from the guide, sample list and bundled skill', () => {
  const cwd = tmp('asset-video-guide-');
  const run = (...args) => execute(['asset', ...args], cwd);
  assert.ok(run('guide').topics.includes('canvas-to-skac'));
  assert.ok(run('guide', '--search=looping layers').hits.some((h) => h.command === 'skac asset guide canvas-to-skac'));
  assert.ok(run('guide', '--search=text fade').hits.some((h) => h.topic === 'text'));
  assert.deepEqual(run('guide', '--search=irrelevant').hits, []);
  assert.ok(run('sample').samples['canvas-loop']);
  const guide = run('guide', 'canvas-to-skac');
  assert.equal(guide.equivalents.globalCompositeOperation.lighter, 'plus');
  const guidePath = new URL('../../docs/motion/canvas-to-skac.md', import.meta.url);
  assert.match(readFileSync(guidePath, 'utf8'), /skac asset sample canvas-loop/);
  const skill = readFileSync(new URL('../../skills/skia-motion-agentic-cli/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /skac asset guide canvas-to-skac/);
  assert.match(skill, /skac asset sample canvas-loop/);
});

test('shared kit discovery generates two valid child scenes from the CLI', async () => {
  const cwd = tmp('asset-shared-kit-discovery-');
  const run = (...args) => execute(['asset', ...args], cwd);
  assert.ok(run('guide', '--search=master child').hits.some(({ topic }) => topic === 'shared-kit'));
  const list = run('sample').samples;
  for (const name of ['kit-street', 'kit-observatory']) {
    assert.ok(list[name]);
    const child = await run('sample', name);
    assert.equal(child.guide, 'skac asset guide shared-kit');
    const checked = await run('check', child.file);
    assert.equal(checked.ok, true);
    assert.ok(checked.layers.length > 1);
    assert.ok((await run('pack', child.file)).bytes < 16 * 1024);
    assert.throws(() => run('sample', name), /destination exists/);
  }
});

test('the documented Canvas port loops the background while the foreground continues', { skip: !haveVideo }, async () => {
  const cwd = tmp('asset-video-layer-loop-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const guide = run('guide', 'canvas-to-skac');
  const runRecipe = (command) => run(...command.replace(/^skac asset /, '').split(' '));
  const [sample, check, pack, preview, storyboard, video] = guide.commands;
  assert.ok(existsSync(runRecipe(sample).file));
  assert.equal(runRecipe(check).ok, true);
  assert.ok(existsSync(runRecipe(pack).file));
  const html = runRecipe(preview);
  assert.equal(html.durationMs, 1200);
  assert.equal(html.renderer, 'svg');
  assert.match(readFileSync(html.file, 'utf8'), /"durationMs":1200/);
  assert.throws(() => run('preview', 'canvas-loop.skmotion', '--duration-ms=60001'), /invalid asset preview duration/);
  const sheet = await runRecipe(storyboard);
  assert.equal(sheet.tiles.length, 7);
  const result = await runRecipe(video);
  const pixels = ffmpeg(['-i', result.file, '-map', '0:v:0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  const pixel = (frame, x, y, channel) => pixels[((frame * 32 + y) * 32 + x) * 3 + channel];
  assert.equal(result.frames, 24);
  assert.deepEqual(result.rendering, { rasterizedFrames: 24, reusedFrames: 0 });
  for (const f of [0, 8, 16]) assert.ok(pixel(f, 4, 5, 1) > 220, `loop boundary ${f}`);
  for (const f of [2, 10, 18]) {
    assert.ok(pixel(f, 4, 1, 1) > 220, `loop phase repeats at ${f}`);
    assert.ok(pixel(f, 4, 5, 1) < 30, `pattern moved at ${f}`);
  }
  const reds = [0, 8, 16, 23].map((frame) => pixel(frame, 20, 16, 0));
  assert.ok(reds[0] < 20 && reds[1] > 75 && reds[1] < 175 && reds[2] > 225 && reds[3] > 225, reds.join(','));
});

test('held frame reuse invalidates when bound copy changes without channel motion', { skip: !haveVideo }, async () => {
  const cwd = tmp('asset-video-bound-copy-');
  const run = (...args) => execute(['asset', ...args], cwd);
  write(join(cwd, 'copy.motion.json'), JSON.stringify({
    schema: 'skac.asset/1', name: 'BoundCopy',
    artboard: { width: 64, height: 32, nodes: [
      { kind: 'text', text: { value: 'label' }, x: 2, y: 2, width: 60, fontSize: 22, fill: '#FFFFFF' },
    ] },
    channels: {},
    clips: { hold: { ms: 400, tracks: {} } },
    machine: { schema: 'skac.machine/1', values: { label: { type: 'string', default: 'I' } },
      layers: [{ name: 'main', entry: 'hold', states: { hold: { clip: 'hold' } } }] },
  }));
  const { file } = run('pack', 'copy.motion.json');
  const video = await run('video', file, '--duration-ms=400', '--fps=20', '--commands=label="WW"@0.2');
  assert.deepEqual(video.rendering, { rasterizedFrames: 2, reusedFrames: 6 });
  const rgb = ffmpeg(['-i', video.file, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  const frame = (n) => rgb.subarray(n * 64 * 32 * 3, (n + 1) * 64 * 32 * 3);
  const bright = (bytes) => bytes.filter((value) => value > 160).length;
  assert.ok(bright(frame(0)) > 0, 'first label is visible');
  assert.ok(bright(frame(4)) > bright(frame(0)) * 2, 'wide replacement label is visible after the input');
});

test('failed audio validation preserves existing output and removes temporary files', { skip: !haveVideo }, async () => {
  const { run, cwd, asset, path } = fixture();
  asset.audio.tone = 'data:audio/wav;base64,' + Buffer.from('not a wave file').toString('base64');
  write(path, JSON.stringify(asset));
  const { file } = run('pack', path, '--format=binary', '--force');
  const out = join(cwd, 'old.mp4');
  write(out, 'previous output');
  await assert.rejects(run('video', file, '--duration-ms=400', '--audio=tone', '--out=old.mp4', '--force'), /not a playable audio-only file/);
  assert.equal(readFileSync(out, 'utf8'), 'previous output');
  assert.ok(!readdirSync(cwd).some((name) => name.startsWith('.skac-video-')));
  assert.throws(() => run('video', file, '--clip=show', '--audio=tone', '--audio-file=voice.wav'), /one audio source/);
  assert.throws(() => run('video', file, '--clip=show', '--audio=missing'), /unknown embedded audio/);
  assert.throws(() => run('video', file, '--duration-ms=400', '--commands=reveal@1', '--out=missing.mp4'), /outside its sampled frames/);
  assert.equal(existsSync(join(cwd, 'missing.mp4')), false);
});

test('video budget admits a full 52.6 second portrait video at 1080p and 30 fps', () => {
  const result = videoTiming({ width: 1080, height: 1920, fps: 30, duration: 52600 });
  assert.equal(result.frames, 1578);
  assert.equal(result.durationMs, 52600);
  assert.throws(() => videoTiming({ width: 1920, height: 1920, fps: 30, duration: 52600 }), /render budget/);
});
