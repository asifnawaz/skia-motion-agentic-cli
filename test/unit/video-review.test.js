import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { run } from '../../src/util.js';
import { tmp } from './helpers.js';

const codecsAvailable = !['ffmpeg', 'ffprobe'].some((bin) => run(bin, ['-version'], { timeout: 5000 }).code !== 0);

test('video review locates an omitted event and writes the matching frame pair', { skip: !codecsAvailable }, () => {
  const cwd = tmp('video-review-');
  for (const [name, extra] of [
    ['ref', ['-vf', "drawbox=x=0:y=0:w=64:h=64:color=white:t=fill:enable='between(t,1.0,1.4)'"]],
    ['candidate', []],
  ]) {
    const result = run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=64x64:r=30:d=3', ...extra,
      '-threads', '1', '-c:v', 'libx264', join(cwd, name + '.mp4')]);
    assert.equal(result.code, 0, result.stderr);
  }
  const flags = ['compare', 'ref.mp4', 'candidate.mp4', '--review', '--out=paired.png'];
  const review = execute(flags, cwd);
  assert.equal(review.comparison, 'sampled-video-review');
  assert.equal(review.audioCompared, false);
  assert.equal(review.sampledFrames.compared, 15);
  assert.equal(review.missingEventWindows, 1);
  assert.equal(review.worstWindows[0].candidateMotionPeak, 0);
  assert.ok(review.worstWindows[0].referenceMotionPeak > 200);
  assert.deepEqual(review.sheet.timesMs, [1000]);
  const png = readFileSync(review.sheet.file);
  assert.equal(png.readUInt32BE(16), 480);
  assert.equal(png.readUInt32BE(20), 240);
  assert.throws(() => execute(flags, cwd), /already exists/);
  const reversed = execute(['compare', 'candidate.mp4', 'ref.mp4', '--review'], cwd);
  assert.equal(reversed.missingEventWindows, 0);
  assert.equal(reversed.unexpectedEventWindows, 1);
  const same = execute(['compare', 'ref.mp4', 'ref.mp4', '--review'], cwd);
  assert.equal(same.missingEventWindows, 0);
  assert.deepEqual(same.worstWindows, []);
  assert.throws(() => execute([...flags, '--parity'], cwd), /choose parity or review/);
});
