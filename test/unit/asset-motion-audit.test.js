import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { tmp } from './helpers.js';

test('asset audit finds a jump and a bounded hold without channels or thresholds', async () => {
  const cwd = tmp('asset-motion-audit-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const path = join(cwd, 'rig.motion.json');
  writeFileSync(path, JSON.stringify({
    schema: 'skac.asset/1', name: 'AuditRig',
    artboard: { width: 80, height: 80, nodes: [{ kind: 'ellipse', x: 'tip', y: 32, width: 12, height: 12, fill: '#F09962', opacity: 'visible' }] },
    channels: { tip: 0, visible: 1 },
    clips: { example: { ms: 420, reducedAt: 100, tracks: {
      tip: [[0, 0], [80, 10], [100, 12], [240, 12], [260, 61], [420, 72]],
      visible: [[0, 1], [250, 0, 'hold']],
    } } },
    machine: { schema: 'skac.machine/1', values: {}, layers: [{ name: 'root', entry: 'rest', states: { rest: { clip: 'example' } }, transitions: [] }] },
  }));
  const packed = (await run('pack', path, '--format=binary')).file;
  const automatic = run('audit', packed);
  assert.equal(automatic.mode, 'clip-scan');
  assert.equal(automatic.scannedClips, 1);
  assert.ok(automatic.suspects.some(({ clip, channel }) => clip === 'example' && channel === 'tip'));
  const result = run('audit', packed, '--clip=example', '--trace=0:420:10');
  assert.equal(result.scannedChannels, 2);
  assert.equal(result.discrete, 1);
  assert.deepEqual(result.suspects.map(({ code, channel }) => [code, channel]), [
    ['motion-snap-candidate', 'tip'],
    ['motion-hold-candidate', 'tip'],
  ]);
  for (const s of result.suspects) {
    const argv = s.inspectArgv.slice(2);
    const sheet = await run(...argv, `--out=${s.code}.png`);
    assert.equal(sheet.renderer, 'canvaskit');
    assert.ok(sheet.tiles.some(({ t_ms }) => t_ms === s.fromMs));
  }
  assert.deepEqual(run('audit', packed, '--clip=example', '--reduced').suspects, []);
  assert.deepEqual(run('audit', packed, '--clip=example', '--trace=0:420:10', '--channel=tip', '--max-step=40', '--max-hold=120').findings
    .map(({ code }) => code), ['motion-hold-budget']);
  assert.throws(() => run('audit', packed, '--clip=example', '--trace=0:420:10', '--channel=tip', '--max-step=20', '--strict'), /exceeds the selected budget/);
});

test('asset build publishes one verifiable receipt and no output on strict motion failure', async () => {
  const cwd = tmp('asset-build-receipt-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const { file } = run('sample', 'reward-counter');
  const args = ['--commands=xpLabel="+88 XP"@0 land@0.1', '--trace=0,100,180,460', '--size=280x114'];
  await assert.rejects(run('build', file, ...args, '--strict', '--channel=landScale', '--max-step=0.001', '--out=failed'),
    (error) => error.extra.phase === 'audit' && error.extra.published === false);
  assert.equal(existsSync(join(cwd, 'failed')), false);
  const build = await run('build', file, ...args, '--out=verified');
  assert.ok(existsSync(build.receipt));
  const receipt = JSON.parse(readFileSync(build.receipt, 'utf8'));
  const digest = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  assert.equal(receipt.artifacts.pack.sha256, digest(build.pack));
  assert.equal(receipt.artifacts.storyboard.sha256, digest(build.storyboard));
  assert.equal(receipt.source.sha256, digest(file));
  assert.equal(receipt.artifacts.storyboard.frames, 4);
  assert.equal(receipt.checks.visualReview, 'not automatically scored');
  const check = await run('check', build.pack);
  assert.equal(check.name, 'RewardCounter');
  await assert.rejects(run('build', file, ...args, '--out=verified'), /destination exists/);
  assert.ok(!readdirSync(cwd).some((file) => file.startsWith('.skac-build-')));
});

test('asset build detects a joint separating in a clip never played by the idle machine', async () => {
  const cwd = tmp('asset-build-rig-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const file = join(cwd, 'cut.motion.json');
  const source = {
    schema: 'skac.asset/1', name: 'Cut',
    artboard: { width: 100, height: 100, nodes: [
      { kind: 'group', x: 10, y: 40, points: { shoulder: { x: 0, y: 0 } }, children: [] },
      { kind: 'group', x: 'pivot', y: 40, points: { sleeve: { x: 0, y: 0 } }, children: [] },
    ] },
    channels: { pivot: 10 },
    clips: { idle: { ms: 0, tracks: {} }, wave: { ms: 400, tracks: { pivot: [[0, 10], [176, 28], [400, 10]] } } },
    machine: { schema: 'skac.machine/1', values: { tap: { type: 'trigger' } }, layers: [{ name: 'body', entry: 'idle', states: {
      idle: { clip: 'idle' }, waving: { clip: 'wave' },
    }, transitions: [{ from: 'idle', to: 'waving', when: [['tap']] }] }] },
    attachments: [{ from: 'shoulder', to: 'sleeve', maxDistance: 1 }],
  };
  writeFileSync(file, JSON.stringify(source));
  const idle = await run('check', file, '--trace=0:400:8');
  assert.equal(idle.attachments[0].distance, 0, 'entry idle hides the broken clip');
  await assert.rejects(run('build', file, '--out=failed'), (error) => {
    assert.equal(error.extra.phase, 'rig-contact');
    assert.equal(error.extra.clip, 'wave');
    assert.equal(error.extra.contact.t_ms, 176);
    assert.equal(error.extra.contact.distance, 18);
    assert.ok(error.extra.inspectArgv.includes('--clip=wave'));
    return true;
  });
  assert.equal(existsSync(join(cwd, 'failed')), false);
  source.clips.wave.tracks.pivot = [[0, 10], [176, 10], [400, 10]];
  writeFileSync(file, JSON.stringify(source));
  const delivered = await run('build', file, '--out=verified');
  const receipt = JSON.parse(readFileSync(delivered.receipt, 'utf8'));
  assert.equal(receipt.checks.rigContacts.clips, 2);
  assert.equal(receipt.checks.rigContacts.maxGap, 0);
});
