import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { loadModules, tmp, write } from './helpers.js';

const { runtime: { createAudioCueCursor, prepareAudioMotionTimeline, sampleAudioMotionTimeline } } = loadModules({ runtime: './runtime/audio-timeline.ts' });
const cues = [{ name: 'first', ms: 0 }, { name: 'second', ms: 200 }, { name: 'parallel', ms: 200 }];
test('media cue cursor crosses exact boundaries once, catches missed frames and replays after seek', () => {
  const cursor = createAudioCueCursor(cues);
  assert.deepEqual(cursor.sample(0), { rewind: false, cues: cues.slice(0, 1) });
  assert.deepEqual(cursor.sample(199.99).cues, []);
  assert.deepEqual(cursor.sample(200).cues, cues.slice(1));
  assert.deepEqual(cursor.sample(200).cues, []);
  assert.deepEqual(cursor.sample(500).cues, []);
  assert.deepEqual(cursor.sample(100), { rewind: true, cues: cues.slice(0, 1) });
  assert.deepEqual(cursor.sample(900).cues, cues.slice(1));
  cursor.reset();
  assert.deepEqual(cursor.sample(500), { rewind: false, cues });
  assert.throws(() => cursor.sample(NaN), /finite media time/);
  assert.throws(() => createAudioCueCursor([{ name: 'late', ms: 5 }, ...cues]), /non-decreasing/);
  assert.throws(() => createAudioCueCursor([cues[0], cues[0]]), /duplicate trigger/);
});

test('external media time replays whole machines with loop layers, seeks and exact cue times', () => {
  const machine = { schema: 'skac.machine/1', values: { show: { type: 'trigger' }, locked: { type: 'boolean', default: false } }, layers: [
    { name: 'weather', entry: 'rain', states: { rain: { clip: 'rain', loop: 'loop' } } },
    { name: 'foreground', entry: 'hidden', states: { hidden: { clip: 'hidden' }, revealed: { clip: 'revealed' } },
      transitions: [{ from: 'hidden', to: 'revealed', when: [['show']] }] },
  ] };
  const clips = { rain: { ms: 400, play: (t) => ({ channels: { y: t / 400 } }) },
    hidden: { ms: 0, play: () => ({ channels: { alpha: 0 } }) },
    revealed: { ms: 400, play: (t) => ({ channels: { alpha: t / 400 } }) } };
  const timeline = prepareAudioMotionTimeline(machine, clips, 1200, [{ name: 'show', ms: 250 }]);
  let state;
  const check = (t, expected) => {
    const next = sampleAudioMotionTimeline(timeline, clips, t, state, false, { scale: 1 });
    state = next.state;
    assert.deepEqual(next.channels, { scale: 1, ...expected });
    assert.deepEqual(next, sampleAudioMotionTimeline(timeline, clips, t, undefined, false, { scale: 1 }));
  };
  check(0, { y: 0, alpha: 0 });
  check(200, { y: 0.5, alpha: 0 });
  check(350, { y: 0.875, alpha: 0.25 });
  const paused = state.snapshot;
  check(350, { y: 0.875, alpha: 0.25 });
  assert.equal(state.snapshot, paused);
  check(600, { y: 0.5, alpha: 0.875 });
  check(100, { y: 0.25, alpha: 0 }); // backward seek across the reveal
  check(350, { y: 0.875, alpha: 0.25 }); // same pose when replayed
  check(1800, { y: 0, alpha: 1 }); // clamps to the video's final frame
  assert.throws(() => prepareAudioMotionTimeline(machine, clips, 1200, [{ name: 'locked', ms: 0 }]), /input trigger/);
  assert.throws(() => prepareAudioMotionTimeline(machine, clips, 1200, [{ name: 'show', ms: 1201 }]), /exceeds/);
});

test('prefilled cue checkpoints preserve atomic events and produce the same pose on backward seeks', () => {
  const machine = { schema: 'skac.machine/1', values: { spin: { type: 'trigger' }, flash: { type: 'trigger' } }, layers: [
    { name: 'spin', entry: 'a', states: { a: { clip: 'a' }, b: { clip: 'b' } },
      transitions: [{ from: 'a', to: 'b', when: [['spin']] }, { from: 'b', to: 'a', when: [['spin']] }] },
    { name: 'flash', entry: 'a', states: { a: { clip: 'empty' }, b: { clip: 'flash' } },
      transitions: [{ from: 'a', to: 'b', when: [['flash']] }] },
  ] };
  const clips = { a: { ms: 150, play: (t) => ({ channels: { x: t } }) },
    b: { ms: 150, play: (t) => ({ channels: { x: t + 200 } }) },
    empty: { ms: 0, play: () => ({ channels: { glow: 0 } }) },
    flash: { ms: 250, play: (t) => ({ channels: { glow: 1 - t / 250 } }) } };
  const cues = Array.from({ length: 90 }, (_, i) => ({ name: 'spin', ms: (i + 1) * 100 }));
  cues.splice(32, 0, { name: 'flash', ms: 3200 });
  const timeline = prepareAudioMotionTimeline(machine, clips, 10000, cues);
  assert.equal(timeline.checkpoints.length, 2);
  assert.equal(timeline.checkpoints[0].nextCue, 33);
  const cold = { ...timeline, checkpoints: [] };
  let last;
  for (const at of [0, 3199, 3200, 3275, 7000, 9000, 3200, 1200, 8000]) {
    const optimized = sampleAudioMotionTimeline(timeline, clips, at, last);
    assert.deepEqual(optimized, sampleAudioMotionTimeline(cold, clips, at));
    last = optimized.state;
  }
});

test('transition-free layered media prefills entry once and preserves looping and exact final poses', () => {
  const machine = { schema: 'skac.machine/1', layers: [
    { name: 'rain', entry: 'fall', states: { fall: { clip: 'drop', loop: 'loop' } } },
    { name: 'caption', entry: 'appear', states: { appear: { clip: 'letter' } } },
  ] };
  const clips = { drop: { ms: 200, play: (t) => ({ channels: { rain: t } }) },
    letter: { ms: 300, play: (t) => ({ channels: { letter: t } }) } };
  const timeline = prepareAudioMotionTimeline(machine, clips, 1200);
  assert.ok(timeline.steady);
  const cold = { ...timeline, steady: undefined };
  let prev;
  for (const at of [0, 16, 100, 210, 510, 1200, 290, 1, 998]) {
    const sampled = sampleAudioMotionTimeline(timeline, clips, at, prev);
    assert.deepEqual(sampled, sampleAudioMotionTimeline(cold, clips, at));
    assert.equal(sampled.state.snapshot.layers, timeline.steady.layers);
    prev = sampled.state;
  }
});

function wav() {
  const b = Buffer.alloc(16044);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(b.length - 44, 40);
  return b;
}

test('asset preview embeds local or packed audio, declares the media clock and validates every trigger', () => {
  const cwd = tmp('audio-preview-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const sample = run('sample', 'reward-counter').file;
  const source = JSON.parse(readFileSync(sample, 'utf8'));
  source.audio = { narration: 'data:audio/wav;base64,' + wav().toString('base64') };
  write(sample, JSON.stringify(source));
  const packed = run('pack', sample, '--format=binary').file;
  const sidecar = join(cwd, 'cues.json');
  write(join(cwd, 'voice.wav'), wav());
  const trigger = { name: 'land', ms: 240 };
  for (const [audio, expected] of [[{ file: 'voice.wav' }, 'embedded'], [{ url: 'https://example.org/a.mp3' }, 'https'], [{ resource: 'narration' }, 'asset']]) {
    write(sidecar, JSON.stringify({ ...audio, cues: [trigger] }));
    const result = run('preview', packed, '--audio-timeline=cues.json', '--force');
    assert.deepEqual(result.audioTimeline, { clock: 'media', source: expected, cues: 1 });
    const html = readFileSync(result.file, 'utf8');
    assert.match(html, /"name":"land","ms":240/);
    assert.match(html, expected === 'https' ? /media-src blob: https:\/\/example\.org;/ : /media-src blob: ;|media-src blob:;/);
    assert.match(html, /id="audio-status"/);
  }
  for (const [bad, error] of [
    [{ url: 'file:///tmp/a.wav', cues: [trigger] }, /invalid audio timeline URL/],
    [{ resource: 'missing', cues: [trigger] }, /audio resource not found/],
    [{ file: 'voice.wav', cues: [{ name: 'xpLabel', ms: 0 }] }, /invalid audio timeline cue at index 0/],
    [{ file: 'voice.wav', cues: [trigger, trigger] }, /duplicate audio timeline cue/],
    [{ file: 'voice.wav', cues: [trigger, { name: 'land', ms: 150 }] }, /invalid audio timeline cue at index 1/],
  ]) {
    write(sidecar, JSON.stringify(bad));
    assert.throws(() => run('preview', packed, '--audio-timeline=cues.json', '--out=bad.html'), error);
    assert.equal(existsSync(join(cwd, 'bad.html')), false);
  }
  write(sidecar, JSON.stringify({ file: 'voice.wav', cues: [trigger] }));
  assert.throws(() => run('preview', packed, '--audio-timeline=cues.json', '--force', '--out=voice.wav'), /overwrite its source audio/);
  assert.throws(() => run('preview', packed, '--audio-timeline=cues.json', '--force', '--out=cues.json'), /overwrite its audio timeline/);
  assert.throws(() => run('trace', packed, '--audio-timeline=cues.json'), /for asset preview/);
});
