/** Shared, build-time 2D effects. The runtime receives ordinary Skac nodes and clips. */
const RESERVED = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);
const round = (n) => Math.round(n * 100) / 100;

function inRange(name, n, low, high, integer = false) {
  if (!Number.isFinite(n) || n < low || n > high || (integer && !Number.isInteger(n))) {
    throw new RangeError(`${name} must be ${integer ? 'an integer' : 'a number'} between ${low} and ${high}`);
  }
  return n;
}

function identifier(name, value) {
  if (typeof value !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]{0,31}$/.test(value) || RESERVED.has(value)) {
    throw new TypeError(`${name} must be a non-reserved identifier (up to 32 characters)`);
  }
  return value;
}

function colour(value) {
  if (typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) throw new TypeError('use a #RRGGBB colour');
  return value;
}

// An effect's appearance must not change when scripts run on different hosts.
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 0x100000000;
  };
}

/**
 * A repeating tile of seeded streaks with a single position track, independent of scene duration.
 * Use two or more layers with different ids/seeds/periods for depth. Drops within one layer share
 * a speed and a period; this is a tiling effect, not an emitter or a particle simulation.
 */
export function rainLayer({
  id = 'rain', width, height, tileHeight = height, periodMs = 1100,
  count = 36, seed = 1, color = '#9AC3E3', opacity = 0.28, length = 16, thickness = 1.2, slant = -5,
} = {}) {
  identifier('id', id);
  inRange('width', width, 16, 4096);
  inRange('height', height, 16, 4096);
  inRange('tileHeight', tileHeight, Math.max(16, height / 8), 4096, true);
  inRange('periodMs', periodMs, 16, 60_000, true);
  inRange('count', count, 1, 128, true);
  inRange('seed', seed, 0, 0xffffffff, true);
  inRange('opacity', opacity, 0, 1);
  inRange('length', length, 0.5, tileHeight - 1);
  inRange('thickness', thickness, 0.1, width / 2);
  inRange('slant', slant, -(width - thickness - 1), width - thickness - 1);
  colour(color);

  const rnd = random(seed);
  const minX = Math.max(0, -slant);
  const maxX = width - thickness - Math.max(0, slant);
  const commands = [];
  for (let i = 0; i < count; i++) {
    const x = minX + (maxX - minX) * rnd();
    const y = (tileHeight - length - 0.5) * rnd() + 0.25;
    const h = length * (0.55 + 0.45 * rnd());
    // Use one batched path per tile, not one node or channel per drop. All coordinates stay in the tile.
    commands.push(
      ['M', round(x), round(y)], ['L', round(x + thickness), round(y)],
      ['L', round(x + slant + thickness), round(y + h)],
      ['L', round(x + slant), round(y + h)], ['Z'],
    );
  }
  // The extra tile starts above the artboard and slides down. At exactly one tile of translation
  // every exposed tile matches the starting pose, so the modulo boundary has no spatial jump.
  const children = Array.from({ length: Math.ceil(height / tileHeight) + 1 }, (_, i) => ({
    kind: 'group', y: (i - 1) * tileHeight, children: [{ kind: 'path', fill: color, commands }],
  }));
  const key = `${id}_fall`;
  return {
    nodes: [{ kind: 'group', y: key, opacity, children }],
    channels: { [key]: 0 },
    clips: { [key]: { ms: periodMs, tracks: { [key]: [[0, 0], [periodMs, tileHeight]] } } },
    layers: [{ name: id, entry: 'falling', states: { falling: { clip: key, loop: 'loop' } } }],
  };
}

/** A bounded radial halo, using no image or animated shader. x/y can be declared group channels. */
export function glow({ x, y, radius = 32, color = '#FFD47C', opacity = 0.65, blend = 'screen' } = {}) {
  for (const [name, xy] of [['x', x], ['y', y]]) {
    if (typeof xy === 'string') identifier(name, xy);
    else inRange(name, xy, -8192, 8192);
  }
  inRange('radius', radius, 0.5, 2048);
  inRange('opacity', opacity, 0, 1);
  colour(color);
  if (!['screen', 'plus'].includes(blend)) throw new TypeError('glow blend must be screen or plus');
  return {
    kind: 'group', x, y, opacity, blend,
    children: [{
      kind: 'ellipse', x: -radius, y: -radius, width: 2 * radius, height: 2 * radius,
      fill: { kind: 'radial', x: 0, y: 0, radius, colors: [color, `${color}50`, `${color}00`], positions: [0, 0.42, 1] },
    }],
  };
}

/**
 * Compose effect and foreground fragments in back-to-front order. Explicit ids prevent a
 * child scene from accidentally overriding the tracks or machine layers of another effect.
 * Stateful authors can still supply machine values or use the fragments in their own asset.
 */
export function composeScene({ name, width, height, fragments, values } = {}) {
  if (!Array.isArray(fragments) || !fragments.length || fragments.length > 64) throw new TypeError('provide 1 to 64 scene fragments');
  const nodes = [], channels = {}, clips = {}, layers = [];
  const names = new Set();
  function add(dest, data, kind) {
    for (const [key, value] of Object.entries(data ?? {})) {
      if (RESERVED.has(key) || Object.hasOwn(dest, key)) throw new Error(`duplicate or reserved ${kind}: ${key}`);
      dest[key] = value;
    }
  }
  for (const fragment of fragments) {
    nodes.push(...(fragment.nodes ?? []));
    add(channels, fragment.channels, 'channel');
    add(clips, fragment.clips, 'clip');
    for (const layer of fragment.layers ?? []) {
      if (names.has(layer.name)) throw new Error(`duplicate layer: ${layer.name}`);
      names.add(layer.name);
      layers.push(layer);
    }
  }
  if (!layers.length) throw new Error('provide at least one machine layer');
  return {
    schema: 'skac.asset/1', name,
    artboard: { width, height, nodes }, channels, clips,
    machine: { schema: 'skac.machine/1', layers, ...(values && { values }) },
  };
}
