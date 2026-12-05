import type { Clips } from '../templates/motion/machine';
import type { MotionAsset } from './asset';

type NativeSampler = { sample(localMs: number): Record<string, number>; sampleInto?(localMs: number, target: ArrayBuffer): void };
type NativeSamplerFactory = (names: string[], triples: number[], offsets: number[]) => NativeSampler;

function installedTrackSampler() {
  const factory = (globalThis as typeof globalThis & { __skacCreateTrackSamplerV1?: NativeSamplerFactory }).__skacCreateTrackSamplerV1;
  return typeof factory === 'function' ? factory : undefined;
}

const nativeEasings: Record<string, number> = { in: 1, out: 2, inOut: 3, hold: 4 };

/** Adapt data tracks to the existing state-machine clip interface. */
export function nativeAssetClips(asset: Pick<MotionAsset, 'clips'>, indexed = true): Clips {
  const factory = installedTrackSampler();
  if (!factory) {
    throw new Error('Skac C++ playback binding is not installed. Install the native JSI binding before loading assets.');
  }
  return Object.fromEntries(Object.entries(asset.clips).map(([name, { ms, reducedAt, tracks }]) => {
    const channels = Object.entries(tracks);
    const names: string[] = [];
    const triples: number[] = [];
    const offsets = [0];
    for (const [channel, keys] of channels) {
      names.push(channel);
      for (const [t, value, ease] of keys) triples.push(t, value, ease === undefined ? 0 : nativeEasings[ease] ?? 0);
      offsets.push(triples.length / 3);
    }
    // Capture the immutable JSI HostObject rather than a host function tied to the JS runtime.
    const sampler = factory(names, triples, offsets);
    if (indexed) {
      if (typeof sampler.sampleInto !== 'function') throw new Error('Skac indexed sampler requires an updated native binding');
      // Worklets clones this typed array for its own runtime. Never expose
      // the scratch view: each call still returns its own compatible pose.
      const values = new Float64Array(names.length);
      return [name, {
        ms, reducedAt,
        play(localMs: number) {
          'worklet';
          sampler.sampleInto!(localMs, values.buffer);
          const pose: Record<string, number> = {};
          for (let i = 0; i < names.length; i++) pose[names[i]!] = values[i]!;
          return { channels: pose };
        },
      }];
    }
    return [name, {
      ms, reducedAt,
      play(localMs: number) {
        'worklet';
        return { channels: sampler.sample(localMs) };
      },
    }];
  }));
}
