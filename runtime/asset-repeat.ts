/** Replicate one simple visual primitive in a bounded grid. Offsets are in the group's local coordinates. */
export type AssetRepeat = {
  count: { value: string };
  max: number;
  columns: number;
  stepX: number;
  stepY: number;
  /** Stable per-index spread amplitudes, optionally driven by existing clip channels. */
  drift?: { x?: number | string; y?: number | string; seed?: number };
};

export const MAX_REPEATED_NODES = 8192;
export const MAX_REPEAT_DRIFT_COUNT = 64;

export function repeatCount(config: AssetRepeat, input: unknown): number {
  'worklet';
  return typeof input === 'number' && Number.isFinite(input)
    ? Math.trunc(Math.max(0, Math.min(config.max, input))) : 0;
}

function spreadFactor(index: number, salt: number): number {
  'worklet';
  let bits = Math.imul(index + 1 + salt, 0x9e3779b1);
  bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
  return ((bits ^ (bits >>> 15)) >>> 0) / 2147483647.5 - 1;
}

export function repeatOffset(config: AssetRepeat, index: number, amplitudeX = 0, amplitudeY = 0): [number, number] {
  'worklet';
  const x = (index % config.columns) * config.stepX;
  const y = Math.floor(index / config.columns) * config.stepY;
  if (!config.drift) return [x, y];
  const seed = config.drift.seed ?? 0;
  const clamp = (v: number) => Number.isFinite(v) ? Math.min(8192, Math.max(-8192, v)) : 0;
  return [x + spreadFactor(index, seed ^ 153679) * clamp(amplitudeX),
    y + spreadFactor(index, seed ^ 76541) * clamp(amplitudeY)];
}
