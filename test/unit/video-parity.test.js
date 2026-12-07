import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { execute } from '../../src/cli.js';
import { run } from '../../src/util.js';
import { tmp } from './helpers.js';

test('parity compares actual decoded frames and never labels a prefix or normalized resize exact', {
  skip: run('ffmpeg', ['-version'], { timeout: 5000 }).code !== 0 || run('ffprobe', ['-version'], { timeout: 5000 }).code !== 0,
}, () => {
  const cwd = tmp('video-parity-');
  for (const [name, color] of [['ref', 'red'], ['new', 'blue']]) {
    const out = run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=${color}:s=32x32:r=10`, '-frames:v', '3',
      '-c:v', 'libx264', '-threads', '1', join(cwd, `${name}.mp4`)]);
    assert.equal(out.code, 0, out.stderr);
  }
  const self = execute(['compare', 'ref.mp4', 'ref.mp4', '--parity'], cwd);
  assert.equal(self.exactVideo, true);
  assert.equal(self.comparedFrames, 3);
  assert.equal(self.audioCompared, false);
  const cut = execute(['compare', 'ref.mp4', 'ref.mp4', '--parity', '--frames=1'], cwd);
  assert.equal(cut.ok, true);
  assert.equal(cut.exactVideo, false);
  assert.equal(cut.scope, 'prefix');
  const rescaled = execute(['compare', 'ref.mp4', 'ref.mp4', '--parity', '--size=16x16'], cwd);
  assert.equal(rescaled.exactVideo, false);
  const different = execute(['compare', 'ref.mp4', 'new.mp4', '--parity'], cwd);
  assert.equal(different.ok, false);
  assert.equal(different.differentFrames, 3);
  assert.deepEqual(different.firstDifference, { frame: 0, referenceMs: 0, pixels: true, timing: false });
});
