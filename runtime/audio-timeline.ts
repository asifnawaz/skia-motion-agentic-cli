/** Audio drives motion. This module does not play audio or read a clock itself. */
export type MotionAudioSyncCue = Readonly<{ name: string; ms: number }>;
export type MotionAudioCueBatch = Readonly<{ rewind: boolean; cues: readonly MotionAudioSyncCue[] }>;

/** Feed elapsed media time (milliseconds), not wall time. On rewind, reset the target before applying the returned cues. */
export function createAudioCueCursor(input: readonly MotionAudioSyncCue[]) {
  let last = -1;
  const atTime = new Set<string>();
  const schedule = input.map(({ name, ms }, i) => {
    if (typeof name !== 'string' || !name || !Number.isFinite(ms) || ms < 0 || ms < last) {
      throw new Error(`cues[${i}]: expected a trigger name and nonnegative, non-decreasing ms`);
    }
    if (ms !== last) atTime.clear();
    if (atTime.has(name)) throw new Error(`cues[${i}]: duplicate trigger "${name}" at ${ms} ms`);
    atTime.add(name);
    last = ms;
    return { name, ms };
  });
  let next = 0;
  let previous = -1;
  function reset() { next = 0; previous = -1; }
  return {
    reset,
    sample(ms: number): MotionAudioCueBatch {
      if (!Number.isFinite(ms) || ms < 0) throw new Error('expected nonnegative finite media time in milliseconds');
      const rewind = ms < previous;
      if (rewind) reset();
      const from = next;
      while (next < schedule.length && schedule[next]!.ms <= ms) next++;
      previous = ms;
      return { rewind, cues: schedule.slice(from, next) };
    },
  };
}
