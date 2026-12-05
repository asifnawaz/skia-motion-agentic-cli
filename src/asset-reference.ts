import { EASE_IN, EASE_IN_OUT, EASE_OUT } from '../templates/motion/motion';
import type { Clips } from '../templates/motion/machine';
import type { MotionAsset } from '../runtime/asset';

type Track = MotionAsset['clips'][string]['tracks'][string];
function trackValue(track: Track, ms: number): number {
  'worklet';
  const first = track[0]!;
  if (ms <= first[0]) return first[1];
  let low = 1;
  let high = track.length - 1;
  const last = track[high]!;
  if (!(ms <= last[0])) return last[1];
  // Find the first key at or after the sample. Its easing controls the segment ending there.
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (ms <= track[middle]![0]) high = middle;
    else low = middle + 1;
  }
  const [end, to, ease] = track[low]!;
  const [start, from] = track[low - 1]!;
  if (ease === 'hold') return ms < end ? from : to;
  const p = (ms - start) / (end - start);
  const eased = ease === 'in' ? EASE_IN(p) : ease === 'out' ? EASE_OUT(p) : ease === 'inOut' ? EASE_IN_OUT(p) : p;
  return from + (to - from) * eased;
}

// Offline preview and the correctness oracle for native playback. Not packaged in the app runtime.
export function referenceAssetClips(asset: Pick<MotionAsset, 'clips'>): Clips {
  return Object.fromEntries(Object.entries(asset.clips).map(([name, { ms, reducedAt, tracks }]) => {
    const channels = Object.entries(tracks);
    return [name, {
      ms, reducedAt,
      play(localMs: number) {
        'worklet';
        const pose: Record<string, number> = {};
        for (const [channel, keys] of channels) pose[channel] = trackValue(keys, localMs);
        return { channels: pose };
      },
    }];
  }));
}
