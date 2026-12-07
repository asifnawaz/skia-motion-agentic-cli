/** Build-time only. The authored asset contains ordinary Skac keys, never the passed JavaScript. */
const TRACK_LIMIT = 1024;
const SAMPLE_LIMIT = 16385;
const VALUE_LIMIT = 1e7; // Same finite range as validated channel and track values.
const DURATION_LIMIT = 60000;
const DEFAULT_STEP_MS = 1000 / 120;
const RESERVED_KEYS = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);

function timeList(list, label, durationMs) {
  if (!Array.isArray(list) || list.length > SAMPLE_LIMIT) throw new TypeError(`${label} must be a bounded array of times`);
  let previous = -1;
  for (const ms of list) {
    if (!Number.isFinite(ms) || ms < 0 || ms > durationMs || ms <= previous) {
      throw new RangeError(`${label} must contain finite, strictly increasing times from 0 to durationMs`);
    }
    previous = ms;
  }
  return list;
}

const linear = (time, t0, v0, t1, v1) => v0 + (v1 - v0) * ((time - t0) / (t1 - t0));

/**
 * Bake a deterministic time function into one compressed, portable Skac track.
 * Tolerance applies only to the measured sample grid, not to the continuous function.
 * The optional locked keys split simplification. An explicit hold [fromMs, atMs) creates a
 * destination key with `hold` easing; the destination value is observed exactly at atMs.
 */
export function bakeTrack(options) {
  const {
    durationMs, sample, tolerance, stepMs = DEFAULT_STEP_MS, sampleTimes = [],
    locks = [], holds = [], maxKeys = TRACK_LIMIT,
  } = options ?? {};
  if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > DURATION_LIMIT) {
    throw new RangeError(`durationMs must be finite and between 0 and ${DURATION_LIMIT}`);
  }
  if (typeof sample !== 'function') throw new TypeError('sample must be a deterministic function of time in milliseconds');
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('tolerance must be finite and non-negative');
  if (!Number.isFinite(stepMs) || stepMs <= 0) throw new RangeError('stepMs must be finite and positive');
  if (!Number.isInteger(maxKeys) || maxKeys < 1 || maxKeys > TRACK_LIMIT) {
    throw new RangeError(`maxKeys must be an integer from 1 to ${TRACK_LIMIT}`);
  }
  timeList(locks, 'locks', durationMs);
  timeList(sampleTimes, 'sampleTimes', durationMs);
  if (!Array.isArray(holds) || holds.length >= maxKeys) throw new RangeError('holds must fit within maxKeys');

  const anchors = new Set([0, durationMs, ...locks]);
  const samples = new Set([0, durationMs, ...sampleTimes, ...locks]);
  const holdAt = new Map();
  let previousHoldAt = -1;
  for (const edge of holds) {
    const { fromMs, atMs } = edge ?? {};
    if (!Number.isFinite(fromMs) || !Number.isFinite(atMs) || fromMs < 0 || fromMs < previousHoldAt || atMs <= fromMs || atMs > durationMs) {
      throw new RangeError('holds require finite, ordered, non-overlapping { fromMs, atMs } intervals within the clip');
    }
    if (locks.some((ms) => ms > fromMs && ms < atMs)) {
      throw new RangeError('a locked key cannot sit inside a hold; use sampleTimes for extra checks');
    }
    anchors.add(fromMs);
    anchors.add(atMs);
    samples.add(fromMs);
    samples.add(atMs);
    // Check both a midpoint and close to the left of the edge, even with a coarse requested grid.
    const width = atMs - fromMs;
    const near = atMs - Math.min(stepMs / 16, width / 1024);
    samples.add(fromMs + width / 2);
    if (near > fromMs && near < atMs) samples.add(near);
    holdAt.set(atMs, fromMs);
    previousHoldAt = atMs;
  }

  const steps = Math.ceil(durationMs / stepMs);
  if (steps + 1 > SAMPLE_LIMIT) throw new RangeError(`sample grid exceeds ${SAMPLE_LIMIT} points; increase stepMs`);
  for (let i = 1; i < steps; i++) {
    const ms = i * stepMs;
    if (ms < durationMs) samples.add(ms);
  }
  if (samples.size > SAMPLE_LIMIT) throw new RangeError(`combined sample grid exceeds ${SAMPLE_LIMIT} points`);
  if (anchors.size > maxKeys) throw new RangeError(`endpoints, locks and holds already exceed maxKeys (${maxKeys})`);

  const times = [...samples].sort((a, b) => a - b);
  const values = times.map((ms) => {
    const value = sample(ms);
    if (!Number.isFinite(value) || Math.abs(value) > VALUE_LIMIT) {
      throw new RangeError(`sample at ${ms} ms must return a finite number between -${VALUE_LIMIT} and ${VALUE_LIMIT}`);
    }
    return value;
  });
  const indices = times.map((ms, index) => anchors.has(ms) ? index : -1).filter((index) => index >= 0);
  const keep = new Set(indices);
  const pending = [];
  for (let n = 1; n < indices.length; n++) {
    const a = indices[n - 1];
    const b = indices[n];
    if (holdAt.has(times[b])) {
      if (holdAt.get(times[b]) !== times[a]) throw new Error('a hold cannot contain an intermediate key');
      for (let i = a + 1; i < b; i++) {
        if (Math.abs(values[i] - values[a]) > tolerance) {
          throw new RangeError(`hold ending at ${times[b]} ms is not constant within tolerance at ${times[i]} ms`);
        }
      }
    } else pending.push([a, b]);
  }

  // Split at the actual worst measured vertical error, not geometric distance in mixed time/value units.
  while (pending.length) {
    const [a, b] = pending.pop();
    let worst = tolerance;
    let split = -1;
    for (let i = a + 1; i < b; i++) {
      const error = Math.abs(values[i] - linear(times[i], times[a], values[a], times[b], values[b]));
      if (error > worst) {
        worst = error;
        split = i;
      }
    }
    if (split < 0) continue;
    if (keep.size >= maxKeys) {
      throw new RangeError(`cannot meet sampled tolerance with maxKeys (${maxKeys}) using this grid and simplifier; increase tolerance, simplify the curve, or split the clip`);
    }
    keep.add(split);
    pending.push([a, split], [split, b]);
  }

  const track = [...keep].sort((a, b) => a - b).map((index) => holdAt.has(times[index])
    ? [times[index], values[index], 'hold']
    : [times[index], values[index]]);

  // Recheck the output, including key endpoints, with the same interpolation formula as the player.
  let peak = 0;
  let peakMs = 0;
  let right = 1;
  for (let i = 0; i < times.length; i++) {
    const ms = times[i];
    while (right < track.length && ms > track[right][0]) right++;
    const [a, from] = track[right - 1];
    const next = track[right];
    const value = ms <= track[0][0] || !next
      ? from
      : next[2] === 'hold'
        ? (ms < next[0] ? from : next[1])
        : linear(ms, a, from, next[0], next[1]);
    const error = Math.abs(values[i] - value);
    if (error > peak) {
      peak = error;
      peakMs = ms;
    }
  }
  if (peak > tolerance) {
    throw new RangeError(`sampled error ${peak} at ${peakMs} ms exceeds tolerance ${tolerance}, including interpolation rounding at key boundaries`);
  }
  return {
    track,
    receipt: {
      samples: times.length, keys: track.length, lockedKeys: anchors.size, holds: holds.length, stepMs,
      tolerance, maxMeasuredError: peak, maxMeasuredErrorAtMs: peakMs, scope: 'sample-grid-only',
    },
  };
}

/** Bake named channel definitions into a clip. A track can override shared sampling settings. */
export function bakeClip(options) {
  const { durationMs, tracks, stepMs, tolerance } = options ?? {};
  const entries = tracks && typeof tracks === 'object' && !Array.isArray(tracks) ? Object.entries(tracks) : [];
  if (!entries.length) throw new TypeError('tracks must map at least one channel name to its authoring options');
  const baked = [];
  for (const [name, input] of entries) {
    if (!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(name) || RESERVED_KEYS.has(name)) {
      throw new TypeError(`invalid Skac channel name: ${name}`);
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new TypeError(`track ${name} must provide authoring options including sample`);
    }
    try {
      baked.push([name, bakeTrack({ stepMs, tolerance, ...input, durationMs })]);
    } catch (error) {
      throw new Error(`track ${name}: ${error.message}`, { cause: error });
    }
  }
  return {
    clip: { ms: durationMs, tracks: Object.fromEntries(baked.map(([name, { track }]) => [name, track])) },
    receipt: Object.fromEntries(baked.map(([name, { receipt }]) => [name, receipt])),
  };
}
