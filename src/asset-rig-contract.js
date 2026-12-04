import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { loadCanvasKit } from './asset-text-layout.js';
import { openAssetRaster } from './asset-canvaskit.js';
import { assetRuntime } from './asset-runtime.js';
import { fail } from './util.js';

const MAX_FILE = 8 * 1024 * 1024;
const MAX_SAMPLES = 256;
const MAX_POSE_SAMPLES = 1024;
const format = 'skac.rig-contract/1';
const invalid = (detail) => fail(`invalid rig contract: ${detail}`, 'see skac docs commands for the rig contract fields');

function boundedRead(path, maxBytes) {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > maxBytes) invalid('expected a regular, size-limited input file');
  return readFileSync(path);
}

function number(value, min, max, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) invalid(`${label} must be in ${min}..${max}`);
  return value;
}

function namedGroup(nodes, point, ancestors = []) {
  for (const node of nodes) {
    if (node.kind !== 'group') continue;
    if (Object.hasOwn(node.points ?? {}, point)) return [node, ancestors];
    const found = namedGroup(node.children, point, [...ancestors, node]);
    if (found) return found;
  }
}

function hasPaint(nodes) {
  return nodes.some((node) => node.kind !== 'group' || hasPaint(node.children));
}

function isolate(asset, name) {
  const found = namedGroup(asset.artboard.nodes, name);
  if (!found) invalid(`seam point "${name}" must be on a named group, not a mesh pin`);
  const [node, ancestors] = found;
  if (!hasPaint(node.children)) invalid(`seam point "${name}" must belong to a painted part`);
  if (ancestors.some((parent) => parent.row)) invalid(`cannot isolate "${name}" inside a row whose siblings affect its position`);
  return [node, ancestors, {
    ...asset, artboard: { ...asset.artboard, nodes: ancestors.reduceRight((items, group) => [{ ...group, children: items }], [node]) },
  }];
}

function channelsOf(tree, available, result = new Set()) {
  if (typeof tree === 'string' && Object.hasOwn(available, tree)) result.add(tree);
  else if (tree && typeof tree === 'object') for (const value of Object.values(tree)) channelsOf(value, available, result);
  return result;
}

function pointChannels(board, owners) {
  const groups = owners.flatMap(([node, ancestors]) => [...ancestors, node]);
  if (groups.some((group) => group.row)) return new Set(Object.keys(board.channels));
  return channelsOf(groups.map(({ x, y, rotation, scaleX, scaleY, points }) => ({ x, y, rotation, scaleX, scaleY, points })), board.channels);
}

function timesOf(clip, step, relevant) {
  const times = new Set([0, clip.ms]);
  for (let t = step; t < clip.ms; t += step) times.add(t);
  for (const [channel, keys] of Object.entries(clip.tracks)) {
    if (!relevant.has(channel)) continue;
    for (let i = 0; i < keys.length; i++) {
      times.add(keys[i][0]);
      if (i > 0) times.add((keys[i][0] + keys[i - 1][0]) / 2);
    }
  }
  return [...times].sort((a, b) => a - b);
}

async function checkRest(board, size, pose, contract, definition) {
  const { reference, referenceSha256, maxChangedFraction = 0.005, pixelDelta = 12 } = definition;
  if (typeof reference !== 'string' || !/\.png$/i.test(reference)) invalid('rest.reference must point to a PNG');
  number(maxChangedFraction, 0, 1, 'rest.maxChangedFraction');
  number(pixelDelta, 0, 254, 'rest.pixelDelta');
  const path = resolve(dirname(contract), reference);
  const ck = await loadCanvasKit();
  const bytes = boundedRead(path, MAX_FILE);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (referenceSha256 !== undefined && (typeof referenceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(referenceSha256))) {
    invalid('rest.referenceSha256 must be a 64-character lowercase SHA-256');
  }
  if (referenceSha256 && hash !== referenceSha256) {
    fail('approved rig reference hash changed', 'restore the approved reference; do not regenerate the expected image from the candidate', { expected: referenceSha256, actual: hash });
  }
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(png) || bytes.toString('ascii', 12, 16) !== 'IHDR') invalid('rest reference is not a PNG');
  if (bytes.readUInt32BE(16) !== size.width || bytes.readUInt32BE(20) !== size.height) invalid('rest reference dimensions must match the natural artboard');
  const expected = ck.MakeImageFromEncoded(bytes);
  if (!expected) invalid('rest reference is not a readable PNG');
  let raster;
  try {
    if (expected.width() !== size.width || expected.height() !== size.height) invalid('rest reference dimensions must match the natural artboard');
    const ref = expected.readPixels(0, 0, {
      ...size, colorType: ck.ColorType.RGBA_8888, alphaType: ck.AlphaType.Premul, colorSpace: ck.ColorSpace.SRGB,
    });
    if (!ref) invalid('could not read rest reference pixels');
    raster = await openAssetRaster(board, size);
    const actual = raster.pixels(pose.channels, pose.values);
    let changed = 0;
    let ink = 0;
    let peak = 0;
    let worst;
    for (let i = 0; i < actual.length; i += 4) {
      if (!actual[i + 3] && !ref[i + 3]) continue;
      ink++;
      const delta = Math.max(Math.abs(actual[i] - ref[i]), Math.abs(actual[i + 1] - ref[i + 1]),
        Math.abs(actual[i + 2] - ref[i + 2]), Math.abs(actual[i + 3] - ref[i + 3]));
      if (delta > pixelDelta) changed++;
      if (delta > peak) {
        peak = delta;
        worst = { x: (i / 4) % size.width, y: Math.floor(i / 4 / size.width) };
      }
    }
    if (!ink) invalid('rest reference and render are both empty');
    const changedFraction = changed / ink;
    return {
      passed: changedFraction <= maxChangedFraction, changed, ink, changedFraction, maxChangedFraction, pixelDelta, peak, worst,
      referenceSha256: hash,
    };
  } finally {
    raster?.close();
    expected.delete();
  }
}

function overlap(a, b, patch, center, radius) {
  let both = 0;
  let disk = 0;
  for (let y = 0; y < patch.height; y++) for (let x = 0; x < patch.width; x++) {
    if (Math.hypot(patch.x + x + 0.5 - center.x, patch.y + y + 0.5 - center.y) > radius) continue;
    disk++;
    const index = (y * patch.width + x) * 4 + 3;
    if (a[index] >= 128 && b[index] >= 128) both++;
  }
  return disk ? both / disk : 0;
}

function replayTriggers(list, throughMs, board, label) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 16) invalid(`${label} needs 1–16 [trigger, timeMs] pairs`);
  return list.map((pair) => {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string'
      || !Object.hasOwn(board.machine.values ?? {}, pair[0]) || board.machine.values[pair[0]].type !== 'trigger') {
      invalid(`${label} needs a declared machine trigger in each pair`);
    }
    return { name: pair[0], at: number(pair[1], 0, throughMs, label) / 1000 };
  });
}

function checkReplay(runtime, board, size, replay) {
  const { id, baseline, candidate, throughMs, requireState } = replay ?? {};
  number(throughMs, 1, 8000, 'replay.throughMs');
  const base = replayTriggers(baseline, throughMs, board, 'replay.baseline');
  const trial = replayTriggers(candidate, throughMs, board, 'replay.candidate');
  const { layer, state, atMs } = requireState ?? {};
  if (typeof layer !== 'string' || typeof state !== 'string' ||
      !board.machine.layers.some((entry) => entry.name === layer && Object.hasOwn(entry.states, state))) {
    invalid(`replay "${id}" needs an expected layer and state`);
  }
  number(atMs, 0, throughMs, 'replay.requireState.atMs');
  const times = new Set([0, atMs, throughMs]);
  for (let time = 16; time < throughMs; time += 16) times.add(time);
  for (const { at } of [...base, ...trial]) {
    const time = at * 1000;
    times.add(time);
    if (time + 1 < throughMs) times.add(time + 1);
  }
  const samples = [...times].sort((a, b) => a - b);
  const prior = runtime.traceAsset(board, samples, base, false, size);
  const next = runtime.traceAsset(board, samples, trial, false, size);
  const checkpoint = samples.indexOf(atMs);
  const expectedState = { layer, state, t_ms: atMs, baseline: prior[checkpoint].states[layer], candidate: next[checkpoint].states[layer] };
  let mismatch;
  if (expectedState.baseline !== state || expectedState.candidate !== state) {
    mismatch = { t_ms: atMs, kind: 'expected-state-not-reached', layer, state,
      baseline: expectedState.baseline, candidate: expectedState.candidate };
  } else {
    for (let i = 0; i < samples.length && !mismatch; i++) {
      const previous = prior[i], current = next[i];
      const differingLayer = Object.keys(previous.states).find((name) => previous.states[name] !== current.states[name]);
      const differingChannel = Object.keys(previous.channels).find((name) => Math.abs(previous.channels[name] - current.channels[name]) > 1e-6);
      if (differingLayer) mismatch = { kind: 'state', t_ms: samples[i], name: differingLayer,
        baseline: previous.states[differingLayer], candidate: current.states[differingLayer] };
      else if (differingChannel) mismatch = { kind: 'channel', t_ms: samples[i], name: differingChannel,
        baseline: previous.channels[differingChannel], candidate: current.channels[differingChannel] };
    }
  }
  return { id, samples: samples.length, passed: !mismatch, expectedState, ...(mismatch && { mismatch }) };
}

export async function verifyRigContract(board, contract, pose, { artboard, input } = {}) {
  const runtime = assetRuntime();
  const bytes = boundedRead(contract, 64 * 1024);
  let spec;
  try { spec = JSON.parse(bytes.toString('utf8')); } catch { invalid('expected JSON'); }
  if (!spec || spec.schema !== format) invalid(`expected schema ${format}`);
  const size = { width: board.artboard.width, height: board.artboard.height };
  if (Object.values(size).some((n) => !Number.isInteger(n) || n < 1 || n > 1024)) invalid('rig checks need an integer natural artboard no larger than 1024×1024');
  const { rest, seams = [], plants = [], poses = [], contours = [], replays = [] } = spec;
  if (!Array.isArray(seams) || seams.length > 12 || !Array.isArray(plants) || plants.length > 12 || !Array.isArray(poses) || poses.length > 12 || !Array.isArray(contours) || contours.length > 12 || !Array.isArray(replays) || replays.length > 4 || (!rest && !seams.length && !plants.length && !poses.length && !contours.length && !replays.length)) {
    invalid('declare a rest reference and/or up to 12 each of seams, planted contacts, pose windows and continuous contours, or up to 4 replay comparisons');
  }
  if (rest && (typeof rest !== 'object' || Array.isArray(rest))) invalid('rest must be an object');
  const plan = [];
  const clips = runtime.assetClips(board);
  let selected = 0;
  const ids = new Set();
  for (const seam of seams) {
    if (!seam || typeof seam.id !== 'string' || !seam.id || ids.has(seam.id)) invalid('each seam needs a unique id');
    ids.add(seam.id);
    const { id, parent, child, clip, radius = 5, minOverlap = 0.2, stepMs = 40 } = seam;
    if (typeof parent !== 'string' || typeof child !== 'string' || parent === child) invalid('a seam needs different named parent and child points');
    if (typeof clip !== 'string' || !Object.hasOwn(clips, clip)) invalid(`seam "${id}" needs a known clip`);
    number(radius, 2, 30, 'seam.radius');
    number(minOverlap, 0.001, 1, 'seam.minOverlap');
    number(stepMs, 8, 100, 'seam.stepMs');
    const [a, aa, partA] = isolate(board, parent);
    const [b, ba, partB] = isolate(board, child);
    if (a === b || aa.includes(b) || ba.includes(a)) invalid('seam points must be on independent paint groups, not the same or nested group');
    const relevant = channelsOf(partB.artboard.nodes, board.channels, channelsOf(partA.artboard.nodes, board.channels));
    const times = timesOf(board.clips[clip], stepMs, relevant);
    selected += times.length;
    if (selected > MAX_SAMPLES) invalid(`seam audit exceeds ${MAX_SAMPLES} pose samples; split the contract by clip`);
    plan.push({ id, parent, child, clip, radius, minOverlap, times, partA, partB });
  }
  const report = { schema: format, contractSha256: createHash('sha256').update(bytes).digest('hex'),
    ...(artboard && { artboard }), seams: [], plants: [], poses: [], contours: [], replays: [] };
  const problems = [];
  if (rest) {
    report.rest = await checkRest(board, size, pose, contract, rest);
    if (!report.rest.passed) problems.push({ check: 'rest', message: 'rig rest does not match its approved PNG',
      hint: 'restore the neutral cut and paint before animating' });
  }
  for (const check of contours) {
    const { id, part } = check ?? {};
    if (typeof id !== 'string' || !id || ids.has(id) || typeof part !== 'string') invalid('each contour needs a unique id and a named paint group');
    ids.add(id);
    const owner = namedGroup(board.artboard.nodes, part);
    if (!owner) invalid(`contour "${id}" cannot find named point "${part}"`);
    const [node] = owner;
    const [shape] = node.children;
    const passed = !node.clip && node.children.length === 1 && shape?.kind === 'path' && shape.fill !== undefined
      && shape.commands[0]?.[0] === 'M' && shape.commands.at(-1)?.[0] === 'Z'
      && shape.commands.slice(1, -1).every(([op]) => op !== 'M' && op !== 'Z');
    report.contours.push({ id, part, passed });
    if (!passed) problems.push({ id, check: 'contour', message: `contour "${id}" is not a single closed painted path`,
      hint: 'isolate one deforming outline in its own named group; keep decorations outside that group' });
  }
  for (const item of plan) {
    const { id, parent, child, clip, radius, minOverlap, times, partA, partB } = item;
    const a = await openAssetRaster(partA, size);
    let b;
    try {
      b = await openAssetRaster(partB, size);
      let lowest = { overlap: Infinity };
      for (const t_ms of times) {
        const channels = { ...board.channels, ...clips[clip].play(t_ms).channels };
        const points = runtime.assetPoints(board, channels, size);
        const p = points[parent], q = points[child];
        const center = { x: (p.x + q.x) * 0.5, y: (p.y + q.y) * 0.5 };
        const x = Math.max(0, Math.floor(center.x - radius)), y = Math.max(0, Math.floor(center.y - radius));
        const width = Math.min(size.width, Math.ceil(center.x + radius)) - x;
        const height = Math.min(size.height, Math.ceil(center.y + radius)) - y;
        const patch = { x, y, width, height };
        const coverage = width <= 0 || height <= 0 ? 0
          : overlap(a.pixels(channels, pose.values, patch), b.pixels(channels, pose.values, patch), patch, center, radius);
        if (coverage < lowest.overlap) lowest = { overlap: coverage, t_ms, center };
      }
      const passed = lowest.overlap >= minOverlap;
      report.seams.push({ id, clip, parent, child, samples: times.length, minOverlap, passed, ...lowest });
      if (!passed) problems.push({ id, check: 'seam', t_ms: lowest.t_ms,
        message: `rig seam "${id}" loses paint overlap in "${clip}" at ${lowest.t_ms} ms`,
        hint: 'inspect isolated child and parent; preserve hidden artwork behind the joint' });
    } finally {
      a.close();
      b?.close();
    }
  }
  for (const plant of plants) {
    const { id, point, clip, fromMs, toMs, maxDrift = 0.5, groundY, maxGroundError = 0.5 } = plant ?? {};
    if (typeof id !== 'string' || !id || ids.has(id) || typeof point !== 'string') invalid('each planted contact needs a unique id and a named point');
    ids.add(id);
    if (typeof clip !== 'string' || !Object.hasOwn(clips, clip)) invalid(`plant "${id}" needs a known clip`);
    const owner = namedGroup(board.artboard.nodes, point);
    if (!owner || !hasPaint(owner[0].children)) invalid(`plant point "${point}" must belong to a painted part`);
    const end = clips[clip].ms;
    number(fromMs, 0, end, 'plant.fromMs');
    number(toMs, fromMs, end, 'plant.toMs');
    number(maxDrift, 0, 1024, 'plant.maxDrift');
    number(maxGroundError, 0, 1024, 'plant.maxGroundError');
    if (groundY !== undefined) number(groundY, 0, size.height, 'plant.groundY');
    const times = new Set([fromMs, toMs]);
    for (let t = fromMs + 16; t < toMs; t += 16) times.add(t);
    const relevant = pointChannels(board, [owner]);
    for (const [channel, keys] of Object.entries(board.clips[clip].tracks)) {
      if (!relevant.has(channel)) continue;
      for (const key of keys) if (key[0] > fromMs && key[0] < toMs) times.add(key[0]);
    }
    if (times.size > MAX_SAMPLES) invalid(`plant "${id}" exceeds ${MAX_SAMPLES} pose samples; shorten its window`);
    let origin;
    let worst = { drift: 0, t_ms: fromMs };
    let floor = { error: 0, t_ms: fromMs };
    for (const t_ms of times) {
      const p = runtime.assetPoints(board, { ...board.channels, ...clips[clip].play(t_ms).channels }, size)?.[point];
      if (!p) invalid(`unknown planted point "${point}"`);
      origin ??= p;
      const drift = Math.hypot(p.x - origin.x, p.y - origin.y);
      if (drift > worst.drift) worst = { drift, t_ms };
      if (groundY !== undefined && Math.abs(p.y - groundY) > floor.error) floor = { error: Math.abs(p.y - groundY), t_ms };
    }
    const passed = worst.drift <= maxDrift && floor.error <= maxGroundError;
    report.plants.push({ id, point, clip, samples: times.size, passed, worst, maxDrift,
      ...(groundY !== undefined && { groundY, floor, maxGroundError }) });
    if (!passed) problems.push({ id, check: 'plant', t_ms: worst.drift > maxDrift ? worst.t_ms : floor.t_ms,
      message: `planted contact "${id}" drifts or leaves the floor in "${clip}"`,
      hint: 'adjust the root motion or planted limb, not the contact window' });
  }
  for (const check of poses) {
    const { id, point, relativeTo, clip, fromMs, toMs, dx, dy, maxSpeed } = check ?? {};
    if (typeof id !== 'string' || !id || ids.has(id) || typeof point !== 'string'
      || typeof relativeTo !== 'string' || point === relativeTo) invalid('each pose window needs a unique id and two different named points');
    ids.add(id);
    if (typeof clip !== 'string' || !Object.hasOwn(clips, clip)) invalid(`pose "${id}" needs a known clip`);
    const end = clips[clip].ms;
    number(fromMs, 0, end, 'pose.fromMs');
    number(toMs, fromMs, end, 'pose.toMs');
    if (dx === undefined && dy === undefined && maxSpeed === undefined) invalid(`pose "${id}" needs dx, dy or maxSpeed`);
    if (maxSpeed !== undefined) {
      number(maxSpeed, 0, 10000, 'pose.maxSpeed');
      if (toMs === fromMs) invalid(`pose "${id}" needs a nonzero window to measure speed`);
    }
    const bounds = Object.entries({ dx, dy }).filter(([, limits]) => limits !== undefined);
    for (const [axis, limits] of bounds) {
      if (!Array.isArray(limits) || limits.length !== 2) invalid(`pose.${axis} must be a [min, max] pair`);
      number(limits[0], -2048, 2048, `pose.${axis}[0]`);
      number(limits[1], limits[0], 2048, `pose.${axis}[1]`);
    }
    const subject = namedGroup(board.artboard.nodes, point);
    const reference = namedGroup(board.artboard.nodes, relativeTo);
    if (!subject || !hasPaint(subject[0].children) || !reference) invalid(`pose "${id}" requires a painted subject and a named group reference`);
    const relevant = pointChannels(board, [subject, reference]);
    const window = board.clips[clip];
    const times = new Set([fromMs, toMs]);
    for (let t = fromMs + 16; t < toMs; t += 16) {
      times.add(t);
      if (times.size > MAX_POSE_SAMPLES) invalid(`pose "${id}" exceeds ${MAX_POSE_SAMPLES} samples; shorten its window`);
    }
    for (const [channel, keys] of Object.entries(window.tracks)) {
      if (!relevant.has(channel)) continue;
      for (let i = 0; i < keys.length; i++) {
        const t = keys[i][0], mid = i > 0 ? (t + keys[i - 1][0]) / 2 : t;
        if (t > fromMs && t < toMs) times.add(t);
        if (mid > fromMs && mid < toMs) times.add(mid);
        if (times.size > MAX_POSE_SAMPLES) invalid(`pose "${id}" exceeds ${MAX_POSE_SAMPLES} samples; shorten its window`);
      }
    }
    let worst, speed, previous;
    for (const t_ms of [...times].sort((a, b) => a - b)) {
      const points = runtime.assetPoints(board, { ...board.channels, ...clips[clip].play(t_ms).channels }, size);
      const p = points?.[point], q = points?.[relativeTo];
      if (!p || !q) invalid(`pose "${id}" has an unresolved point at ${t_ms} ms`);
      const delta = { dx: p.x - q.x, dy: p.y - q.y };
      if (maxSpeed !== undefined && previous) {
        const rate = Math.hypot(delta.dx - previous.dx, delta.dy - previous.dy) * 1000 / (t_ms - previous.t_ms);
        if (!speed || rate > speed.rate) speed = { from_ms: previous.t_ms, t_ms, rate };
      }
      previous = { ...delta, t_ms };
      for (const [axis, [min, max]] of bounds) {
        const margin = Math.min(delta[axis] - min, max - delta[axis]);
        if (!worst || margin < worst.margin) worst = { t_ms, axis, measured: delta[axis], min, max, margin, error: Math.max(0, -margin) };
      }
    }
    const passed = (!worst || worst.error === 0) && (!speed || speed.rate <= maxSpeed);
    report.poses.push({ id, clip, point, relativeTo, fromMs, toMs, samples: times.size, passed, ...(worst && { worst }), ...(speed && { speed, maxSpeed }) });
    const inspect = (t) => input ? { inspectArgv: ['asset', 'storyboard', input, `--clip=${clip}`,
      `--trace=${[Math.max(0, t - 32), t, Math.min(end, t + 32)].join(',')}`, ...(artboard ? [`--artboard=${artboard}`] : [])] } : {};
    if (speed && speed.rate > maxSpeed) problems.push({ id, check: 'speed', t_ms: speed.t_ms,
      message: `pose "${id}" moves ${Math.round(speed.rate)} points/s in "${clip}" at ${speed.t_ms} ms (limit ${maxSpeed})`,
      hint: 'adjust spacing and timing, not the speed budget', ...inspect(speed.t_ms) });
    if (worst?.error > 0) problems.push({ id, check: 'pose', t_ms: worst.t_ms,
      message: `pose "${id}" leaves its bounds in "${clip}" at ${worst.t_ms} ms`,
      hint: 'fix the key pose and its transition, not the authored bounds', ...inspect(worst.t_ms) });
  }
  for (const replay of replays) {
    const { id } = replay ?? {};
    if (typeof id !== 'string' || !id || ids.has(id)) invalid('each replay needs a unique id');
    ids.add(id);
    const result = checkReplay(runtime, board, size, replay);
    report.replays.push(result);
    if (!result.passed) {
      const t = result.mismatch.t_ms;
      const commands = replay.candidate.map(([name, ms]) => `${name}@${ms / 1000}`).join(' ');
      problems.push({ id, check: 'replay', t_ms: t, message: `replay "${id}" ${result.mismatch.kind === 'expected-state-not-reached'
        ? 'did not reach the required state' : 'changed an expected pose'} at ${t} ms`,
      hint: 'compare matching times in the baseline and candidate replay',
      ...(input && { inspectArgv: ['asset', 'storyboard', input, `--commands=${commands}`,
        `--trace=${[Math.max(0, t - 32), t, Math.min(replay.throughMs, t + 32)].join(',')}`, ...(artboard ? [`--artboard=${artboard}`] : [])] }),
      });
    }
  }
  if (problems.length) fail(problems.length === 1 ? problems[0].message : `${problems.length} rig problems: ${problems[0].message}`,
    problems.length === 1 ? problems[0].hint : 'fix the listed issues together; use the reported frame commands to inspect the motion', { rig: report, problems });
  return report;
}
