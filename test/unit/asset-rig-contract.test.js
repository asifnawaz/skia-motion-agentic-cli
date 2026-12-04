import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { execute } from '../../src/cli.js';
import { tmp } from './helpers.js';

test('a rig contract rejects altered rest pixels, concealed gaps and sliding painted feet', async () => {
  const cwd = tmp('rig-paint-contract-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const source = join(cwd, 'toy.motion.json');
  const contract = join(cwd, 'toy.rig.json');
  const box = (x, y, width, height, fill) => ({ kind: 'roundRect', x, y, width, height, radius: 0, fill });
  const make = (a = 0, b = 0) => ({
    schema: 'skac.asset/1', name: 'PaintedToy',
    artboard: { width: 80, height: 80, nodes: [
      // An unrelated opaque backdrop covers any gap in the full render.
      box(4, 4, 72, 72, '#344655'),
      { kind: 'group', x: 40, y: 32, points: { parent: { x: 0, y: 0 } }, children: [box(-12, -8, 20, 18, '#AF6451')] },
      { kind: 'group', x: 40, y: 32, points: { child: { x: 0, y: 0 } }, children: [box('paintX', -8, 20, 18, '#AF6451')] },
      { kind: 'group', x: 'footX', y: 56, points: { foot: { x: 0, y: 4 } }, children: [box(-3, -3, 8, 8, '#EBD4B4')] },
    ] },
    channels: { paintX: -8, footX: 40 },
    clips: {
      idle: { ms: 0, tracks: {} },
      bend: { ms: 400, tracks: { paintX: [[0, -8], [197, -8 + a], [400, -8]], footX: [[0, 40], [197, 40 + b], [400, 40]] } },
    },
    machine: { schema: 'skac.machine/1', values: { test: { type: 'trigger' } }, layers: [{
      name: 'main', entry: 'idle', states: { idle: { clip: 'idle' }, bend: { clip: 'bend' } },
      transitions: [{ from: 'idle', to: 'bend', when: [['test']] }],
    }] },
    attachments: [{ from: 'parent', to: 'child', maxDistance: 0 }],
  });
  writeFileSync(source, JSON.stringify(make()));
  const packed = run('pack', source, '--format=binary').file;
  const reference = (await run('frame', packed, '--trace=0', '--out=rest.png')).file;
  const referenceSha256 = createHash('sha256').update(readFileSync(reference)).digest('hex');
  const rig = { schema: 'skac.rig-contract/1', rest: { reference: 'rest.png', referenceSha256, maxChangedFraction: 0, pixelDelta: 0 },
    seams: [{ id: 'join', parent: 'parent', child: 'child', clip: 'bend', radius: 4, minOverlap: 0.8, stepMs: 40 }],
    plants: [{ id: 'foot', point: 'foot', clip: 'bend', fromMs: 0, toMs: 400, groundY: 60, maxDrift: 0.5 }] };
  writeFileSync(contract, JSON.stringify(rig));
  const good = await run('build', source, '--out=good', '--require-rig');
  const receipt = JSON.parse(readFileSync(good.receipt, 'utf8'));
  assert.equal(good.rigChecks, 3);
  assert.equal(receipt.rig.rest.changed, 0);
  assert.equal(receipt.rig.seams[0].overlap, 1);
  assert.equal(receipt.rig.plants[0].worst.drift, 0);

  for (const [name, mutate, expected] of [
    ['rest', () => { const s = make(); s.artboard.nodes[0].fill = '#527A84'; return s; }, /does not match/],
    ['seam', () => make(17, 0), /loses paint overlap/],
    ['plant', () => make(0, 7), /drifts or leaves the floor/],
  ]) {
    writeFileSync(source, JSON.stringify(mutate()));
    await assert.rejects(run('build', source, `--out=${name}`, '--require-rig'), (error) => {
      assert.match(error.message, expected);
      assert.equal(error.extra.phase, 'rig-contract');
      if (name === 'seam') {
        const seam = error.extra.rig.seams[0];
        assert.equal(seam.overlap, 0);
        assert.ok(seam.t_ms > 120 && seam.t_ms < 260, 'seam fails inside the bend, not just on its key');
      }
      return true;
    });
    assert.equal(existsSync(join(cwd, name)), false);
  }
});

test('pose bounds reject a painted hand tipped sideways despite an attached wrist and matching end poses', async () => {
  const cwd = tmp('rig-pose-window-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const source = join(cwd, 'gesture.motion.json');
  const pose = {
    schema: 'skac.asset/1', name: 'Wrist', artboard: { width: 80, height: 80, nodes: [
      { kind: 'group', x: 40, y: 46, points: { socket: { x: 0, y: 0 } }, children: [] },
      { kind: 'group', x: 40, y: 46, rotation: 'wristAngle',
        points: { wrist: { x: 0, y: 0 }, tip: { x: 0, y: -18 } },
        children: [{ kind: 'roundRect', x: -6, y: -18, width: 12, height: 20, radius: 5, fill: '#ECBD88' }] },
    ] },
    channels: { wristAngle: 0 },
    clips: { wave: { ms: 60, tracks: { wristAngle: [[0, 0], [60, 0]] } } },
    machine: { schema: 'skac.machine/1', values: {}, layers: [{
      name: 'main', entry: 'wave', states: { wave: { clip: 'wave' } }, transitions: [],
    }] },
    attachments: [{ from: 'socket', to: 'wrist', maxDistance: 0 }],
  };
  writeFileSync(join(cwd, 'gesture.rig.json'), JSON.stringify({ schema: 'skac.rig-contract/1', poses: [{
    id: 'straight-paw', point: 'tip', relativeTo: 'wrist', clip: 'wave', fromMs: 0, toMs: 60, dx: [-5, 5], dy: [-20, -16],
  }] }));
  writeFileSync(source, JSON.stringify(pose));
  const good = await run('build', source, '--require-rig', '--out=good');
  assert.equal(good.rigChecks, 1);
  pose.clips.wave.tracks.wristAngle.splice(1, 0, [21, 58], [23, 0]);
  writeFileSync(source, JSON.stringify(pose));
  await assert.rejects(run('build', source, '--require-rig', '--out=bad'), (error) => {
    assert.equal(error.extra.phase, 'rig-contract');
    assert.equal(error.extra.rig.poses[0].worst.t_ms, 21);
    return true;
  });
  assert.equal(existsSync(join(cwd, 'bad')), false);
});

test('a continuous contour rejects cut pieces and a speed window rejects a fast attached reach', async () => {
  const cwd = tmp('rig-contour-pace-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const source = join(cwd, 'reach.motion.json');
  const contract = join(cwd, 'reach.rig.json');
  const outline = { kind: 'path', commands: [['M', 0, 0], ['L', 12, 0], ['L', 12, 7], ['L', 0, 7], ['Z']], fill: '#336655' };
  const scene = {
    schema: 'skac.asset/1', name: 'Reach',
    artboard: { width: 80, height: 60, nodes: [
      { kind: 'group', x: 10, y: 20, points: { origin: { x: 0, y: 0 } }, children: [] },
      { kind: 'group', x: 'reach', y: 20, points: { finger: { x: 12, y: 4 }, outline: { x: 0, y: 0 } }, children: [outline] },
    ] },
    clips: { reach: { ms: 200, tracks: { reach: [[0, 10], [200, 34]] } } },
    channels: { reach: 10 },
    machine: { schema: 'skac.machine/1', values: {}, layers: [
      { name: 'main', entry: 'move', states: { move: { clip: 'reach' } }, transitions: [] },
    ] },
  };
  writeFileSync(contract, JSON.stringify({ schema: 'skac.rig-contract/1', contours: [{ id: 'whole-sleeve', part: 'outline' }],
    poses: [{ id: 'reach-pace', point: 'finger', relativeTo: 'origin', clip: 'reach', fromMs: 0, toMs: 200, maxSpeed: 200 }] }));
  writeFileSync(source, JSON.stringify(scene));
  const good = await run('build', source, '--out=good', '--require-rig');
  const { rig } = JSON.parse(readFileSync(good.receipt, 'utf8'));
  assert.equal(good.rigChecks, 2);
  assert.ok(Math.abs(rig.poses[0].speed.rate - 120) < 0.001);
  scene.artboard.nodes[1].children.push({ ...outline, commands: outline.commands.map(([op, x, y]) => op === 'Z' ? [op] : [op, x + 4, y]) });
  writeFileSync(source, JSON.stringify(scene));
  await assert.rejects(run('build', source, '--out=cut', '--require-rig'), /not a single closed painted path/);
  scene.artboard.nodes[1].children.pop();
  scene.clips.reach.tracks.reach = [[0, 10], [80, 10], [100, 34], [200, 34]];
  writeFileSync(source, JSON.stringify(scene));
  await assert.rejects(run('build', source, '--out=too-fast', '--require-rig'), (error) => {
    assert.match(error.message, /moves 1200 points\/s/);
    assert.equal(error.extra.phase, 'rig-contract');
    return true;
  });
  assert.equal(existsSync(join(cwd, 'cut')), false);
  assert.equal(existsSync(join(cwd, 'too-fast')), false);
});

test('build reports all rig defects and independently tests repeat-trigger playback', async () => {
  const cwd = tmp('rig-replay-batch-');
  const run = (...args) => execute(['asset', ...args], cwd);
  const file = join(cwd, 'wave.motion.json');
  const sidecar = join(cwd, 'wave.rig.json');
  const move = { from: 'idle', to: 'wave', when: [['wave']] };
  const looping = { from: 'wave', to: 'wave', when: [['wave']] };
  const outline = { kind: 'path', commands: [['M', 0, 0], ['L', 14, 0], ['L', 14, 10], ['L', 0, 10], ['Z']], fill: '#245654' };
  const scene = {
    schema: 'skac.asset/1', name: 'ReplayWave',
    artboard: { width: 140, height: 100, nodes: [
      { kind: 'group', points: { shoulder: { x: 0, y: 40 } }, children: [] },
      { kind: 'group', x: 'handX', y: 40, points: { hand: { x: 12, y: 6 } }, children: [outline] },
    ] },
    channels: { handX: 0 },
    clips: { idle: { ms: 0, tracks: {} }, wave: { ms: 250, tracks: { handX: [[0, 0], [250, 15]] } } },
    machine: { schema: 'skac.machine/1', values: { wave: { type: 'trigger' } }, layers: [{
      name: 'reaction', entry: 'idle', states: { idle: { clip: 'idle' }, wave: { clip: 'wave' } }, transitions: [move],
    }] },
  };
  const spec = { schema: 'skac.rig-contract/1', contours: [{ id: 'sleeve', part: 'hand' }],
    poses: [{ id: 'lift', point: 'hand', relativeTo: 'shoulder', clip: 'wave', fromMs: 0, toMs: 250, maxSpeed: 140 }],
    replays: [{ id: 'no-restart', baseline: [['wave', 40]], candidate: [['wave', 40], ['wave', 170]],
      throughMs: 400, requireState: { layer: 'reaction', state: 'wave', atMs: 80 } }],
  };
  writeFileSync(file, JSON.stringify(scene));
  writeFileSync(sidecar, JSON.stringify(spec));
  const good = await run('build', file, '--out=good', '--require-rig');
  const receipt = JSON.parse(readFileSync(good.receipt, 'utf8'));
  assert.equal(good.rigChecks, 3);
  assert.deepEqual(receipt.rig.replays[0].expectedState, { layer: 'reaction', state: 'wave', t_ms: 80, baseline: 'wave', candidate: 'wave' });

  scene.artboard.nodes[1].children.push({ ...outline, fill: '#383837' });
  scene.clips.wave.tracks.handX = [[0, 0], [80, 0], [100, 20], [250, 15]];
  scene.machine.layers[0].transitions.push(looping);
  writeFileSync(file, JSON.stringify(scene));
  await assert.rejects(run('build', file, '--out=bad', '--require-rig'), (error) => {
    assert.deepEqual(error.extra.problems.map(({ check }) => check), ['contour', 'speed', 'replay']);
    assert.equal(error.extra.rig.replays[0].mismatch.t_ms, 170);
    assert.ok(error.extra.problems[2].inspectArgv.includes('--commands=wave@0.04 wave@0.17'));
    return true;
  });
  assert.equal(existsSync(join(cwd, 'bad')), false);

  spec.replays[0].requireState.atMs = 20;
  spec.contours = [];
  spec.poses = [];
  writeFileSync(file, JSON.stringify(scene));
  writeFileSync(sidecar, JSON.stringify(spec));
  await assert.rejects(run('build', file, '--out=no-input', '--require-rig'), (error) => {
    assert.equal(error.extra.rig.replays[0].mismatch.kind, 'expected-state-not-reached');
    return true;
  });
  assert.equal(existsSync(join(cwd, 'no-input')), false);
});
